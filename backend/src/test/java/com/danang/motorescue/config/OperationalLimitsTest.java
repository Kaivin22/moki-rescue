package com.danang.motorescue.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class OperationalLimitsTest {
    @Test
    void clampsLimitsToOperationalBounds() {
        ApiRateLimitProperties properties = new ApiRateLimitProperties(1, 1_000, 0);

        assertThat(properties.mutationsPerMinute()).isEqualTo(10);
        assertThat(properties.locationUpdatesPerMinute()).isEqualTo(120);
        assertThat(properties.assistantAttemptsPerMinute()).isEqualTo(3);
    }

    @Test
    void clampsProviderGpsLimits() {
        MatchingProperties properties = new MatchingProperties(5, 5_000);

        assertThat(properties.providerLocationMaxAgeSeconds()).isEqualTo(30);
        assertThat(properties.providerLocationMaxAccuracyMeters()).isEqualTo(1_000);
    }

    @Test
    void preservesValidProviderGpsSettings() {
        MatchingProperties properties = new MatchingProperties(180, 150);

        assertThat(properties.providerLocationMaxAgeSeconds()).isEqualTo(180);
        assertThat(properties.providerLocationMaxAccuracyMeters()).isEqualTo(150);
    }

    @Test
    void clampsRescuePolicyLimits() {
        RescuePolicyProperties properties = new RescuePolicyProperties(
                Duration.ofSeconds(1), 0, 5, 0,
                Duration.ofHours(1), 0, Duration.ofMinutes(1), Duration.ofSeconds(1), 1, 1,
                Duration.ofHours(1));

        assertThat(properties.createWindow()).isEqualTo(Duration.ofMinutes(1));
        assertThat(properties.maxCreatesPerWindow()).isEqualTo(1);
        assertThat(properties.requestListLimit()).isEqualTo(20);
        assertThat(properties.checkpointDedupeSeconds()).isEqualTo(1);
        assertThat(properties.lateCancellationWindow()).isEqualTo(Duration.ofDays(1));
        assertThat(properties.maxLateCancellations()).isEqualTo(2);
        assertThat(properties.lateCancellationCooldown()).isEqualTo(Duration.ofHours(1));
        assertThat(properties.cancellationEvidenceMaxAge()).isEqualTo(Duration.ofMinutes(1));
        assertThat(properties.arrivalProximityMeters()).isEqualTo(50);
        assertThat(properties.customerGpsMaxAccuracyMeters()).isEqualTo(20);
        assertThat(properties.reviewWindow()).isEqualTo(Duration.ofDays(1));
    }
}
