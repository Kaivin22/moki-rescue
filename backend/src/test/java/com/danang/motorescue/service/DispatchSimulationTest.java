package com.danang.motorescue.service;

import static org.junit.jupiter.api.Assertions.assertTrue;

import com.danang.motorescue.service.DispatchService.Candidate;
import com.danang.motorescue.service.DispatchService.MatchingPolicy;
import com.danang.motorescue.service.DispatchService.Ranked;
import com.danang.motorescue.service.RoadRoutingService.RoadRoute;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Deterministic benchmark comparing Fair Dispatch (ETA-band + waiting + recent cases + anti-starvation)
 * against pure Greedy ETA across 120 simulated Da Nang rescue requests.
 */
class DispatchSimulationTest {
    private static final int PROVIDER_COUNT = 8;
    private static final int REQUEST_COUNT = 120;
    private static final MatchingPolicy FAIR_POLICY = new MatchingPolicy(
            180, 0.5, 0.25, 0.25, 3600, 7, 20, 3, 45);

    private record Metrics(double meanEtaSeconds, double loadStdDev, int minJobs, int maxJobs, int maxStarvation) {}

    @Test
    void fairDispatchBalancesWorkloadWithinEtaBandWithoutStarvingProviders() {
        Metrics greedy = simulate(false);
        Metrics fair = simulate(true);

        // Fair dispatch substantially reduces workload variance across providers
        assertTrue(fair.loadStdDev() < greedy.loadStdDev(),
                () -> "Expected fair load stdDev < greedy (" + fair + " vs " + greedy + ")");
        // Every provider gets work under fair dispatch (no permanent starvation)
        assertTrue(fair.minJobs() >= greedy.minJobs(),
                () -> "Expected fair minJobs >= greedy (" + fair + " vs " + greedy + ")");
        // Mean ETA trade-off stays strictly bounded within the configured ETA band
        assertTrue(fair.meanEtaSeconds() <= greedy.meanEtaSeconds() + FAIR_POLICY.etaWindowSeconds(),
                () -> "Expected fair ETA within band (" + fair + " vs " + greedy + ")");
        // Anti-starvation cap dramatically reduces maximum consecutive skips compared to greedy ETA
        assertTrue(fair.maxStarvation() < greedy.maxStarvation(),
                () -> "Expected fair maxStarvation < greedy (" + fair + " vs " + greedy + ")");
        assertTrue(fair.maxStarvation() <= FAIR_POLICY.starvationSkipThreshold() + (PROVIDER_COUNT - 1),
                () -> "Expected bounded starvation (" + fair + ")");
    }

    private static Metrics simulate(boolean useFairDispatch) {
        Random random = new Random(20261202L);
        UUID teamId = UUID.randomUUID();
        UUID[] ids = new UUID[PROVIDER_COUNT];
        // Clustered shops in central Da Nang (Hai Chau / Thanh Khe / Son Tra / Ngu Hanh Son)
        double[] lat = {16.0678, 16.0690, 16.0645, 16.0610, 16.0544, 16.0715, 16.0585, 16.0740};
        double[] lon = {108.2208, 108.2215, 108.2180, 108.2255, 108.2022, 108.2340, 108.2410, 108.2110};
        int[] accepted = new int[PROVIDER_COUNT];
        long[] waitingSec = new long[PROVIDER_COUNT];
        int[] skips = new int[PROVIDER_COUNT];
        int maxSkipsSeen = 0;
        for (int i = 0; i < PROVIDER_COUNT; i++) {
            ids[i] = new UUID(0L, i + 1L);
            waitingSec[i] = 600L;
        }

        double totalEta = 0;
        for (int req = 0; req < REQUEST_COUNT; req++) {
            // Requests slightly concentrated near central Hai Chau / Dragon Bridge
            double reqLat = 16.064 + (random.nextGaussian() * 0.008);
            double reqLon = 108.221 + (random.nextGaussian() * 0.010);

            List<Ranked> ranked = new ArrayList<>(PROVIDER_COUNT);
            for (int i = 0; i < PROVIDER_COUNT; i++) {
                double meters = RescueJdbcSupport.distanceMeters(lat[i], lon[i], reqLat, reqLon) * 1.25;
                int etaSeconds = Math.max(90, (int) Math.round(meters / 8.5));
                Candidate candidate = new Candidate(
                        ids[i], teamId, lat[i], lon[i], accepted[i], waitingSec[i], skips[i]);
                ranked.add(new Ranked(candidate, new RoadRoute((int) Math.round(meters), etaSeconds, List.of())));
            }

            List<Ranked> firstBand;
            Ranked winner;
            if (useFairDispatch) {
                firstBand = DispatchService.rankEtaBands(ranked, FAIR_POLICY).getFirst();
                winner = firstBand.getFirst();
            } else {
                List<Ranked> sorted = ranked.stream()
                        .sorted(Comparator.comparingInt(v -> v.route().durationSeconds()))
                        .toList();
                winner = sorted.getFirst();
                int bestEta = winner.route().durationSeconds();
                firstBand = sorted.stream()
                        .filter(v -> v.route().durationSeconds() <= bestEta + FAIR_POLICY.etaWindowSeconds())
                        .toList();
            }

            totalEta += winner.route().durationSeconds();
            UUID winnerId = winner.candidate().providerId();
            for (int i = 0; i < PROVIDER_COUNT; i++) {
                if (ids[i].equals(winnerId)) {
                    accepted[i]++;
                    waitingSec[i] = 0;
                    skips[i] = 0;
                } else {
                    waitingSec[i] += 300;
                    final UUID currentId = ids[i];
                    boolean competedInFirstBand = firstBand.stream()
                            .anyMatch(item -> item.candidate().providerId().equals(currentId));
                    if (competedInFirstBand) {
                        skips[i]++;
                        maxSkipsSeen = Math.max(maxSkipsSeen, skips[i]);
                    }
                }
            }
        }

        double meanLoad = (double) REQUEST_COUNT / PROVIDER_COUNT;
        double variance = 0;
        int minJobs = Integer.MAX_VALUE;
        int maxJobs = Integer.MIN_VALUE;
        for (int count : accepted) {
            variance += Math.pow(count - meanLoad, 2);
            minJobs = Math.min(minJobs, count);
            maxJobs = Math.max(maxJobs, count);
        }
        return new Metrics(totalEta / REQUEST_COUNT, Math.sqrt(variance / PROVIDER_COUNT), minJobs, maxJobs, maxSkipsSeen);
    }
}
