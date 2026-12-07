package com.danang.motorescue.service;

import static org.junit.jupiter.api.Assertions.assertTrue;

import com.danang.motorescue.service.DispatchService.Candidate;
import com.danang.motorescue.service.DispatchService.MatchingPolicy;
import com.danang.motorescue.service.DispatchService.Ranked;
import com.danang.motorescue.service.RoadRoutingService.RoadRoute;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Deterministic benchmark comparing Fair Dispatch (ETA-band + waiting + recent cases + anti-starvation)
 * against baseline strategies across simulated Da Nang rescue requests.
 */
class DispatchSimulationTest {
    private static final int PROVIDER_COUNT = 8;
    private static final int REQUEST_COUNT = 120;
    private static final int BENCHMARK_REQUEST_COUNT = 500;
    private static final double HAN_RIVER_LON = 108.2255;
    private static final double BRIDGE_OFFSET_METERS = 650.0;
    private static final MatchingPolicy FAIR_POLICY = new MatchingPolicy(
            180, 0.5, 0.25, 0.25, 3600, 7, 20, 3, 45);
    private static final MatchingPolicy BENCHMARK_FAIR_POLICY = new MatchingPolicy(
            300, 11.0 / 17.0, 3.0 / 17.0, 3.0 / 17.0, 7200, 7, 10, 3, 45);
    private static final MatchingPolicy BENCHMARK_MULTI_NO_STARVE_POLICY = new MatchingPolicy(
            300, 11.0 / 17.0, 3.0 / 17.0, 3.0 / 17.0, 7200, 7, 10, Integer.MAX_VALUE, 45);

    private enum Strategy {
        STRAIGHT_LINE,
        GREEDY_ETA,
        MULTI_NO_STARVATION,
        FAIR_PROPOSED
    }

    private record Metrics(double meanEtaSeconds, double loadStdDev, int minJobs, int maxJobs, int maxStarvation) {}

    private record BenchmarkMetrics(
            String label,
            double meanEtaSeconds,
            int p95EtaSeconds,
            double loadStdDev,
            double jainIndex,
            int minJobs,
            int maxJobs,
            int maxStarvation,
            int[] perProviderJobs) {}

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

    @Test
    void benchmarkFourStrategiesAcross500Requests() {
        BenchmarkMetrics straightLine = simulateBenchmark("Straight-line (Haversine)", Strategy.STRAIGHT_LINE);
        BenchmarkMetrics greedyEta = simulateBenchmark("Greedy ETA", Strategy.GREEDY_ETA);
        BenchmarkMetrics multiNoStarve = simulateBenchmark("Multi-criteria (no anti-starvation)", Strategy.MULTI_NO_STARVATION);
        BenchmarkMetrics proposedFair = simulateBenchmark("Proposed (multi-criteria + anti-starvation)", Strategy.FAIR_PROPOSED);

        List<BenchmarkMetrics> all = List.of(straightLine, greedyEta, multiNoStarve, proposedFair);
        System.out.println("=== DISPATCH BENCHMARK (N=" + BENCHMARK_REQUEST_COUNT + ", k=" + PROVIDER_COUNT + ", seed=20261202) ===");
        for (BenchmarkMetrics m : all) {
            System.out.printf(
                    Locale.US,
                    "%-44s | meanETA=%6.1fs | p95=%3ds | stdDev=%5.2f | jain=%.4f | min=%2d | max=%3d | maxSkip=%2d | jobs=%s%n",
                    m.label(),
                    m.meanEtaSeconds(),
                    m.p95EtaSeconds(),
                    m.loadStdDev(),
                    m.jainIndex(),
                    m.minJobs(),
                    m.maxJobs(),
                    m.maxStarvation(),
                    Arrays.toString(m.perProviderJobs()));
        }

        // Core quantitative invariants verified on N = 500 requests
        assertTrue(multiNoStarve.loadStdDev() < greedyEta.loadStdDev(),
                () -> "Expected multi-criteria stdDev < greedy (" + multiNoStarve + " vs " + greedyEta + ")");
        assertTrue(proposedFair.loadStdDev() < greedyEta.loadStdDev(),
                () -> "Expected proposed stdDev < greedy (" + proposedFair + " vs " + greedyEta + ")");
        assertTrue(proposedFair.jainIndex() > greedyEta.jainIndex(),
                () -> "Expected proposed Jain > greedy (" + proposedFair + " vs " + greedyEta + ")");
        assertTrue(proposedFair.maxStarvation() < greedyEta.maxStarvation(),
                () -> "Expected proposed maxStarvation < greedy (" + proposedFair + " vs " + greedyEta + ")");
        assertTrue(proposedFair.maxStarvation() < multiNoStarve.maxStarvation(),
                () -> "Expected anti-starvation to reduce maxSkips vs multi-criteria without it (" + proposedFair + " vs " + multiNoStarve + ")");
        assertTrue(proposedFair.maxStarvation() <= BENCHMARK_FAIR_POLICY.starvationSkipThreshold() + (PROVIDER_COUNT - 1),
                () -> "Expected maxStarvation <= threshold + (k - 1) (" + proposedFair + ")");
        assertTrue(proposedFair.meanEtaSeconds() <= greedyEta.meanEtaSeconds() + BENCHMARK_FAIR_POLICY.etaWindowSeconds(),
                () -> "Expected proposed mean ETA within configured ETA band (" + proposedFair + " vs " + greedyEta + ")");
    }

    private static BenchmarkMetrics simulateBenchmark(String label, Strategy strategy) {
        Random random = new Random(20261202L);
        UUID teamId = UUID.randomUUID();
        UUID[] ids = new UUID[PROVIDER_COUNT];
        // 8 providers across central Da Nang (Hai Chau, Thanh Khe, Son Tra, Ngu Hanh Son)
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

        int[] winnerEtas = new int[BENCHMARK_REQUEST_COUNT];
        double totalEta = 0;
        for (int req = 0; req < BENCHMARK_REQUEST_COUNT; req++) {
            double reqLat = 16.064 + (random.nextGaussian() * 0.008);
            double reqLon = 108.221 + (random.nextGaussian() * 0.010);

            List<Ranked> ranked = new ArrayList<>(PROVIDER_COUNT);
            double[] straightMeters = new double[PROVIDER_COUNT];
            for (int i = 0; i < PROVIDER_COUNT; i++) {
                double straight = RescueJdbcSupport.distanceMeters(lat[i], lon[i], reqLat, reqLon);
                straightMeters[i] = straight;
                double detour = 1.15 + (random.nextDouble() * 0.23); // 1.15 to 1.38
                boolean crossesHanRiver = (lon[i] < HAN_RIVER_LON) != (reqLon < HAN_RIVER_LON);
                double roadMeters = (straight * detour) + (crossesHanRiver ? BRIDGE_OFFSET_METERS : 0.0);
                int etaSeconds = Math.max(60, (int) Math.round(roadMeters / 8.5));
                Candidate candidate = new Candidate(
                        ids[i], teamId, lat[i], lon[i], accepted[i], waitingSec[i], skips[i]);
                ranked.add(new Ranked(candidate, new RoadRoute((int) Math.round(roadMeters), etaSeconds, List.of())));
            }

            List<Ranked> firstBand;
            Ranked winner;
            switch (strategy) {
                case STRAIGHT_LINE -> {
                    int bestIdx = 0;
                    for (int i = 1; i < PROVIDER_COUNT; i++) {
                        if (straightMeters[i] < straightMeters[bestIdx]) {
                            bestIdx = i;
                        }
                    }
                    winner = ranked.get(bestIdx);
                    int bestEta = ranked.stream()
                            .mapToInt(v -> v.route().durationSeconds())
                            .min()
                            .orElse(winner.route().durationSeconds());
                    firstBand = ranked.stream()
                            .filter(v -> v.route().durationSeconds() <= bestEta + BENCHMARK_FAIR_POLICY.etaWindowSeconds())
                            .toList();
                }
                case GREEDY_ETA -> {
                    List<Ranked> sorted = ranked.stream()
                            .sorted(Comparator.comparingInt(v -> v.route().durationSeconds()))
                            .toList();
                    winner = sorted.getFirst();
                    int bestEta = winner.route().durationSeconds();
                    firstBand = sorted.stream()
                            .filter(v -> v.route().durationSeconds() <= bestEta + BENCHMARK_FAIR_POLICY.etaWindowSeconds())
                            .toList();
                }
                case MULTI_NO_STARVATION -> {
                    firstBand = DispatchService.rankEtaBands(ranked, BENCHMARK_MULTI_NO_STARVE_POLICY).getFirst();
                    winner = firstBand.getFirst();
                }
                case FAIR_PROPOSED -> {
                    firstBand = DispatchService.rankEtaBands(ranked, BENCHMARK_FAIR_POLICY).getFirst();
                    winner = firstBand.getFirst();
                }
                default -> throw new IllegalStateException("Unexpected strategy: " + strategy);
            }

            winnerEtas[req] = winner.route().durationSeconds();
            totalEta += winnerEtas[req];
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

        Arrays.sort(winnerEtas);
        int p95Index = (int) Math.ceil(0.95 * BENCHMARK_REQUEST_COUNT) - 1;
        int p95Eta = winnerEtas[Math.max(0, Math.min(p95Index, BENCHMARK_REQUEST_COUNT - 1))];

        double meanLoad = (double) BENCHMARK_REQUEST_COUNT / PROVIDER_COUNT;
        double variance = 0;
        double sumJobs = 0;
        double sumJobsSq = 0;
        int minJobs = Integer.MAX_VALUE;
        int maxJobs = Integer.MIN_VALUE;
        for (int count : accepted) {
            variance += Math.pow(count - meanLoad, 2);
            sumJobs += count;
            sumJobsSq += (double) count * count;
            minJobs = Math.min(minJobs, count);
            maxJobs = Math.max(maxJobs, count);
        }
        double jain = (sumJobs * sumJobs) / (PROVIDER_COUNT * sumJobsSq);
        return new BenchmarkMetrics(
                label,
                totalEta / BENCHMARK_REQUEST_COUNT,
                p95Eta,
                Math.sqrt(variance / PROVIDER_COUNT),
                jain,
                minJobs,
                maxJobs,
                maxSkipsSeen,
                accepted);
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
