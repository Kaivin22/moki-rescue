package com.danang.motorescue.service;

import com.danang.motorescue.config.PushProperties;
import com.danang.motorescue.service.ExpoPushProtocol.Ticket;
import com.fasterxml.jackson.databind.JsonNode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.ResourceAccessException;

@Service
public class PushNotificationService {
    private record Recipient(UUID deviceId, String token, String locale) {}
    private record Copy(String title, String body) {}
    public enum DeliveryResult { SENT, FAILED, RETRY }
    private record Pending(UUID id, UUID deviceId, UUID requestId, NotificationKind kind, String detail, int ttl) {}
    private static final Logger log = LoggerFactory.getLogger(PushNotificationService.class);
    private final JdbcTemplate jdbc;
    private final RestClient client;
    private final PushProperties properties;

    public PushNotificationService(
            JdbcTemplate jdbc,
            @Qualifier("pushRestClient") RestClient client,
            PushProperties properties) {
        this.jdbc = jdbc;
        this.client = client;
        this.properties = properties;
    }

    public void notifyUser(UUID userId, NotificationKind kind, String detail, UUID requestId) {
        if (userId == null) return;
        enqueue(userId, false, kind, detail, requestId);
    }

    public void notifyStaff(NotificationKind kind, String detail, UUID requestId) {
        // Normal case progress belongs to its participants, never the admin inbox.
        if (kind != NotificationKind.SUPPORT_REQUESTED) return;
        // V17 groups the admin inbox by case. A stable push key also prevents
        // repeated device alerts after the admin has read the inbox item.
        enqueue(null, true, kind, "case_support", requestId);
    }

    int maxDeliveryAttempts() {
        return properties.sendMaxAttempts();
    }

    double initialBackoffSeconds() {
        return properties.sendInitialBackoff().toMillis() / 1000.0;
    }

    private void enqueue(UUID userId, boolean staff, NotificationKind kind, String detail, UUID requestId) {
        // Synchronous JDBC only: callers enqueue in the same transaction as their mutation.
        if (detail != null && !detail.matches("^[a-z0-9_]{1,100}$")) {
            throw new IllegalArgumentException("Push detail must be an operational code");
        }
        // One inbox item per account/event, even without a registered device (e.g. Expo Go).
        // Incident creation already produces a ticket-linked item via the V11 trigger.
        if (!(kind == NotificationKind.SUPPORT_REQUESTED && "incident_report".equals(detail))) {
            Copy vi = copy(kind, detail == null ? "" : detail, false);
            Copy en = copy(kind, detail == null ? "" : detail, true);
            jdbc.update("""
                    INSERT INTO public.user_notifications(user_id, kind, title, body, target_type, target_id, event_key)
                    SELECT profile.id, ?, CASE WHEN profile.locale = 'en' THEN ? ELSE ? END,
                      CASE WHEN profile.locale = 'en' THEN ? ELSE ? END, 'rescue', rr.id,
                      'rescue:' || rr.id || ':' || rr.version || ':' || ? || ':' || ?
                    FROM public.profiles profile JOIN public.rescue_requests rr ON rr.id = ?
                    WHERE profile.is_active AND ((? AND profile.role = 'admin') OR profile.id = ?)
                    ON CONFLICT (user_id, event_key) DO NOTHING
                    """, kind.name(), en.title(), vi.title(), en.body(), vi.body(), kind.name(),
                    detail == null ? "" : detail, requestId, staff, userId);
        }
        jdbc.update("""
                INSERT INTO public.push_outbox(device_id, request_id, request_version, kind, detail, expires_at)
                SELECT device.id, rr.id, CASE WHEN ? THEN 0 ELSE rr.version END, ?, ?,
                       CASE WHEN ? = 'NEW_OFFER' THEN COALESCE((
                         SELECT offer.expires_at FROM public.dispatch_offers offer
                         WHERE offer.request_id = rr.id AND offer.provider_id = device.user_id
                           AND offer.status = 'pending'
                       ), NOW()) ELSE NOW() + INTERVAL '15 minutes' END
                FROM public.push_devices device
                JOIN public.profiles profile ON profile.id = device.user_id
                JOIN public.rescue_requests rr ON rr.id = ?
                WHERE device.is_active AND profile.is_active
                  AND ((? AND profile.role = 'admin') OR device.user_id = ?)
                ON CONFLICT (device_id, request_id, request_version, kind, detail) DO NOTHING
                """, staff, kind.name(), detail == null ? "" : detail, kind.name(), requestId, staff, userId);
    }

    public DeliveryResult deliver(UUID notificationId) {
        Pending pending = jdbc.query("""
                SELECT id, device_id, request_id, kind, detail,
                       GREATEST(0, EXTRACT(EPOCH FROM expires_at - NOW())::INTEGER) AS ttl
                FROM public.push_outbox WHERE id = ? AND state = 'pending' AND expires_at > NOW()
                """, rs -> rs.next() ? new Pending(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getObject(3, UUID.class), NotificationKind.valueOf(rs.getString(4)), rs.getString(5), rs.getInt(6)) : null,
                notificationId);
        if (pending == null) return DeliveryResult.FAILED;
        Recipient recipient = jdbc.query("""
                SELECT device.id, device.expo_push_token, profile.locale
                FROM public.push_devices device JOIN public.profiles profile ON profile.id = device.user_id
                WHERE device.id = ? AND device.is_active AND profile.is_active
                  AND (? <> 'NEW_OFFER' OR EXISTS (
                    SELECT 1 FROM public.dispatch_offers offer
                    WHERE offer.request_id = ? AND offer.provider_id = device.user_id
                      AND public.api_offer_is_receivable(offer.id, statement_timestamp())))
                """, rs -> rs.next() ? new Recipient(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3)) : null,
                pending.deviceId(), pending.kind().name(), pending.requestId());
        if (recipient == null) return DeliveryResult.FAILED;
        Copy copy = copy(pending.kind(), pending.detail(), "en".equals(recipient.locale()));
        Map<String, Object> message = Map.of(
                "to", recipient.token(), "title", copy.title(), "body", copy.body(),
                "sound", "default", "channelId", "rescue-updates", "ttl", pending.ttl(),
                "data", Map.of("requestId", pending.requestId().toString(), "route", "/rescue/" + pending.requestId(),
                        "notificationId", pending.id().toString()));
        try {
            JsonNode response = client.post().uri(properties.expoUrl())
                    .header(HttpHeaders.ACCEPT, "application/json")
                    .headers(headers -> {
                        if (!properties.accessToken().isBlank()) headers.setBearerAuth(properties.accessToken());
                    })
                    .body(List.of(message)).retrieve().body(JsonNode.class);
            List<Ticket> tickets = ExpoPushProtocol.parseTickets(response, 1);
            Instant nextCheckAt = Instant.now().plus(properties.receiptInitialDelay());
            for (int index = 0; index < tickets.size(); index++) {
                Ticket ticket = tickets.get(index);
                if (ticket.accepted()) {
                    try {
                        jdbc.update("""
                                INSERT INTO public.push_delivery_receipts(
                                  push_device_id, expo_ticket_id, next_check_at
                                ) VALUES (?, ?, ?)
                                ON CONFLICT (expo_ticket_id) DO NOTHING
                                """, recipient.deviceId(), ticket.id(), Timestamp.from(nextCheckAt));
                    } catch (DataIntegrityViolationException ignored) {
                        // The installation may have been unregistered while Expo accepted the batch.
                    }
                } else if (ExpoPushProtocol.deviceNotRegistered(ticket.errorCode())) {
                    jdbc.update("UPDATE public.push_devices SET is_active = FALSE WHERE id = ?", recipient.deviceId());
                    return DeliveryResult.FAILED;
                } else if ("MessageRateExceeded".equals(ticket.errorCode())) {
                    return DeliveryResult.RETRY;
                } else {
                    log.warn("Expo push ticket rejected ({})", ticket.errorCode());
                    return DeliveryResult.FAILED;
                }
            }
            return DeliveryResult.SENT;
        } catch (IllegalArgumentException exception) {
            log.warn("Push ticket response rejected ({})", exception.getClass().getSimpleName());
            return DeliveryResult.RETRY;
        } catch (RestClientException exception) {
            log.warn("Push delivery deferred ({})", exception.getClass().getSimpleName());
            return isTransient(exception) ? DeliveryResult.RETRY : DeliveryResult.FAILED;
        }
    }

    private boolean isTransient(RestClientException exception) {
        if (exception instanceof ResourceAccessException) return true;
        if (exception instanceof RestClientResponseException response) {
            int status = response.getStatusCode().value();
            return status == 429 || status >= 500;
        }
        return false;
    }

    private Copy copy(NotificationKind kind, String detail, boolean english) {
        if (english) {
            return switch (kind) {
                case NEW_OFFER -> new Copy("New rescue offer", "A request matches your verified capability and service area.");
                case NO_PROVIDER -> "provider_withdrew_en_route".equals(detail)
                        ? new Copy("Rescue provider cancelled the trip", "The en-route provider cannot continue. Open the app to view the reason and choose your next step.")
                        : new Copy("No rescue team found", "No suitable partner is currently available. You can retry from request details.");
                case PROVIDER_ASSIGNED -> new Copy("Rescue provider assigned", "A provider accepted the request. You can now track it in the app.");
                case REQUEST_CANCELLED -> "provider".equals(detail)
                        ? new Copy("Rescue not completed", "The rescue provider marked this case as not completed. Open the case to view the reason or report an issue.")
                        : new Copy("Request cancelled", "The rescue request was cancelled by " + cancelledBy(detail, true) + ".");
                case STATUS_CHANGED -> new Copy("Request status changed", englishStatus(detail));
                case QUOTE_SUBMITTED -> new Copy("New quote", "Review and approve the quote before the provider starts work.");
                case QUOTE_DECIDED -> new Copy("Customer responded to quote", "Open the rescue request to view the decision.");
                case SUPPORT_REQUESTED -> new Copy("Customer needs dispatch support", "Open the attention queue and review the request.");
            };
        }
        return switch (kind) {
            case NEW_OFFER -> new Copy("Đề nghị cứu hộ mới", "Có một ca phù hợp với năng lực và vùng phục vụ của bạn.");
            case NO_PROVIDER -> "provider_withdrew_en_route".equals(detail)
                    ? new Copy("Cứu hộ viên đã hủy chuyến", "Cứu hộ viên đang di chuyển không thể tiếp tục. Mở ứng dụng để xem lý do và chọn phương án xử lý.")
                    : new Copy("Chưa tìm được đội cứu hộ", "Hiện chưa có đối tác phù hợp. Bạn có thể thử tìm lại từ chi tiết yêu cầu.");
            case PROVIDER_ASSIGNED -> new Copy("Đã có cứu hộ viên", "Một cứu hộ viên đã nhận ca. Bạn có thể theo dõi trong ứng dụng.");
            case REQUEST_CANCELLED -> "provider".equals(detail)
                    ? new Copy("Ca cứu hộ không hoàn thành", "Cứu hộ viên xác nhận không thể hoàn thành ca. Mở chi tiết ca để xem lý do hoặc gửi khiếu nại.")
                    : new Copy("Yêu cầu đã được hủy", "Ca cứu hộ đã được " + cancelledBy(detail, false) + " hủy.");
            case STATUS_CHANGED -> new Copy("Trạng thái ca đã thay đổi", vietnameseStatus(detail));
            case QUOTE_SUBMITTED -> new Copy("Có báo giá mới", "Hãy kiểm tra nội dung và xác nhận trước khi cứu hộ viên thực hiện.");
            case QUOTE_DECIDED -> new Copy("Khách đã phản hồi báo giá", "Mở ca cứu hộ để xem quyết định mới.");
            case SUPPORT_REQUESTED -> new Copy("Khách cần điều phối hỗ trợ", "Mở hàng đợi cảnh báo để kiểm tra yêu cầu.");
        };
    }

    private String cancelledBy(String role, boolean english) {
        if (english) return switch (role) {
            case "provider" -> "the rescue provider";
            case "admin" -> "the operations administrator";
            default -> "the customer";
        };
        return switch (role) {
            case "provider" -> "cứu hộ viên";
            case "admin" -> "quản trị viên vận hành";
            default -> "khách";
        };
    }

    private String englishStatus(String status) {
        return switch (status) {
            case "en_route" -> "The rescue provider started travelling.";
            case "awaiting_arrival_confirmation" -> "The provider reported arrival. Check before confirming.";
            case "arrived" -> "The customer confirmed provider arrival.";
            case "diagnosing" -> "The rescue provider has met you and is assisting now.";
            case "quote_approved" -> "The quote was approved. The provider must confirm before starting work.";
            case "repairing" -> "The provider started the approved repair.";
            case "transporting" -> "The provider started the approved transport.";
            case "awaiting_completion" -> "The provider requested completion confirmation.";
            case "completed" -> "The rescue case is complete. You can leave a review or report a problem.";
            default -> "Open the app to view the latest update.";
        };
    }

    private String vietnameseStatus(String status) {
        return switch (status) {
            case "en_route" -> "Cứu hộ viên đã bắt đầu di chuyển.";
            case "awaiting_arrival_confirmation" -> "Cứu hộ viên cho biết đã đến. Hãy kiểm tra trước khi xác nhận.";
            case "arrived" -> "Khách đã xác nhận cứu hộ viên có mặt.";
            case "diagnosing" -> "Cứu hộ viên đã gặp bạn và đang tiến hành hỗ trợ.";
            case "quote_approved" -> "Báo giá đã được duyệt. Cứu hộ viên cần xác nhận trước khi bắt đầu.";
            case "repairing" -> "Cứu hộ viên đã bắt đầu công việc sửa xe được duyệt.";
            case "transporting" -> "Cứu hộ viên đã bắt đầu vận chuyển theo báo giá được duyệt.";
            case "awaiting_completion" -> "Cứu hộ viên yêu cầu xác nhận hoàn tất.";
            case "completed" -> "Ca cứu hộ đã hoàn tất. Bạn có thể đánh giá hoặc báo vấn đề.";
            default -> "Mở ứng dụng để xem cập nhật mới.";
        };
    }
}
