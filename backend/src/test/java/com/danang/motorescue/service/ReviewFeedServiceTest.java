package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class ReviewFeedServiceTest {
    private final RecordingJdbc jdbc = new RecordingJdbc();
    private final ReviewFeedService service = new ReviewFeedService(jdbc);
    private final Actor admin = new Actor(UUID.randomUUID(), "Admin", "admin", "vi");
    private final Actor customer = new Actor(UUID.randomUUID(), "Customer", "customer", "vi");
    private final Actor provider = new Actor(UUID.randomUUID(), "Provider", "provider", "vi");

    @Test
    void ordersProvidersByAverageRatingDescendingAndFiltersByQuery() {
        service.providers(admin, "Minh_100%");
        assertThat(jdbc.sql).contains("ORDER BY average_rating DESC, review_count DESC, pm.display_name ASC");
        assertThat(jdbc.parameters).containsExactly(false, admin.id(), "Minh_100%", "%Minh\\_100\\%%", "%Minh\\_100\\%%");
    }

    @Test
    void ordersProviderReviewsDescendingByStarsAndAppliesStarFilter() {
        UUID providerId = UUID.randomUUID();
        service.providerReviews(customer, providerId, 5, "all");
        assertThat(jdbc.sql).contains("AND NOT r.is_hidden", "AND r.rating = ?", "ORDER BY r.rating DESC, r.created_at DESC, r.id DESC");
        assertThat(jdbc.parameters).containsExactly("vi", providerId, 5);
    }

    @Test
    void rejectsOutOfRangeStarFiltersAndCrossProviderReads() {
        UUID otherProvider = UUID.randomUUID();
        assertThatThrownBy(() -> service.providerReviews(admin, otherProvider, 6, "all"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("INVALID_RATING_FILTER"));
        assertThatThrownBy(() -> service.providerReviews(provider, otherProvider, null, "visible"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("FORBIDDEN"));
    }

    private static class RecordingJdbc extends JdbcTemplate {
        String sql;
        Object[] parameters;

        @Override
        public <T> List<T> query(String sql, RowMapper<T> rowMapper, Object... args) {
            this.sql = sql;
            this.parameters = args;
            return List.of();
        }
    }
}
