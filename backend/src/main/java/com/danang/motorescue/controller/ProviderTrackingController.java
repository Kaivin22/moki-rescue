package com.danang.motorescue.controller;

import com.danang.motorescue.service.ActorService;
import com.danang.motorescue.service.ProviderTrackingService;
import com.danang.motorescue.service.ProviderTrackingService.Point;
import com.danang.motorescue.service.ProviderTrackingService.Tracking;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
public class ProviderTrackingController {
    private final ActorService actors;
    private final ProviderTrackingService tracking;

    public ProviderTrackingController(ActorService actors, ProviderTrackingService tracking) {
        this.actors = actors;
        this.tracking = tracking;
    }

    @GetMapping("/api/requests/{id}/live-location")
    Tracking read(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return tracking.read(actors.require(jwt), id);
    }

    @PostMapping("/api/provider/requests/{id}/live-location")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    void save(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @Valid @RequestBody Point point) {
        tracking.save(actors.requireRole(jwt, "provider"), id, point);
    }

    @DeleteMapping("/api/provider/requests/{id}/live-location")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    void stop(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        tracking.stop(actors.requireRole(jwt, "provider"), id);
    }
}
