package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.*;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.service.ProviderTrackingService.Point;
import com.danang.motorescue.web.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.transaction.support.*;

class ProviderTrackingServiceTest {
    private final Actor provider = new Actor(UUID.randomUUID(), "Provider", "provider", "vi");
    private final UUID requestId = UUID.randomUUID();
    private boolean rowPresent = true;
    private String state = "en_route";
    private Timestamp recordedAt = Timestamp.from(Instant.now());
    private boolean fresh = true;
    private final ResultSet result = (ResultSet) java.lang.reflect.Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class<?>[]{ResultSet.class}, (proxy, method, args) -> switch (method.getName()) {
                case "next" -> rowPresent;
                case "getString" -> state;
                case "getTimestamp" -> recordedAt;
                case "getBoolean" -> fresh;
                case "getDouble" -> 16.05;
                default -> throw new UnsupportedOperationException(method.getName());
            });
    private int writes;
    private final JdbcTemplate jdbc = new JdbcTemplate() {
        @Override public <T> T query(String sql, ResultSetExtractor<T> extractor, Object... args) {
            try { return extractor.extractData(result); }
            catch (SQLException e) { throw new IllegalStateException(e); }
        }
        @Override public int update(String sql, Object... args) { writes++; return 1; }
    };
    private final TransactionTemplate tx = new TransactionTemplate() {
        @Override public <T> T execute(TransactionCallback<T> action) {
            return action.doInTransaction(new SimpleTransactionStatus());
        }
    };
    private final ProviderTrackingService service = new ProviderTrackingService(jdbc, tx, new RescueRequestAccess(jdbc));

    @Test void invalidOldAndFutureFixesNeverReachStorage() {
        for (Point point : new Point[]{
                new Point(Double.NaN, 108.2, 10.0, Instant.now()),
                new Point(16.05, 108.2, 151.0, Instant.now()),
                new Point(16.05, 108.2, 10.0, Instant.now().minusSeconds(31)),
                new Point(16.05, 108.2, 10.0, Instant.now().plusSeconds(10))}) {
            assertThatThrownBy(() -> service.save(provider, requestId, point))
                    .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("LIVE_LOCATION_INVALID"));
        }
        assertThat(writes).isZero();
    }

    @Test void otherRolesAndInactiveOrReassignedCasesCannotUpload() throws Exception {
        Point point = new Point(16.05, 108.2, 10.0, Instant.now());
        assertThatThrownBy(() -> service.save(new Actor(UUID.randomUUID(), "Other", "customer", "vi"), requestId, point))
                .isInstanceOf(ApiException.class);
        rowPresent = false;
        assertThatThrownBy(() -> service.save(provider, requestId, point))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("LIVE_LOCATION_NOT_ACTIVE"));
        assertThat(writes).isZero();
    }

    @Test void authorizedFixCanBeSavedAndExplicitlyStopped() throws Exception {
        service.save(provider, requestId, new Point(16.05, 108.2, 10.0, Instant.now()));
        service.stop(provider, requestId);
        assertThat(writes).isEqualTo(2);
    }

    @Test void customerNeverSeesAClosedCasePointAsLive() throws Exception {
        state = "completed";
        assertThat(service.read(provider, requestId).status()).isEqualTo("inactive");
        assertThat(service.read(provider, requestId).location()).isNull();
    }

    @Test void delayedFixIsExplicitlyMarkedStaleAndUnrelatedReaderIsRejected() throws Exception {
        recordedAt = Timestamp.from(Instant.now().minusSeconds(40));
        fresh = false;
        assertThat(service.read(provider, requestId).status()).isEqualTo("stale");
        rowPresent = false;
        assertThatThrownBy(() -> service.read(provider, requestId)).isInstanceOf(ApiException.class);
    }
}
