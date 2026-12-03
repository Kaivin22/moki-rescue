package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.assertThat;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import com.danang.motorescue.web.ApiException;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;

class OperatorStatisticsServiceTest {
    @Test void usesCalendarMonthIncludingLeapDay() {
        var range = OperatorStatisticsService.range("month", 2024, 2, LocalDate.of(2026, 11, 30));
        assertThat(range.from()).isEqualTo(LocalDate.of(2024, 2, 1));
        assertThat(range.to()).isEqualTo(LocalDate.of(2024, 2, 29));
        assertThat(range.granularity()).isEqualTo("day");
    }
    @Test void yearUsesTwelveMonthlyBuckets() {
        var range = OperatorStatisticsService.range("year", 2025, null, LocalDate.of(2026, 11, 30));
        assertThat(range.from()).isEqualTo(LocalDate.of(2025, 1, 1));
        assertThat(range.to()).isEqualTo(LocalDate.of(2025, 12, 31));
        assertThat(range.granularity()).isEqualTo("month");
    }
    @Test void defaultWeekCrossesTheYearBoundary() {
        var range = OperatorStatisticsService.range("week", null, null, LocalDate.of(2026, 1, 3));
        assertThat(range.from()).isEqualTo(LocalDate.of(2025, 12, 28));
        assertThat(range.to()).isEqualTo(LocalDate.of(2026, 1, 3));
    }
    @Test void rejectsInvalidAndUnboundedPeriods() {
        var today = LocalDate.of(2026, 11, 30);
        assertThatThrownBy(() -> OperatorStatisticsService.range("all", null, null, today)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> OperatorStatisticsService.range("month", 2026, 13, today)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> OperatorStatisticsService.range("year", 1999, null, today)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> OperatorStatisticsService.range("year", 2099, null, today)).isInstanceOf(ApiException.class);
    }
    @Test void computesRoundedPercentagesSafely() {
        assertThat(OperatorStatisticsService.percentage(0, 0)).isEqualTo(0.0);
        assertThat(OperatorStatisticsService.percentage(3, 0)).isEqualTo(0.0);
        assertThat(OperatorStatisticsService.percentage(2, 3)).isEqualTo(66.7);
        assertThat(OperatorStatisticsService.percentage(10, 10)).isEqualTo(100.0);
    }

    @ParameterizedTest
    @ValueSource(strings = {"customer", "provider"})
    void rejectsOtherRolesBeforeReadingStatistics(String role) {
        // No DataSource: any accidental read before the role guard also fails this test.
        var jdbc = new JdbcTemplate();
        var service = new OperatorStatisticsService(jdbc);
        var actor = new ActorService.Actor(UUID.randomUUID(), "Test", role, "vi");
        assertThatThrownBy(() -> service.statistics(actor)).isInstanceOf(ApiException.class);
    }
}
