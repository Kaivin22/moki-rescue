package com.danang.motorescue.service;

import com.danang.motorescue.model.ApiModels.LocationPoint;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import jakarta.validation.constraints.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class ProviderTrackingService {
    public record Point(
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @NotNull @DecimalMin("0") @DecimalMax("150") Double accuracyM,
            @NotNull Instant recordedAt) {}

    public record Tracking(LocationPoint location, String status) {}

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final RescueRequestAccess access;

    public ProviderTrackingService(JdbcTemplate jdbc, TransactionTemplate transactions, RescueRequestAccess access) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.access = access;
    }

    public void save(Actor actor, UUID requestId, Point point) {
        Instant now = Instant.now();
        if (point.latitude() == null || !Double.isFinite(point.latitude()) || Math.abs(point.latitude()) > 90
                || point.longitude() == null || !Double.isFinite(point.longitude()) || Math.abs(point.longitude()) > 180
                || point.accuracyM() == null || !Double.isFinite(point.accuracyM())
                || point.accuracyM() < 0 || point.accuracyM() > 150
                || point.recordedAt() == null || point.recordedAt().isBefore(now.minusSeconds(30))
                || point.recordedAt().isAfter(now.plusSeconds(5))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "LIVE_LOCATION_INVALID",
                    "Vị trí chưa đủ chính xác hoặc đã cũ. Hãy thử lấy lại GPS.");
        }
        transactions.executeWithoutResult(tx -> {
            lockProvider(actor, requestId);
            jdbc.update("""
                    INSERT INTO public.provider_live_locations
                      (request_id, provider_id, latitude, longitude, accuracy_m, recorded_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT (request_id) DO UPDATE SET
                      provider_id = EXCLUDED.provider_id, latitude = EXCLUDED.latitude,
                      longitude = EXCLUDED.longitude, accuracy_m = EXCLUDED.accuracy_m,
                      recorded_at = EXCLUDED.recorded_at
                    WHERE public.provider_live_locations.recorded_at < EXCLUDED.recorded_at
                    """, requestId, actor.id(), point.latitude(), point.longitude(), point.accuracyM(),
                    Timestamp.from(point.recordedAt()));
        });
    }

    public void stop(Actor actor, UUID requestId) {
        transactions.executeWithoutResult(tx -> {
            // Keep the request lock until deletion so an in-flight upload cannot restore a closed case.
            lockProvider(actor, requestId);
            jdbc.update("DELETE FROM public.provider_live_locations WHERE request_id = ? AND provider_id = ?",
                    requestId, actor.id());
        });
    }

    private void lockProvider(Actor actor, UUID requestId) {
        if (!"provider".equals(actor.role())) throw access.forbidden();
        Boolean allowed = jdbc.query("""
                SELECT TRUE FROM public.rescue_requests rr
                JOIN public.profiles profile ON profile.id = rr.assigned_provider_id
                WHERE rr.id = ? AND rr.assigned_provider_id = ? AND rr.status = 'en_route'
                  AND profile.role = 'provider' AND profile.is_active
                FOR UPDATE OF rr
                """, rs -> { return rs.next(); }, requestId, actor.id());
        if (!Boolean.TRUE.equals(allowed)) {
            throw new ApiException(HttpStatus.CONFLICT, "LIVE_LOCATION_NOT_ACTIVE",
                    "Ca đã đổi trạng thái. Chia sẻ vị trí đã dừng.");
        }
    }

    public Tracking read(Actor actor, UUID requestId) {
        // One statement checks participation and the case state together with the point.
        return jdbc.query("""
                SELECT rr.status, live.latitude, live.longitude, live.accuracy_m, live.recorded_at,
                  live.recorded_at >= statement_timestamp() - INTERVAL '30 seconds' AS fresh
                FROM public.rescue_requests rr
                LEFT JOIN public.provider_live_locations live ON live.request_id = rr.id
                  AND live.provider_id = rr.assigned_provider_id AND rr.status = 'en_route'
                WHERE rr.id = ? AND (rr.customer_id = ? OR rr.assigned_provider_id = ? OR ? = 'admin')
                """, rs -> {
                    if (!rs.next()) throw access.forbidden();
                    if (!"en_route".equals(rs.getString("status"))) return new Tracking(null, "inactive");
                    if (rs.getTimestamp("recorded_at") == null) return new Tracking(null, "pending");
                    LocationPoint location = new LocationPoint(rs.getDouble("latitude"), rs.getDouble("longitude"),
                            rs.getDouble("accuracy_m"), rs.getTimestamp("recorded_at").toInstant());
                    return new Tracking(location, rs.getBoolean("fresh") ? "live" : "stale");
                }, requestId, actor.id(), actor.id(), actor.role());
    }
}
