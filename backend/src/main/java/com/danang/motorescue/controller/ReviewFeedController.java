package com.danang.motorescue.controller;

import com.danang.motorescue.service.ActorService;
import com.danang.motorescue.service.ReviewFeedService;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reviews")
public class ReviewFeedController {
    private final ActorService actors;
    private final ReviewFeedService reviews;

    public ReviewFeedController(ActorService actors, ReviewFeedService reviews) {
        this.actors = actors;
        this.reviews = reviews;
    }

    @GetMapping
    ReviewFeedService.Page list(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "0") int offset) {
        return reviews.list(actors.require(jwt), offset);
    }

    @GetMapping("/providers")
    List<ReviewFeedService.ProviderReviewSummary> providers(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false, defaultValue = "") String q) {
        return reviews.providers(actors.require(jwt), q);
    }

    @GetMapping("/providers/{providerId}")
    List<ReviewFeedService.ProviderReviewItem> providerReviews(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID providerId,
            @RequestParam(required = false) Integer rating,
            @RequestParam(required = false) String status) {
        return reviews.providerReviews(actors.require(jwt), providerId, rating, status);
    }
}
