package com.danang.motorescue.service;

import com.danang.motorescue.config.QualityProperties;
import com.danang.motorescue.config.MatchingProperties;
import com.danang.motorescue.model.ApiModels.AvailabilityRequest;
import com.danang.motorescue.model.ApiModels.OfferResponse;
import com.danang.motorescue.model.ApiModels.ProviderLocationRequest;
import com.danang.motorescue.model.ApiModels.ProviderStatusResponse;
import com.danang.motorescue.model.ApiModels.ProviderStatisticsResponse;
import com.danang.motorescue.model.ApiModels.ProviderWithdrawalResponse;
import com.danang.motorescue.model.ApiModels.RatingSummary;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import java.util.List;
import java.util.UUID;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class ProviderService {
    private record AcceptedOffer(UUID requestId, UUID customerId) {}
    private record Withdrawal(UUID requestId, UUID customerId, String previousStatus, String nextStatus) {}
    private record DepartureFix(double latitude, double longitude, Timestamp expiresAt) {}
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final DispatchService dispatch;
    private final AuditService audit;
    private final PushNotificationService push;
    private final QualityProperties qualityPolicy;
    private final MatchingProperties matching;
    private final ServiceAreaService serviceArea;
    private final RoadRoutingService roadRouting;
    private static final Duration GPS_READINESS_DURATION = Duration.ofMinutes(15);

    public ProviderService(
            JdbcTemplate jdbc,
            TransactionTemplate transactions,
            DispatchService dispatch,
            AuditService audit,
            PushNotificationService push,
            QualityProperties qualityPolicy, MatchingProperties matching, ServiceAreaService serviceArea) {
        this(jdbc, transactions, dispatch, audit, push, qualityPolicy, matching, serviceArea, null);
    }

    @Autowired
    public ProviderService(
            JdbcTemplate jdbc,
            TransactionTemplate transactions,
            DispatchService dispatch,
            AuditService audit,
            PushNotificationService push,
            QualityProperties qualityPolicy,
            MatchingProperties matching,
            ServiceAreaService serviceArea,
            RoadRoutingService roadRouting) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.dispatch = dispatch;
        this.audit = audit;
        this.push = push;
        this.qualityPolicy = qualityPolicy;
        this.matching = matching;
        this.serviceArea = serviceArea;
        this.roadRouting = roadRouting;
    }

    public ProviderStatusResponse status(Actor actor) {
        requireProvider(actor);
        ProviderStatusResponse result = jdbc.query("""
                SELECT readiness.ends_at IS NOT NULL AS is_available,
                       team.name, pm.status, team.status AS team_status,
                       team.receiving_paused, pm.availability_until,
                       CASE WHEN pm.departure_expires_at IS NOT NULL
                         THEN COALESCE(readiness.ends_at, pm.departure_expires_at) END AS departure_expires_at,
                       EXISTS (SELECT 1 FROM public.team_working_hours hours WHERE hours.team_id = team.id) AS hours_configured,
                       public.api_team_receiving_until(team.id, statement_timestamp()) AS receiving_until,
                       team.base_latitude, team.base_longitude, team.base_address,
                       public.api_is_in_service_area(team.base_latitude, team.base_longitude) AS shop_in_area,
                       rating.average_rating, rating.rating_count,
                       (SELECT COUNT(*) FROM public.team_quality_alerts alert
                        WHERE alert.team_id = team.id AND alert.warning_number IS NOT NULL) AS warning_count,
                       latest_warning.action_note AS quality_notice
                FROM public.provider_members pm
                JOIN public.rescue_teams team ON team.id = pm.team_id
                CROSS JOIN LATERAL (
                  SELECT public.api_provider_receiving_until(pm.user_id, statement_timestamp()) AS ends_at
                ) readiness
                LEFT JOIN LATERAL (
                  SELECT ROUND(AVG(review.rating)::NUMERIC, 2) AS average_rating,
                         COUNT(*)::INTEGER AS rating_count
                  FROM public.reviews review
                  WHERE review.team_id = team.id AND NOT review.is_hidden
                ) rating ON TRUE
                LEFT JOIN LATERAL (
                  SELECT alert.action_note
                  FROM public.team_quality_alerts alert
                  WHERE alert.team_id = team.id AND alert.status = 'warned'
                  ORDER BY alert.actioned_at DESC
                  LIMIT 1
                ) latest_warning ON TRUE
                WHERE pm.user_id = ?
                """, rs -> {
            if (!rs.next()) return null;
            var average = rs.getBigDecimal("average_rating");
            int warningCount = rs.getInt("warning_count");
            return new ProviderStatusResponse(
                    rs.getBoolean("is_available"),
                    rs.getString("name"),
                    rs.getString("status"),
                    new RatingSummary(average == null ? null : average.doubleValue(), rs.getInt("rating_count")),
                    warningCount,
                    qualityPolicy.recommendsSuspensionReview(warningCount),
                    rs.getString("quality_notice"), rs.getString("team_status"),
                    rs.getObject("base_latitude", Double.class), rs.getObject("base_longitude", Double.class),
                    rs.getBoolean("shop_in_area"), rs.getString("base_address"),
                    rs.getBoolean("hours_configured"), rs.getBoolean("receiving_paused"),
                    rs.getTimestamp("receiving_until") == null ? null : rs.getTimestamp("receiving_until").toInstant(),
                    rs.getTimestamp("availability_until") == null ? null : rs.getTimestamp("availability_until").toInstant(),
                    rs.getTimestamp("departure_expires_at") == null ? null : rs.getTimestamp("departure_expires_at").toInstant());
        }, actor.id());
        if (result == null) throw providerNotReady();
        return result;
    }

    private ApiException workingHoursClosed() {
        return new ApiException(HttpStatus.CONFLICT, "WORKING_HOURS_CLOSED",
                "Cửa hàng chưa khai báo lịch, ngoài giờ, tạm ngừng hoặc lời mời thuộc phiên sẵn sàng đã kết thúc. Ca đã nhận vẫn tiếp tục xử lý.");
    }

    public ProviderStatisticsResponse statistics(Actor actor) {
        requireProvider(actor);
        // Identity comes from the authenticated JWT, never from a client-supplied team/provider ID.
        return jdbc.query("""
                SELECT COUNT(*) FILTER (WHERE rr.status = 'completed') AS completed,
                       COUNT(*) FILTER (WHERE rr.status NOT IN ('completed', 'cancelled')) AS active,
                       COUNT(*) FILTER (WHERE rr.status = 'cancelled') AS cancelled,
                       ROUND(AVG(review.rating)::NUMERIC, 2) AS average_rating,
                       COUNT(review.id)::INTEGER AS rating_count
                FROM public.rescue_requests rr
                LEFT JOIN public.reviews review ON review.request_id = rr.id AND NOT review.is_hidden
                WHERE rr.assigned_provider_id = ?
                """, rs -> {
            rs.next();
            var average = rs.getBigDecimal("average_rating");
            return new ProviderStatisticsResponse(rs.getLong("completed"), rs.getLong("active"), rs.getLong("cancelled"),
                    new RatingSummary(average == null ? null : average.doubleValue(), rs.getInt("rating_count")));
        }, actor.id());
    }

    public ProviderStatusResponse setAvailability(Actor actor, AvailabilityRequest input) {
        requireProvider(actor);
        if (input.available()) {
            ProviderStatusResponse current = status(actor);
            if (!"active".equals(current.status()) || !"verified".equals(current.teamStatus())) {
                throw providerNotReady();
            }
            if (!current.shopInServiceArea()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "SHOP_OUTSIDE_SERVICE_AREA",
                        "Cửa hàng chưa có tọa độ hợp lệ trong vùng phục vụ. Hãy nhờ admin cập nhật vị trí cửa hàng.");
            }
            if (current.receivingUntil() == null) throw workingHoursClosed();
        }
        // Clients predating departureMode sometimes supplied GPS even for a shop shift.
        boolean useGps = input.available() && "current".equals(input.departureMode());
        DepartureFix departure = useGps ? validateDeparture(input) : null;
        int changed;
        try {
            changed = transactions.execute(status -> {
                if (input.available()) {
                    // Acceptance locks this same member. A subsequent statement sees
                    // the assignment even if it committed while the GPS refresh waited.
                    jdbc.queryForObject("SELECT user_id FROM public.provider_members WHERE user_id = ? FOR UPDATE",
                            UUID.class, actor.id());
                    Boolean busy = jdbc.queryForObject("""
                            SELECT EXISTS(SELECT 1 FROM public.rescue_requests WHERE assigned_provider_id = ?
                              AND status NOT IN ('completed', 'cancelled'))
                            """, Boolean.class, actor.id());
                    if (Boolean.TRUE.equals(busy)) throw new ApiException(HttpStatus.CONFLICT,
                            "PROVIDER_HAS_ACTIVE_REQUEST", "Không thể bật sẵn sàng khi đang xử lý một ca.");
                }
                int updated = jdbc.update("""
                        UPDATE public.provider_members pm
                        SET is_available = ?,
                            available_since = CASE
                              WHEN ? AND (NOT pm.is_available OR pm.departure_expires_at <= NOW()) THEN NOW()
                              WHEN ? THEN pm.available_since
                              ELSE NULL
                            END,
                            last_latitude = ?, last_longitude = ?, location_accuracy_m = ?, departure_expires_at = ?
                        FROM public.rescue_teams team
                        WHERE pm.user_id = ? AND team.id = pm.team_id
                          AND (NOT ? OR (pm.status = 'active' AND team.status = 'verified'
                            AND public.api_is_in_service_area(team.base_latitude, team.base_longitude)))
                        """, input.available(), input.available(), input.available(),
                        departure != null ? departure.latitude() : null,
                        departure != null ? departure.longitude() : null,
                        useGps ? input.accuracyM() : null,
                        departure != null ? departure.expiresAt() : null,
                        actor.id(), input.available());
                if (updated > 0) {
                    audit.record(actor.id(), input.available() ? "provider.available" : "provider.unavailable", "provider", actor.id());
                }
                return updated;
            });
        } catch (DataAccessException ex) {
            String detail = ex.getMostSpecificCause().getMessage();
            if (detail != null && detail.contains("WORKING_HOURS_CLOSED")) throw workingHoursClosed();
            throw ex;
        }
        if (changed == 0) throw providerNotReady();
        return status(actor);
    }

    private DepartureFix validateDeparture(AvailabilityRequest input) {
        Instant now = Instant.now();
        if (input.latitude() == null || input.longitude() == null || input.accuracyM() == null
                || !Double.isFinite(input.accuracyM()) || input.accuracyM() < 0
                || input.accuracyM() > matching.providerLocationMaxAccuracyMeters()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTURE_GPS_INACCURATE",
                    "GPS chưa đủ chính xác. Hãy lấy lại vị trí hoặc chọn xuất phát tại cửa hàng.");
        }
        if (input.recordedAt() == null || input.recordedAt().isAfter(now.plusSeconds(5))
                || !input.recordedAt().isAfter(now.minusSeconds(matching.providerLocationMaxAgeSeconds()))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTURE_GPS_STALE",
                    "Vị trí GPS đã cũ hoặc thời gian trên thiết bị chưa đúng. Hãy lấy lại vị trí.");
        }
        if (!serviceArea.contains(input.latitude(), input.longitude())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTURE_OUTSIDE_SERVICE_AREA",
                    "Điểm xuất phát nằm ngoài vùng cứu hộ. Hãy chọn lại khi bạn ở trong vùng phục vụ.");
        }
        double lat = input.latitude();
        double lon = input.longitude();
        if (roadRouting != null) {
            var snapped = roadRouting.nearestRoad(lat, lon);
            if (snapped.isPresent() && serviceArea.contains(snapped.get().latitude(), snapped.get().longitude())) {
                lat = snapped.get().latitude();
                lon = snapped.get().longitude();
            }
        }
        return new DepartureFix(lat, lon, Timestamp.from(input.recordedAt().plus(GPS_READINESS_DURATION)));
    }

    public List<OfferResponse> offers(Actor actor) {
        requireProvider(actor);
        return jdbc.query("""
                SELECT offer.id, offer.request_id, rr.service_code,
                       CASE WHEN ? = 'en' THEN service.label_en ELSE service.label_vi END AS service_label,
                       rr.pickup_area_label,
                       rr.vehicle_power_type, rr.pickup_note AS issue_description, offer.road_distance_m,
                       offer.eta_seconds, rr.version, offer.expires_at
                FROM public.dispatch_offers offer
                JOIN public.rescue_requests rr ON rr.id = offer.request_id
                JOIN public.service_types service ON service.code = rr.service_code
                WHERE offer.provider_id = ? AND offer.status = 'pending' AND offer.expires_at > statement_timestamp()
                  AND public.api_offer_is_receivable(offer.id, statement_timestamp())
                ORDER BY offer.eta_seconds, offer.offered_at
                """, (rs, rowNum) -> new OfferResponse(
                rs.getObject("id", UUID.class), rs.getObject("request_id", UUID.class),
                rs.getString("service_code"), rs.getString("service_label"), rs.getString("pickup_area_label"),
                rs.getString("vehicle_power_type"), rs.getInt("road_distance_m"), rs.getInt("eta_seconds"),
                rs.getInt("version"), rs.getTimestamp("expires_at").toInstant(), rs.getString("issue_description")),
                actor.locale(), actor.id());
    }

    public UUID accept(Actor actor, UUID offerId, int expectedRequestVersion) {
        requireProvider(actor);
        try {
            AcceptedOffer accepted = transactions.execute(status -> {
                UUID requestId = jdbc.queryForObject(
                        "SELECT public.api_accept_dispatch_offer(?, ?, ?)",
                        UUID.class, actor.id(), offerId, expectedRequestVersion);
                audit.record(actor.id(), "offer.accepted", "dispatch_offer", offerId);
                UUID customerId = jdbc.queryForObject(
                        "SELECT customer_id FROM public.rescue_requests WHERE id = ?", UUID.class, requestId);
                push.notifyUser(customerId, NotificationKind.PROVIDER_ASSIGNED, null, requestId);
                return new AcceptedOffer(requestId, customerId);
            });
            if (accepted == null) throw new IllegalStateException("Accepted offer transaction returned no result");
            return accepted.requestId();
        } catch (DataAccessException ex) {
            String detail = ex.getMostSpecificCause().getMessage();
            if (detail != null && detail.contains("OFFER_OUTSIDE_WORKING_HOURS")) throw workingHoursClosed();
            if (detail != null && detail.contains("OFFER_OUTSIDE_SERVICE_AREA")) {
                throw new ApiException(HttpStatus.CONFLICT, "OFFER_OUTSIDE_SERVICE_AREA",
                        "Vị trí cửa hàng hoặc địa điểm của ca nằm ngoài vùng phục vụ hiện tại. Không thể nhận đề nghị này.");
            }
            if (detail != null && (detail.contains("OFFER_") || detail.contains("REQUEST_ALREADY_CHANGED")
                    || detail.contains("PROVIDER_NOT_ELIGIBLE"))) {
                throw new ApiException(HttpStatus.CONFLICT, "OFFER_NOT_AVAILABLE", "Đề nghị đã hết hạn hoặc được người khác nhận.");
            }
            throw ex;
        }
    }

    public void decline(Actor actor, UUID offerId) {
        requireProvider(actor);
        UUID requestId = transactions.execute(status -> {
            UUID declinedRequestId = jdbc.query("""
                    UPDATE public.dispatch_offers
                    SET status = 'declined', responded_at = NOW()
                    WHERE id = ? AND provider_id = ? AND status = 'pending' AND expires_at > NOW()
                    RETURNING request_id
                    """, rs -> rs.next() ? rs.getObject("request_id", UUID.class) : null,
                    offerId, actor.id());
            if (declinedRequestId != null) {
                audit.record(actor.id(), "offer.declined", "dispatch_offer", offerId);
            }
            return declinedRequestId;
        });
        if (requestId == null) {
            throw new ApiException(HttpStatus.CONFLICT, "OFFER_NOT_AVAILABLE",
                    "Đề nghị đã hết hạn hoặc không còn dành cho bạn.");
        }
        dispatch.continueAfterDecline(requestId);
    }

    public ProviderWithdrawalResponse withdraw(Actor actor, UUID requestId, String reason) {
        requireProvider(actor);
        String cleanReason = reason == null ? "" : reason.trim();
        if (cleanReason.length() < 5 || cleanReason.length() > 300) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "WITHDRAWAL_REASON_REQUIRED",
                    "Hãy nhập lý do không thể tiếp tục từ 5 đến 300 ký tự.");
        }
        Withdrawal withdrawal = transactions.execute(status -> {
            Withdrawal locked = jdbc.query("""
                    SELECT id, customer_id, status
                    FROM public.rescue_requests
                    WHERE id = ? AND assigned_provider_id = ?
                      AND status NOT IN ('completed', 'cancelled', 'no_provider', 'needs_dispatch')
                    FOR UPDATE
                    """, rs -> {
                if (!rs.next()) return null;
                String previous = rs.getString("status");
                String next = "assigned".equals(previous) ? "searching" : "needs_dispatch";
                return new Withdrawal(rs.getObject("id", UUID.class), rs.getObject("customer_id", UUID.class),
                        previous, next);
            }, requestId, actor.id());
            if (locked == null) return null;

            int updated = jdbc.update("""
                    UPDATE public.rescue_requests
                    SET status = ?, assigned_team_id = NULL, assigned_provider_id = NULL,
                        road_distance_m = NULL, eta_minutes = NULL, routing_status = 'pending', work_type = NULL
                    WHERE id = ? AND assigned_provider_id = ? AND status = ?
                    """, locked.nextStatus(), requestId, actor.id(), locked.previousStatus());
            if (updated == 0) return null;
            jdbc.update("""
                    UPDATE public.dispatch_offers SET status = 'declined', responded_at = NOW()
                    WHERE request_id = ? AND provider_id = ? AND status = 'accepted'
                    """, requestId, actor.id());
            jdbc.update("UPDATE public.quotes SET status = 'superseded' WHERE request_id = ? AND status = 'pending'",
                    requestId);
            jdbc.update("""
                    UPDATE public.provider_members
                    SET is_available = FALSE, last_latitude = NULL, last_longitude = NULL,
                        location_accuracy_m = NULL, available_since = NULL
                    WHERE user_id = ?
                    """, actor.id());
            if ("needs_dispatch".equals(locked.nextStatus())) {
                jdbc.update("""
                        INSERT INTO public.case_attention_flags(request_id, code, context_note)
                        VALUES (?, 'provider_withdrew', ?)
                        ON CONFLICT (request_id, code) WHERE status = 'open'
                        DO UPDATE SET context_note = EXCLUDED.context_note, detected_at = NOW()
                        """, requestId, cleanReason);
            }
            jdbc.update("""
                    UPDATE public.case_attention_flags
                    SET status = 'resolved', resolved_at = NOW(),
                        resolution_note = 'Cứu hộ viên đã dừng chia sẻ vị trí.'
                    WHERE request_id = ? AND code = 'provider_gps_stale' AND status = 'open'
                    """, requestId);
            audit.record(actor.id(), "request.provider_withdrew." + locked.nextStatus(),
                    "rescue_request", requestId);
            if ("needs_dispatch".equals(locked.nextStatus())) {
                push.notifyUser(locked.customerId(), NotificationKind.NO_PROVIDER, "provider_withdrew_en_route", requestId);
            } else {
                push.notifyUser(locked.customerId(), NotificationKind.STATUS_CHANGED, locked.nextStatus(), requestId);
            }
            return locked;
        });
        if (withdrawal == null) {
            throw new ApiException(HttpStatus.CONFLICT, "REQUEST_NOT_WITHDRAWABLE",
                    "Ca đã thay đổi hoặc không còn được phân công cho bạn.");
        }
        if ("searching".equals(withdrawal.nextStatus())) dispatch.match(requestId);
        return new ProviderWithdrawalResponse(requestId, withdrawal.nextStatus());
    }

    public boolean saveLocation(Actor actor, UUID requestId, ProviderLocationRequest input) {
        requireProvider(actor);
        // Older apps recognize this code and stop their active-case background task.
        throw new ApiException(HttpStatus.GONE, "LOCATION_NOT_ALLOWED",
                "Ứng dụng đã dừng theo dõi GPS trong ca. Hãy dùng Google Maps để dẫn đường.");
    }

    public void saveAvailabilityLocation(Actor actor, ProviderLocationRequest input) {
        requireProvider(actor);
        // Compatibility endpoint: old clients stop publishing on this code.
        throw new ApiException(HttpStatus.GONE, "PROVIDER_NOT_AVAILABLE",
                "Hãy cập nhật app để chọn điểm xuất phát trong mục Sẵn sàng nhận ca.");
    }

    private void requireProvider(Actor actor) {
        if (!"provider".equals(actor.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "PROVIDER_ROLE_REQUIRED", "Chức năng chỉ dành cho cứu hộ viên.");
        }
    }

    private ApiException providerNotReady() {
        return new ApiException(HttpStatus.FORBIDDEN, "PROVIDER_NOT_READY", "Tài khoản cứu hộ viên hoặc đội chưa được xác minh.");
    }
}
