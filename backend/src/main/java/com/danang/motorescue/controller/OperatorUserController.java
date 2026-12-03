package com.danang.motorescue.controller;

import com.danang.motorescue.service.*;
import com.danang.motorescue.service.OperatorUserModels.*;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/operator/users")
public class OperatorUserController {
    private final ActorService actors;
    private final OperatorUserService users;
    public OperatorUserController(ActorService actors, OperatorUserService users) { this.actors=actors; this.users=users; }
    @GetMapping
    public UserPage list(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="all") String filter,
            @RequestParam(defaultValue="") String search, @RequestParam(defaultValue="0") int offset,
            @RequestParam(defaultValue="all") String role) {
        return users.list(actors.requireRole(jwt,"admin"), filter, search, offset, role);
    }
    @GetMapping("/{id}")
    public User detail(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) { return users.detail(actors.requireRole(jwt,"admin"),id); }
    @PutMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void edit(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @Valid @RequestBody Edit input) {
        users.edit(actors.requireRole(jwt,"admin"),id,input);
    }
    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestParam String version) {
        users.delete(actors.requireRole(jwt,"admin"),id,version);
    }
}
