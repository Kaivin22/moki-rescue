package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.*;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.service.OperatorUserModels.*;
import com.danang.motorescue.web.ApiException;
import java.time.Instant;
import java.util.*;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

class OperatorUserServiceTest {
    final Actor admin = new Actor(UUID.randomUUID(),"Admin","admin","vi");
    final UUID id = UUID.randomUUID();
    final String version = "a".repeat(32);
    final FakeJdbc jdbc = new FakeJdbc();
    final FakeAuth auth = new FakeAuth();
    OperatorUserService service;
    String targetRole;
    @BeforeEach void setup() {
        targetRole="customer";
        var tx = new TransactionTemplate() {
            @Override public void executeWithoutResult(Consumer<TransactionStatus> action) {
                action.accept(new SimpleTransactionStatus());
            }
        };
        service = new OperatorUserService(jdbc,tx,auth,new AuditService(jdbc)) {
            @Override public User detail(Actor actor,UUID target) {
                return new User(id,"Customer","old@example.com","+84900000001",targetRole,"vi",true,"active",
                        null,null,null,null,Instant.now(),null,version);
            }
        };
    }
    @ParameterizedTest @ValueSource(strings={"customer","provider"})
    void rejectsNonAdminsBeforeAnyReadsOrAuthCalls(String role) {
        var actor = new Actor(UUID.randomUUID(),"Test",role,"vi");
        assertThatThrownBy(() -> service.list(actor,"all","",0)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.list(actor,"all","",0,"admin")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.edit(actor,id,input(true))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.delete(actor,id,version)).isInstanceOf(ApiException.class);
        assertThat(jdbc.calls).isEmpty(); assertThat(auth.called).isFalse();
    }
    @ParameterizedTest @ValueSource(strings={"", "owner", "support", "ADMIN"})
    void rejectsUnknownRoleFilterBeforeReadingAccounts(String role) {
        assertThatThrownBy(() -> service.list(admin,"all","",0,role))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("INVALID_USER_FILTER"));
        assertThat(jdbc.calls).isEmpty();
    }
    @Test void administratorCannotBeDeletedOrDisabledThroughOrdinaryAccountManagement() {
        targetRole="admin";
        assertThatThrownBy(()->service.delete(admin,id,version))
            .isInstanceOfSatisfying(ApiException.class,e->assertThat(e.code()).isEqualTo("ADMIN_ACCOUNT_PROTECTED"));
        assertThatThrownBy(()->service.edit(admin,id,input(false)))
            .isInstanceOfSatisfying(ApiException.class,e->assertThat(e.code()).isEqualTo("ADMIN_ACCOUNT_PROTECTED"));
        assertThat(auth.called).isFalse();
        assertThat(jdbc.calls).noneMatch(sql->sql.startsWith("UPDATE"));
    }
    @Test void staleEditCannotOverwriteNewerData() {
        assertThatThrownBy(() -> service.edit(admin,id,new Edit("Name","old@example.com","+84900000001","vi",true,"","b".repeat(32))))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("USER_CHANGED"));
        assertThat(auth.called).isFalse(); assertThat(jdbc.calls).noneMatch(s -> s.startsWith("UPDATE"));
    }
    @Test void staleDeleteCannotRemoveNewerData() {
        assertThatThrownBy(() -> service.delete(admin,id,"b".repeat(32)))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("USER_CHANGED"));
        assertThat(auth.called).isFalse();
    }
    @Test void activeCaseOrOfferBlocksDeletion() {
        jdbc.busy = true;
        assertThatThrownBy(() -> service.delete(admin,id,version))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("USER_HAS_ACTIVE_WORK"));
        assertThat(auth.called).isFalse();
    }
    @Test void representativeMustHandoverBeforeDeletionOrLock() {
        jdbc.representative = true;
        assertThatThrownBy(() -> service.delete(admin,id,version)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.edit(admin,id,input(false))).isInstanceOf(ApiException.class);
        assertThat(auth.called).isFalse();
    }
    @Test void emailCorrectionUsesAuthAdminAndMergesOnlyEditableMetadata() {
        service.edit(admin,id,new Edit(" New name "," NEW@example.com ","+84900000001","en",true,"",version));
        assertThat(auth.attributes).containsEntry("email","new@example.com").containsEntry("email_confirm",true)
                .containsEntry("user_metadata",Map.of("display_name","New name","contact_phone","+84900000001"))
                .doesNotContainKeys("role","password");
    }
    @Test void deletionKeepsHistoryAndUsesSoftAuthDeletion() {
        service.delete(admin,id,version);
        assertThat(auth.deleted).isTrue();
        assertThat(jdbc.calls).anyMatch(s -> s.contains("SET deleted_at = NOW()"));
        assertThat(jdbc.calls).noneMatch(s -> s.startsWith("DELETE FROM"));
    }
    @Test void duplicateEmailIsRejectedBeforeAnyAuthWrite() {
        jdbc.emailInUse = true;
        assertThatThrownBy(() -> service.edit(admin,id,new Edit("Customer","used@example.com","+84900000001","vi",true,"",version)))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("USER_EMAIL_IN_USE"));
        assertThat(auth.called).isFalse();
        assertThat(jdbc.calls).noneMatch(s -> s.startsWith("UPDATE"));
    }
    @Test void authFailurePropagatesOutOfTransaction() {
        auth.fail = true;
        assertThatThrownBy(() -> service.edit(admin,id,input(true)))
                .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("USER_AUTH_UPDATE_REJECTED"));
    }
    private Edit input(boolean active) { return new Edit("Customer","old@example.com","+84900000001","vi",active,"",version); }
    static class FakeAuth extends SupabaseAdminService {
        boolean called,deleted,fail; Map<String,Object> attributes;
        FakeAuth() { super("https://example.invalid",""); }
        @Override public void update(UUID id,Map<String,Object> input) {
            called=true;attributes=input;
            if(fail)throw new ApiException(org.springframework.http.HttpStatus.CONFLICT,"USER_AUTH_UPDATE_REJECTED","Rejected");
        }
        @Override public void delete(UUID id) { called=true;deleted=true; }
    }
    static class FakeJdbc extends JdbcTemplate {
        boolean representative,busy,emailInUse; List<String> calls = new ArrayList<>();
        @Override public <T> T query(String sql,ResultSetExtractor<T> extractor,Object... args) { calls.add(sql);return null; }
        @Override public <T> T queryForObject(String sql,Class<T> type,Object... args) {
            calls.add(sql);return type.cast(sql.contains("team_representatives") ? representative : sql.contains("lower(email)") ? emailInUse : busy);
        }
        @Override public int update(String sql,Object... args) { calls.add(sql);return 1; }
    }
}
