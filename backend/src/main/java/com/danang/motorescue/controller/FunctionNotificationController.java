package com.danang.motorescue.controller;

import com.danang.motorescue.service.ActorService;
import com.danang.motorescue.service.FunctionNotificationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController @RequestMapping("/api/notifications/sections")
public class FunctionNotificationController {
    public record Seen(@NotNull Instant seenThrough) {}
    private final ActorService actors;private final FunctionNotificationService service;
    public FunctionNotificationController(ActorService actors,FunctionNotificationService service){this.actors=actors;this.service=service;}
    @GetMapping public FunctionNotificationService.Counts counts(@AuthenticationPrincipal Jwt jwt){return service.counts(actors.require(jwt));}
    @PostMapping("/{section}/read") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void read(@AuthenticationPrincipal Jwt jwt,@PathVariable String section,@Valid @RequestBody Seen input){service.acknowledge(actors.require(jwt),section,input.seenThrough());}
}
