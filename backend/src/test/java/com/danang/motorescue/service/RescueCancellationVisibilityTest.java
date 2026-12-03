package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.danang.motorescue.service.ActorService.Actor;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.RowMapper;

class RescueCancellationVisibilityTest {
    @ParameterizedTest
    @ValueSource(strings = {"customer", "provider", "admin"})
    void participantsCanReadCancellationExplanationButInternalEvidenceStaysRestricted(String role) {
        UUID requestId = UUID.randomUUID();
        Actor actor = new Actor(UUID.randomUUID(), "Participant", role, "vi");
        RescueRequestData row = new RescueRequestData(
                requestId, actor.id(), "cancelled", "flat_tire", "Flat tire", "construct", false, false,
                "gasoline", null, null, "Pickup", null, 16.0544, 108.2022,
                null, null, null, null, null, null, null, null, null, null, null, "ready", "exact",
                "other", "operational", "Shop closed unexpectedly; please request another team.",
                false, true, null, 2, Instant.now(), Instant.now());
        ReadJdbc jdbc = new ReadJdbc();
        RescueRequestAccess access = new RescueRequestAccess(jdbc) {
            @Override public RescueRequestData findForDetails(Actor viewer, UUID id) { return row; }
        };
        var service = new RescueQueryService(jdbc, null, null, null, access);

        var result = service.details(actor, requestId);

        assertThat(result.cancellationReason()).isEqualTo(row.cancellationReason());
        assertThat(result.providerNearPickupOnCancel()).isEqualTo("admin".equals(role) ? true : null);
        assertThat(result.operatorResolution().note()).isEqualTo("admin".equals(role) ? "Internal review note" : null);
    }

    static class ReadJdbc extends JdbcTemplate {
        @Override public <T> T query(String sql, ResultSetExtractor<T> extractor, Object... args) {
            ResultSet rows = (ResultSet) Proxy.newProxyInstance(ResultSet.class.getClassLoader(),
                    new Class<?>[]{ResultSet.class}, (proxy, method, values) -> switch (method.getName()) {
                        case "next" -> sql.contains("request.operator_resolution");
                        case "getString" -> "note".equals(values[0]) ? "Internal review note" : "cancel";
                        case "getTimestamp" -> Timestamp.from(Instant.now());
                        case "getInt" -> 0;
                        default -> null;
                    });
            try {
                return extractor.extractData(rows);
            } catch (SQLException error) {
                throw new IllegalStateException(error);
            }
        }
        @Override public <T> List<T> query(String sql, RowMapper<T> mapper, Object... args) {
            return List.of();
        }
        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            return null;
        }
    }
}
