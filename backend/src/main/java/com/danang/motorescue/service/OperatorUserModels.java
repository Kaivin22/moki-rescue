package com.danang.motorescue.service;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class OperatorUserModels {
    private OperatorUserModels() {}
    public record User(UUID userId, String displayName, String email, String contactPhone,
            String role, String locale, boolean accountActive, String status,
            UUID teamId, String teamName, String teamStatus, String vehicleLabel,
            Instant createdAt, Instant lastSignInAt, String version) {}
    public record UserPage(List<User> items, boolean hasMore, int offset) {}
    public record Edit(@NotBlank @Size(min=2,max=80) String displayName,
            @Email @Size(max=254) String email,
            @Pattern(regexp="^$|^\\+84[0-9]{9,10}$") String contactPhone,
            @NotNull @Pattern(regexp="vi|en") String locale,
            @NotNull Boolean accountActive, @Size(max=80) String vehicleLabel,
            @NotBlank @Pattern(regexp="[a-f0-9]{32}") String version) {}
}
