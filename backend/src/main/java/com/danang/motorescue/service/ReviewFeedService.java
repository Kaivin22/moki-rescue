package com.danang.motorescue.service;

import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ReviewFeedService {
    public record Entry(UUID id, String providerName, short rating, String comment, boolean hidden, Instant createdAt) {}
    public record Page(List<Entry> items, Integer nextOffset) {}

    public record ProviderReviewSummary(
            UUID providerId,
            String providerName,
            String teamName,
            double averageRating,
            int reviewCount,
            int fiveStarCount,
            int fourStarCount,
            int threeStarCount,
            int twoStarCount,
            int oneStarCount) {}

    public record ProviderReviewItem(
            UUID id,
            UUID requestId,
            UUID providerId,
            String providerName,
            String teamName,
            String serviceLabel,
            String pickupAreaLabel,
            short rating,
            String comment,
            boolean hidden,
            Instant createdAt) {}

    private final JdbcTemplate jdbc;

    public ReviewFeedService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Page list(Actor actor, int offset) {
        requireViewer(actor);
        int start = Math.max(0, offset);
        List<Entry> rows = jdbc.query("""
                SELECT r.id, p.display_name, r.rating, r.comment, r.is_hidden, r.created_at
                FROM public.reviews r JOIN public.provider_members p ON p.user_id = r.provider_id
                WHERE (? = 'admin' OR NOT r.is_hidden)
                  AND (? = 'admin' OR (? = 'provider' AND r.provider_id = ?)
                    OR (? = 'customer' AND (r.customer_id = ? OR EXISTS (
                      SELECT 1 FROM public.rescue_requests mine
                      WHERE mine.customer_id = ? AND mine.assigned_provider_id = r.provider_id))))
                ORDER BY r.created_at DESC, r.id DESC LIMIT 51 OFFSET ?
                """, (rs, n) -> new Entry(rs.getObject("id", UUID.class), rs.getString("display_name"),
                rs.getShort("rating"), rs.getString("comment"), rs.getBoolean("is_hidden"),
                rs.getTimestamp("created_at").toInstant()),
                actor.role(), actor.role(), actor.role(), actor.id(), actor.role(), actor.id(), actor.id(), start);
        return new Page(rows.stream().limit(50).toList(), rows.size() > 50 ? start + 50 : null);
    }

    public List<ProviderReviewSummary> providers(Actor actor, String query) {
        requireViewer(actor);
        String cleanQuery = query == null ? "" : query.trim();
        String escapedQuery = cleanQuery.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        String likePattern = "%" + escapedQuery + "%";
        boolean onlySelf = "provider".equals(actor.role());
        return jdbc.query("""
                SELECT pm.user_id AS provider_id,
                       pm.display_name AS provider_name,
                       t.name AS team_name,
                       COALESCE(ROUND(AVG(r.rating) FILTER (WHERE NOT r.is_hidden)::NUMERIC, 2), 0) AS average_rating,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden)::INTEGER AS review_count,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden AND r.rating = 5)::INTEGER AS star_5,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden AND r.rating = 4)::INTEGER AS star_4,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden AND r.rating = 3)::INTEGER AS star_3,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden AND r.rating = 2)::INTEGER AS star_2,
                       COUNT(r.id) FILTER (WHERE NOT r.is_hidden AND r.rating = 1)::INTEGER AS star_1
                FROM public.provider_members pm
                JOIN public.rescue_teams t ON t.id = pm.team_id
                LEFT JOIN public.reviews r ON r.provider_id = pm.user_id
                WHERE (NOT ? OR pm.user_id = ?)
                  AND (? = '' OR pm.display_name ILIKE ? ESCAPE '\\' OR t.name ILIKE ? ESCAPE '\\')
                GROUP BY pm.user_id, pm.display_name, t.name
                ORDER BY average_rating DESC, review_count DESC, pm.display_name ASC
                LIMIT 200
                """, (rs, rowNum) -> {
            BigDecimal avg = rs.getBigDecimal("average_rating");
            return new ProviderReviewSummary(
                    rs.getObject("provider_id", UUID.class),
                    rs.getString("provider_name"),
                    rs.getString("team_name"),
                    avg == null ? 0.0 : avg.doubleValue(),
                    rs.getInt("review_count"),
                    rs.getInt("star_5"),
                    rs.getInt("star_4"),
                    rs.getInt("star_3"),
                    rs.getInt("star_2"),
                    rs.getInt("star_1"));
        }, onlySelf, actor.id(), cleanQuery, likePattern, likePattern);
    }

    public List<ProviderReviewItem> providerReviews(Actor actor, UUID providerId, Integer rating, String status) {
        requireViewer(actor);
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RATING_FILTER", "Bộ lọc số sao phải từ 1 đến 5.");
        }
        boolean isAdmin = "admin".equals(actor.role());
        if ("provider".equals(actor.role()) && !actor.id().equals(providerId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn chỉ có thể xem đánh giá của chính mình.");
        }
        String normalizedStatus = status == null || status.isBlank() ? (isAdmin ? "all" : "visible") : status.trim();
        if (!List.of("all", "visible", "hidden").contains(normalizedStatus)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_STATUS", "Bộ lọc trạng thái không hợp lệ.");
        }
        if (!isAdmin) {
            normalizedStatus = "visible";
        }
        var args = new ArrayList<Object>();
        StringBuilder sql = new StringBuilder("""
                SELECT r.id, r.request_id, r.customer_id, r.provider_id,
                       pm.display_name AS provider_name,
                       t.name AS team_name,
                       CASE WHEN ? = 'en' THEN st.label_en ELSE st.label_vi END AS service_label,
                       rr.pickup_area_label,
                       r.rating, r.comment, r.is_hidden, r.created_at
                FROM public.reviews r
                JOIN public.provider_members pm ON pm.user_id = r.provider_id
                JOIN public.rescue_teams t ON t.id = r.team_id
                JOIN public.rescue_requests rr ON rr.id = r.request_id
                JOIN public.service_types st ON st.code = rr.service_code
                WHERE r.provider_id = ?
                """);
        args.add(actor.locale());
        args.add(providerId);
        if ("visible".equals(normalizedStatus)) {
            sql.append(" AND NOT r.is_hidden");
        } else if ("hidden".equals(normalizedStatus)) {
            sql.append(" AND r.is_hidden");
        }
        if (rating != null) {
            sql.append(" AND r.rating = ?");
            args.add(rating);
        }
        sql.append(" ORDER BY r.rating DESC, r.created_at DESC, r.id DESC LIMIT 200");
        return jdbc.query(sql.toString(), (rs, rowNum) -> {
            UUID customerId = rs.getObject("customer_id", UUID.class);
            UUID rowProviderId = rs.getObject("provider_id", UUID.class);
            boolean canOpenCase = isAdmin
                    || actor.id().equals(rowProviderId)
                    || actor.id().equals(customerId);
            return new ProviderReviewItem(
                    rs.getObject("id", UUID.class),
                    canOpenCase ? rs.getObject("request_id", UUID.class) : null,
                    rowProviderId,
                    rs.getString("provider_name"),
                    rs.getString("team_name"),
                    rs.getString("service_label"),
                    canOpenCase ? rs.getString("pickup_area_label") : null,
                    rs.getShort("rating"),
                    rs.getString("comment"),
                    rs.getBoolean("is_hidden"),
                    rs.getTimestamp("created_at").toInstant());
        }, args.toArray());
    }

    private void requireViewer(Actor actor) {
        if (!List.of("customer", "provider", "admin").contains(actor.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Không có quyền xem đánh giá.");
        }
    }
}
