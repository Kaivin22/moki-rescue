package com.danang.motorescue.controller;

import com.danang.motorescue.service.ActorService;
import com.danang.motorescue.service.SupportContactService;
import com.danang.motorescue.service.SupportContactService.*;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
public class SupportContactController {
    private final ActorService actors;
    private final SupportContactService service;
    public SupportContactController(ActorService actors, SupportContactService service){this.actors=actors;this.service=service;}
    @GetMapping("/api/catalog/support-contact") public Contact current(){return service.current();}
    @PutMapping("/api/operator/support-contact") public Contact save(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody Edit input){return service.save(actors.requireRole(jwt, "admin"),input);}
}
