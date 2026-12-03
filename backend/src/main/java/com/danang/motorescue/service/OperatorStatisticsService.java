package com.danang.motorescue.service;

import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OperatorStatisticsService {
    public record DailyCount(LocalDate date, long count, long completed, long cancelled) {
        public DailyCount(LocalDate date, long count) {
            this(date, count, 0L, 0L);
        }
    }

    public record StatusCount(String status, long count) {}

    public record Summary(long openCases, long waitingCases, long verifiedTeams, long openAlerts) {}

    public record PeriodOverview(
            long totalCases,
            long completedCases,
            long cancelledCases,
            long activeCases,
            double completionRate,
            double cancellationRate,
            Double averageEtaMinutes,
            Double averageRating,
            long reviewCount,
            long incidentCount,
            long openIncidents,
            long activeCustomers,
            long activeProviders) {}

    public record ServiceBreakdown(
            String serviceCode,
            String serviceLabel,
            String iconName,
            long totalCount,
            long completedCount,
            long cancelledCount,
            Double averageEtaMinutes) {}

    public record TeamPerformance(
            UUID teamId,
            String teamName,
            String status,
            int activeProviders,
            long totalCases,
            long completedCases,
            long cancelledCases,
            Double averageRating,
            long ratingCount) {}

    public record CancellationBreakdown(String code, long count) {}

    public record Statistics(
            String timezone,
            LocalDate fromDate,
            LocalDate toDate,
            Summary summary,
            List<DailyCount> daily,
            List<StatusCount> statuses,
            String period,
            String granularity,
            PeriodOverview overview,
            List<ServiceBreakdown> services,
            List<TeamPerformance> teams,
            List<CancellationBreakdown> cancellations) {}

    record Range(LocalDate from, LocalDate to, String granularity) {}

    private final JdbcTemplate jdbc;

    public OperatorStatisticsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Statistics statistics(Actor actor) {
        return statistics(actor, "week", null, null);
    }

    static double percentage(long part, long total) {
        if (total <= 0 || part <= 0) {
            return 0.0;
        }
        return Math.round((part * 1000.0) / total) / 10.0;
    }

    static Range range(String period, Integer year, Integer month, LocalDate today) {
        int selectedYear = year == null ? today.getYear() : year;
        int selectedMonth = month == null ? today.getMonthValue() : month;
        if (!List.of("week", "month", "year").contains(period)
                || selectedYear < 2000
                || selectedYear > today.getYear() + 1
                || selectedMonth < 1
                || selectedMonth > 12) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_STATISTICS_PERIOD",
                    "Khoảng thời gian thống kê không hợp lệ.");
        }
        if ("week".equals(period)) {
            return new Range(today.minusDays(6), today, "day");
        }
        LocalDate from = LocalDate.of(selectedYear, "year".equals(period) ? 1 : selectedMonth, 1);
        return new Range(
                from,
                ("year".equals(period) ? from.plusYears(1) : from.plusMonths(1)).minusDays(1),
                "year".equals(period) ? "month" : "day");
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Statistics statistics(Actor actor, String period, Integer year, Integer month) {
        if (!"admin".equals(actor.role())) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "ROLE_REQUIRED",
                    "Chỉ quản trị viên được xem thống kê.");
        }
        var zone = ZoneId.of("Asia/Ho_Chi_Minh");
        var today = LocalDate.now(zone);
        var range = range(period, year, month, today);
        var from = range.from();
        var to = range.to();
        var start = Timestamp.from(from.atStartOfDay(zone).toInstant());
        var end = Timestamp.from(to.plusDays(1).atStartOfDay(zone).toInstant());
        String locale = "en".equalsIgnoreCase(actor.locale()) ? "en" : "vi";

        Summary summary = jdbc.queryForObject("""
            SELECT
              (SELECT COUNT(*) FROM public.rescue_requests WHERE status NOT IN ('completed','cancelled')) AS open_cases,
              (SELECT COUNT(*) FROM public.rescue_requests WHERE status IN ('searching','offered','no_provider','needs_dispatch')) AS waiting_cases,
              (SELECT COUNT(*) FROM public.rescue_teams WHERE status = 'verified') AS verified_teams,
              (SELECT COUNT(*) FROM public.case_attention_flags WHERE status = 'open') AS open_alerts
            """, (rs, row) -> new Summary(
                rs.getLong("open_cases"),
                rs.getLong("waiting_cases"),
                rs.getLong("verified_teams"),
                rs.getLong("open_alerts")));

        List<DailyCount> counts = jdbc.query("""
            SELECT
              date_trunc(?, requested_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
              COUNT(*) AS total_count,
              COUNT(*) FILTER (WHERE status = 'completed') AS completed_count,
              COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled_count
            FROM public.rescue_requests
            WHERE requested_at >= ? AND requested_at < ?
            GROUP BY day
            ORDER BY day
            """, (rs, row) -> new DailyCount(
                rs.getDate("day").toLocalDate(),
                rs.getLong("total_count"),
                rs.getLong("completed_count"),
                rs.getLong("cancelled_count")), range.granularity(), start, end);

        Map<LocalDate, DailyCount> byDate = counts.stream()
                .collect(Collectors.toMap(DailyCount::date, Function.identity(), (a, b) -> new DailyCount(
                        a.date(),
                        a.count() + b.count(),
                        a.completed() + b.completed(),
                        a.cancelled() + b.cancelled())));

        var dates = "month".equals(range.granularity())
                ? java.util.stream.IntStream.range(0, 12).mapToObj(from::plusMonths)
                : from.datesUntil(to.plusDays(1));
        List<DailyCount> daily = dates
                .map(date -> byDate.getOrDefault(date, new DailyCount(date, 0L, 0L, 0L)))
                .toList();

        List<StatusCount> statuses = jdbc.query("""
            SELECT status, COUNT(*) AS count
            FROM public.rescue_requests
            WHERE requested_at >= ? AND requested_at < ?
            GROUP BY status
            ORDER BY status
            """, (rs, row) -> new StatusCount(rs.getString("status"), rs.getLong("count")), start, end);

        PeriodOverview overview = jdbc.queryForObject("""
            SELECT
              COUNT(*) AS total_cases,
              COUNT(*) FILTER (WHERE status = 'completed') AS completed_cases,
              COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled_cases,
              COUNT(*) FILTER (WHERE status NOT IN ('completed', 'cancelled')) AS active_cases,
              ROUND(AVG(eta_minutes)::numeric, 1) AS avg_eta_minutes,
              COUNT(DISTINCT customer_id) AS active_customers,
              COUNT(DISTINCT assigned_provider_id) FILTER (WHERE assigned_provider_id IS NOT NULL) AS active_providers,
              (SELECT ROUND(AVG(r.rating)::numeric, 2)
                 FROM public.reviews r
                 JOIN public.rescue_requests rr2 ON rr2.id = r.request_id
                 WHERE NOT r.is_hidden AND rr2.requested_at >= ? AND rr2.requested_at < ?) AS avg_rating,
              (SELECT COUNT(*)
                 FROM public.reviews r
                 JOIN public.rescue_requests rr2 ON rr2.id = r.request_id
                 WHERE NOT r.is_hidden AND rr2.requested_at >= ? AND rr2.requested_at < ?) AS review_count,
              (SELECT COUNT(*)
                 FROM public.incident_reports ir
                 WHERE ir.created_at >= ? AND ir.created_at < ?) AS incident_count,
              (SELECT COUNT(*)
                 FROM public.incident_reports ir
                 WHERE ir.status = 'open' AND ir.created_at >= ? AND ir.created_at < ?) AS open_incidents
            FROM public.rescue_requests
            WHERE requested_at >= ? AND requested_at < ?
            """, (rs, row) -> {
                long totalCases = rs.getLong("total_cases");
                long completedCases = rs.getLong("completed_cases");
                long cancelledCases = rs.getLong("cancelled_cases");
                long activeCases = rs.getLong("active_cases");
                Double avgEta = rs.getObject("avg_eta_minutes") == null ? null : rs.getDouble("avg_eta_minutes");
                Double avgRating = rs.getObject("avg_rating") == null ? null : rs.getDouble("avg_rating");
                return new PeriodOverview(
                        totalCases,
                        completedCases,
                        cancelledCases,
                        activeCases,
                        percentage(completedCases, totalCases),
                        percentage(cancelledCases, totalCases),
                        avgEta,
                        avgRating,
                        rs.getLong("review_count"),
                        rs.getLong("incident_count"),
                        rs.getLong("open_incidents"),
                        rs.getLong("active_customers"),
                        rs.getLong("active_providers"));
            }, start, end, start, end, start, end, start, end, start, end);

        List<ServiceBreakdown> services = jdbc.query("""
            SELECT
              st.code AS service_code,
              CASE WHEN ? = 'en' THEN st.label_en ELSE st.label_vi END AS service_label,
              st.icon_name,
              COUNT(rr.id) AS total_count,
              COUNT(rr.id) FILTER (WHERE rr.status = 'completed') AS completed_count,
              COUNT(rr.id) FILTER (WHERE rr.status = 'cancelled') AS cancelled_count,
              ROUND(AVG(rr.eta_minutes)::numeric, 1) AS avg_eta_minutes
            FROM public.service_types st
            LEFT JOIN public.rescue_requests rr
              ON rr.service_code = st.code AND rr.requested_at >= ? AND rr.requested_at < ?
            WHERE st.is_active OR rr.id IS NOT NULL
            GROUP BY st.code, st.label_en, st.label_vi, st.icon_name, st.sort_order
            ORDER BY total_count DESC, st.sort_order ASC
            """, (rs, row) -> new ServiceBreakdown(
                rs.getString("service_code"),
                rs.getString("service_label"),
                rs.getString("icon_name"),
                rs.getLong("total_count"),
                rs.getLong("completed_count"),
                rs.getLong("cancelled_count"),
                rs.getObject("avg_eta_minutes") == null ? null : rs.getDouble("avg_eta_minutes")),
                locale, start, end);

        List<TeamPerformance> teams = jdbc.query("""
            SELECT
              t.id AS team_id,
              t.name AS team_name,
              t.status AS team_status,
              (SELECT COUNT(*)
                 FROM public.provider_members pm
                 WHERE pm.team_id = t.id AND pm.status = 'active') AS active_providers,
              COUNT(rr.id) AS total_cases,
              COUNT(rr.id) FILTER (WHERE rr.status = 'completed') AS completed_cases,
              COUNT(rr.id) FILTER (WHERE rr.status = 'cancelled') AS cancelled_cases,
              (SELECT ROUND(AVG(r.rating)::numeric, 2)
                 FROM public.reviews r
                 JOIN public.rescue_requests rr2 ON rr2.id = r.request_id
                 WHERE r.team_id = t.id AND NOT r.is_hidden
                   AND rr2.requested_at >= ? AND rr2.requested_at < ?) AS avg_rating,
              (SELECT COUNT(*)
                 FROM public.reviews r
                 JOIN public.rescue_requests rr2 ON rr2.id = r.request_id
                 WHERE r.team_id = t.id AND NOT r.is_hidden
                   AND rr2.requested_at >= ? AND rr2.requested_at < ?) AS rating_count
            FROM public.rescue_teams t
            LEFT JOIN public.rescue_requests rr
              ON rr.assigned_team_id = t.id AND rr.requested_at >= ? AND rr.requested_at < ?
            GROUP BY t.id, t.name, t.status
            ORDER BY total_cases DESC, completed_cases DESC, t.name ASC
            LIMIT 20
            """, (rs, row) -> new TeamPerformance(
                rs.getObject("team_id", UUID.class),
                rs.getString("team_name"),
                rs.getString("team_status"),
                rs.getInt("active_providers"),
                rs.getLong("total_cases"),
                rs.getLong("completed_cases"),
                rs.getLong("cancelled_cases"),
                rs.getObject("avg_rating") == null ? null : rs.getDouble("avg_rating"),
                rs.getLong("rating_count")),
                start, end, start, end, start, end);

        List<CancellationBreakdown> cancellations = jdbc.query("""
            SELECT
              COALESCE(cancellation_code, 'unspecified') AS code,
              COUNT(*) AS count
            FROM public.rescue_requests
            WHERE status = 'cancelled' AND requested_at >= ? AND requested_at < ?
            GROUP BY COALESCE(cancellation_code, 'unspecified')
            ORDER BY count DESC, code ASC
            """, (rs, row) -> new CancellationBreakdown(
                rs.getString("code"),
                rs.getLong("count")), start, end);

        return new Statistics(
                zone.getId(),
                from,
                to,
                summary,
                daily,
                statuses,
                period,
                range.granularity(),
                overview,
                services,
                teams,
                cancellations);
    }
}
