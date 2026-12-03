package com.danang.motorescue.model;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ApiModels {
    private ApiModels() {}

    public record ProfileResponse(UUID id, String displayName, String role, String locale) {}

    // Customer map data only. Never reuse the operator's team/provider response here.
    public record PartnerShopResponse(UUID id, String name, String address, double latitude, double longitude) {}

    public record ServiceTypeResponse(
            String code,
            String label,
            String description,
            String iconName,
            boolean requiresQuote,
            boolean requiresDestination) {}

    public record AdminServiceTypeResponse(
            String code,
            String labelVi,
            String descriptionVi,
            String labelEn,
            String descriptionEn,
            String iconName,
            boolean requiresQuote,
            boolean requiresDestination,
            short sortOrder,
            boolean active) {}

    public record UpdateServiceTypeRequest(
            @NotBlank @Size(min = 2, max = 80) String labelVi,
            @NotBlank @Size(min = 2, max = 300) String descriptionVi,
            @NotBlank @Size(min = 2, max = 80) String labelEn,
            @NotBlank @Size(min = 2, max = 300) String descriptionEn,
            @NotBlank @Pattern(regexp = "^[a-z0-9-]{2,40}$") String iconName,
            boolean requiresQuote,
            boolean requiresDestination,
            @Min(0) @Max(1000) short sortOrder,
            boolean active) {}

    public record CreateRequest(
            @NotBlank @Pattern(regexp = "^[a-z][a-z0-9_]{2,39}$") String serviceCode,
            @NotBlank @Pattern(regexp = "gasoline|electric|unknown") String vehiclePowerType,
            @Size(max = 160) String vehicleDescription,
            @NotBlank @Size(max = 160) String pickupAreaLabel,
            @Size(max = 500) String pickupNote,
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @NotBlank @Pattern(regexp = "gps|manual|geocoded") String pickupSource,
            @DecimalMin("0") @DecimalMax("1000") Double pickupAccuracyM,
            @Size(min = 2, max = 160) String destinationAreaLabel,
            @Size(max = 500) String destinationNote,
            @DecimalMin("-90") @DecimalMax("90") Double destinationLatitude,
            @DecimalMin("-180") @DecimalMax("180") Double destinationLongitude,
            @NotNull Boolean hasInjury,
            @NotNull Boolean hasImmediateHazard,
            boolean safetyAcknowledged) {}

    public record RequestCard(
            UUID id,
            String status,
            String serviceCode,
            String serviceLabel,
            String serviceIcon,
            String pickupAreaLabel,
            Integer etaMinutes,
            boolean attentionRequired,
            int version,
            Instant requestedAt,
            Instant updatedAt) {}

    public record QuoteSummary(
            UUID id,
            short version,
            String description,
            long amountVnd,
            String workType,
            String status,
            Instant createdAt) {}

    public record ReviewSummary(short rating, String comment, Instant updatedAt) {}

    public record RatingSummary(Double average, int count) {}

    public record QualityAlertSummary(
            UUID id,
            String severity,
            String status,
            double averageRating,
            int ratingCount,
            Integer warningNumber,
            Instant createdAt) {}

    public record LocationPoint(double latitude, double longitude, Double accuracyM, Instant recordedAt) {}

    public record RouteCoordinate(double latitude, double longitude) {}

    public record RoadRouteResponse(
            String phase, int distanceMeters, int durationSeconds, List<RouteCoordinate> coordinates) {}

    public record StatusEvent(String fromStatus, String toStatus, Instant createdAt) {}

    public record FeedbackSummary(
            String action, String reasonCode, String note, Instant createdAt) {}

    public record IncidentReportSummary(
            UUID id, String category, String description, String status, Instant createdAt,
            String resolutionNote, Instant resolvedAt) {}

    public record RequestDetails(
            UUID id,
            String status,
            String serviceCode,
            String serviceLabel,
            String serviceIcon,
            boolean serviceRequiresQuote,
            boolean serviceRequiresDestination,
            String vehiclePowerType,
            String vehicleDescription,
            String activeWorkType,
            String pickupAreaLabel,
            String pickupNote,
            double pickupLatitude,
            double pickupLongitude,
            String destinationAreaLabel,
            String destinationNote,
            Double destinationLatitude,
            Double destinationLongitude,
            UUID assignedProviderId,
            String providerName,
            String providerContactPhone,
            String providerTeamName,
            String rescueVehicleLabel,
            Integer roadDistanceM,
            Integer etaMinutes,
            String routingStatus,
            String locationPrecision,
            String cancellationCode,
            String cancellationStage,
            String cancellationReason,
            boolean lateCancellation,
            Boolean providerNearPickupOnCancel,
            int version,
            Instant requestedAt,
            Instant updatedAt,
            RatingSummary providerRating,
            RatingSummary teamRating,
            QuoteSummary currentQuote,
            ReviewSummary review,
            LocationPoint providerLocation,
            String providerLocationStatus,
            List<String> attentionCodes,
            List<FeedbackSummary> feedback,
            List<IncidentReportSummary> incidentReports,
            List<StatusEvent> events,
            CaseResolutionSummary operatorResolution,
            Long basePriceVnd,
            String customerContactPhone,
            String providerWithdrawalReason) {}

    public record CaseResolutionSummary(String decision, String note, int requestVersion, Instant createdAt) {}

    public record CaseResolutionRequest(
            @NotBlank @Pattern(regexp = "verified_completed|unverified") String decision,
            @NotBlank @Size(min = 10, max = 500) String note,
            @NotNull @Min(1) Integer expectedVersion) {}

    public record DestinationRequest(
            @NotBlank @Size(max = 160) String areaLabel,
            @Size(max = 500) String note,
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @Min(1) int expectedRequestVersion) {}

    public record AvailabilityRequest(
            boolean available,
            @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @DecimalMin("0") @DecimalMax("1000") Double accuracyM,
            @Pattern(regexp = "shop|current") String departureMode, Instant recordedAt) {
        public AvailabilityRequest(boolean available, Double latitude, Double longitude, Double accuracyM) {
            this(available, latitude, longitude, accuracyM, null, null);
        }
    }

    public record ProviderWithdrawalResponse(UUID requestId, String status) {}

    public record ProviderWithdrawalRequest(@NotBlank @Size(min = 5, max = 300) String reason) {}

    public record ProviderLocationRequest(
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @NotNull @DecimalMin("0") @DecimalMax("1000") Double accuracyM) {}

    public record OfferResponse(
            UUID id,
            UUID requestId,
            String serviceCode,
            String serviceLabel,
            String pickupAreaLabel,
            String vehiclePowerType,
            int roadDistanceM,
            int etaSeconds,
            int requestVersion,
            Instant expiresAt,
            String issueDescription) {}

    public record StateActionRequest(
            @NotBlank @Pattern(regexp = "^[a-z_]{3,40}$") String action,
            @Pattern(regexp = "repair|transport") String workType,
            @Pattern(regexp = "^[a-z_]{3,40}$") String reasonCode,
            @Size(max = 300) String note,
            @Min(1) Integer expectedVersion,
            @Min(0) @Max(100_000_000) Long basePriceVnd) {
        public StateActionRequest(String action, String workType, String reasonCode, String note, Integer expectedVersion) {
            this(action, workType, reasonCode, note, expectedVersion, null);
        }
    }

    public record QuoteRequest(
            @NotBlank @Size(max = 500) String description,
            @Min(0) @Max(100_000_000) long amountVnd,
            @NotBlank @Pattern(regexp = "repair|transport") String workType,
            @Min(1) int expectedRequestVersion) {}

    public record QuoteDecisionRequest(
            @NotBlank @Pattern(regexp = "approve|reject") String decision,
            @Min(1) int expectedRequestVersion) {}

    public record CancelRequest(
            @NotBlank @Pattern(regexp = "^[a-z_]{3,40}$") String reasonCode,
            @Size(max = 300) String note,
            @Min(1) int expectedVersion) {}

    public record SupportRequest(
            @NotBlank @Pattern(regexp = "assisted_cancellation|no_provider|provider_contact|safety_concern|other")
            String reasonCode,
            @Size(max = 300) String note) {}

    public record IncidentReportRequest(
            @NotBlank @Pattern(regexp = "provider_conduct|service_quality|safety|property_damage|other")
            String category,
            @NotBlank @Size(min = 10, max = 1000) String description) {}

    public record ReviewRequest(@Min(1) @Max(5) short rating, @Size(max = 1000) String comment) {}

    public record ProviderStatusResponse(
            boolean available,
            String teamName,
            String status,
            RatingSummary teamRating,
            int qualityWarningCount,
            boolean suspensionReviewRecommended,
            String qualityNotice,
            String teamStatus, Double shopLatitude, Double shopLongitude, boolean shopInServiceArea, String shopAddress,
            boolean hoursConfigured, boolean receivingPaused, Instant receivingUntil, Instant availabilityUntil,
            Instant departureExpiresAt) {}

    public record ProviderStatisticsResponse(long completedCases, long activeCases, long cancelledCases, RatingSummary rating) {}

    public record TeamResponse(
            UUID id,
            String name,
            String status,
            int activeProviders,
            List<String> capabilityCodes,
            RatingSummary rating,
            int qualityWarningCount,
            boolean suspensionReviewRecommended,
            QualityAlertSummary activeQualityAlert,
            Double baseLatitude, Double baseLongitude, boolean shopInServiceArea, String baseAddress, int readyProviders) {}

    public record QualityAlertActionRequest(@NotBlank @Size(min = 5, max = 500) String note) {}

    public record QualityReviewResponse(
            UUID id,
            UUID requestId,
            String providerName,
            short rating,
            String comment,
            boolean hidden,
            Instant createdAt,
            Instant updatedAt) {}

    public record AttentionFlagResponse(
            UUID id,
            UUID requestId,
            String serviceLabel,
            String requestStatus,
            String code,
            String contextNote,
            String status,
            Instant detectedAt,
            String resolutionNote,
            Instant resolvedAt) {}

    public record AttentionResolutionRequest(
            @NotBlank @Size(min = 5, max = 500) String note) {}

    public record IncidentResolutionRequest(
            @NotBlank @Pattern(regexp = "resolved|dismissed") String decision,
            @NotBlank @Size(min = 5, max = 500) String note) {}

    public record AuditLogResponse(
            long id, String actorDisplayName, String action, String entityType,
            String entityId, Instant createdAt) {}

    public record ReviewVisibilityRequest(
            @NotNull Boolean hidden,
            @NotBlank @Size(min = 5, max = 500) String note) {}

    public record AccountLookupRequest(
            @NotBlank @Pattern(regexp = "^\\+[1-9][0-9]{7,14}$") String phone) {}

    public record AccountLookupResponse(UUID id, String displayName, String role) {}

    public record CreateTeamRequest(
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Pattern(regexp = "^[A-Za-z0-9][A-Za-z0-9._/-]{3,79}$") String partnerReference,
            @NotBlank @Pattern(regexp = "^\\+[1-9][0-9]{7,14}$") String hotline,
            @DecimalMin("-90") @DecimalMax("90") Double baseLatitude,
            @DecimalMin("-180") @DecimalMax("180") Double baseLongitude,
            @NotNull @DecimalMin("1") @DecimalMax("100") Double serviceRadiusKm) {}

    public record TeamVerificationCheckResponse(
            String code,
            String labelVi,
            String descriptionVi,
            String labelEn,
            String descriptionEn,
            boolean required,
            boolean completed,
            String note,
            String checkedByName,
            Instant checkedAt) {}

    public record TeamVerificationResponse(
            UUID teamId,
            String teamName,
            String status,
            String partnerReference,
            String verifiedByName,
            Instant verifiedAt,
            int activeProviderCount,
            boolean hasRepresentative,
            int capabilityCount,
            int completedRequiredCount,
            int requiredCount,
            boolean readyToVerify,
            boolean shopInServiceArea,
            List<TeamVerificationCheckResponse> checks) {}

    public record TeamVerificationCheckRequest(
            @NotBlank @Pattern(regexp = "^[a-z][a-z0-9_]{2,39}$") String code,
            boolean completed,
            @Size(min = 5, max = 300) String note) {}

    public record UpdateTeamVerificationRequest(
            @NotBlank @Pattern(regexp = "^[A-Za-z0-9][A-Za-z0-9._/-]{3,79}$") String partnerReference,
            @NotNull @Size(min = 1, max = 20) List<@Valid TeamVerificationCheckRequest> checks) {}

    public record TeamStatusRequest(@NotBlank @Pattern(regexp = "pending|verified|suspended") String status) {}

    public record TeamRepresentativeResponse(
            UUID teamId, UUID userId, String displayName, String role, Instant createdAt) {}

    public record TransferRepresentativeRequest(@NotNull UUID userId) {}

    public record TeamLocationRequest(
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @NotBlank @Size(min = 5, max = 300) String address) {}

    public record TeamCapabilitiesRequest(
            @NotNull @Size(min = 1, max = 50)
            List<@Pattern(regexp = "^[a-z][a-z0-9_]{2,39}$") String> capabilityCodes) {}

    public record AddProviderRequest(
            @NotNull UUID userId,
            @NotBlank @Size(max = 80) String displayName,
            @NotBlank @Pattern(regexp = "^\\+[1-9][0-9]{7,14}$") String contactPhone,
            @Size(max = 80) String rescueVehicleLabel) {}

    public record ProviderMemberResponse(
            UUID userId, String displayName, String contactPhone, String status,
            boolean available, String rescueVehicleLabel, Instant locationUpdatedAt) {}

    public record ProviderMemberStatusRequest(
            @NotBlank @Pattern(regexp = "active|rejected|suspended|left") String status) {}

    public record ProviderDirectoryResponse(
            UUID userId, String displayName, UUID teamId, String teamName, String teamStatus,
            String status, boolean accountActive, boolean available) {}

    public record ProviderDecisionRequest(@NotBlank @Pattern(regexp = "active|rejected") String decision) {}

    public record AdminRoleRequest(
            @NotNull UUID userId,
            @NotBlank @Pattern(regexp = "admin|customer") String role) {}

    public record PushDeviceRequest(
            @NotBlank @Pattern(regexp = "^(ExponentPushToken|ExpoPushToken)\\[[A-Za-z0-9_-]+]$") String token,
            @NotNull UUID installationId,
            @NotBlank @Pattern(regexp = "ios|android") String platform) {}

    public record PushDeviceDeleteRequest(
            @NotBlank @Pattern(regexp = "^(ExponentPushToken|ExpoPushToken)\\[[A-Za-z0-9_-]+]$") String token,
            @NotNull UUID installationId) {}

    public record LiveProviderSlot(
            UUID providerId,
            String providerName,
            UUID teamId,
            String teamName,
            boolean online,
            String departureMode,
            UUID activeRequestId,
            String activeRequestStatus,
            UUID pendingOfferId,
            UUID pendingOfferRequestId,
            String pendingOfferServiceLabel,
            String pendingOfferPickupLabel,
            Integer pendingOfferDistanceM,
            Integer pendingOfferEtaSeconds,
            Instant pendingOfferExpiresAt) {}

    public record LiveOfferWave(
            UUID offerId,
            UUID requestId,
            String serviceLabel,
            String pickupAreaLabel,
            String requestStatus,
            UUID providerId,
            String providerName,
            String teamName,
            String offerStatus,
            int roadDistanceM,
            int etaSeconds,
            Instant offeredAt,
            Instant expiresAt,
            Instant respondedAt) {}

    public record LiveDispatchSnapshot(
            Instant serverTime,
            List<LiveProviderSlot> providers,
            List<LiveOfferWave> recentOffers) {}
}
