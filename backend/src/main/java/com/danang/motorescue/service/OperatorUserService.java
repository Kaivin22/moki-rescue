package com.danang.motorescue.service;

import static com.danang.motorescue.service.CommunicationSupport.*;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.service.OperatorUserModels.*;
import com.danang.motorescue.web.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class OperatorUserService {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final SupabaseAdminService auth;
    private final AuditService audit;
    public OperatorUserService(JdbcTemplate jdbc, TransactionTemplate transactions,
            SupabaseAdminService auth, AuditService audit) {
        this.jdbc = jdbc; this.transactions = transactions; this.auth = auth; this.audit = audit;
    }
    public UserPage list(Actor actor, String filter, String search, int offset) {
        return list(actor, filter, search, offset, "all");
    }
    public UserPage list(Actor actor, String filter, String search, int offset, String role) {
        requireAdmin(actor);
        if (!Set.of("all", "customer", "provider", "admin").contains(role))
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_USER_FILTER", "Vai trò không hợp lệ.");
        if (!Set.of("all", "pending", "active", "rejected").contains(filter) || offset < 0 || offset > 100000)
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_USER_FILTER", "Bộ lọc tài khoản không hợp lệ.");
        String query = search == null ? "" : search.trim();
        if (query.length() > 100) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Tìm kiếm tối đa 100 ký tự.");
        // strpos treats %, _ and backslashes as ordinary search text.
        var rows = jdbc.query("""
            SELECT * FROM public.api_operator_users(?)
            WHERE (? = 'all' OR member_status = ?)
              AND (? = 'all' OR role = ?)
              AND (? = '' OR strpos(lower(display_name || ' ' || COALESCE(email,'') || ' ' || COALESCE(contact_phone,'')), lower(?)) > 0)
            ORDER BY lower(display_name), user_id LIMIT 31 OFFSET ?
            """, this::map, actor.id(), filter, filter, role, role, query, query, offset);
        return new UserPage(List.copyOf(rows.subList(0, Math.min(30, rows.size()))), rows.size() > 30, offset);
    }
    public User detail(Actor actor, UUID id) {
        requireAdmin(actor);
        var rows = jdbc.query("SELECT * FROM public.api_operator_users(?) WHERE user_id = ?", this::map, actor.id(), id);
        if (rows.isEmpty()) throw missingUser();
        return rows.get(0);
    }
    public void edit(Actor actor, UUID id, Edit input) {
        requireAdmin(actor);
        String name = clean(input.displayName(), 2, 80);
        transactions.executeWithoutResult(tx -> {
            lock(id);
            User previous = detail(actor, id);
            checkVersion(previous.version(), input.version());
            if ("admin".equals(previous.role()) && previous.accountActive() != input.accountActive())
                throw new ApiException(HttpStatus.CONFLICT, "ADMIN_ACCOUNT_PROTECTED",
                        "Quản lý quyền quản trị tại mục Phân quyền quản trị.");
            String phone = input.contactPhone() == null ? "" : input.contactPhone().trim();
            if ("provider".equals(previous.role()) && previous.teamId() != null && phone.isEmpty())
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ACCOUNT_PHONE", "Cứu hộ viên cần số điện thoại liên hệ.");
            if (previous.accountActive() && !input.accountActive()) requireNoWork(id);
            if (!input.accountActive()) requireNotRepresentative(id);
            String email = input.email() == null ? "" : input.email().trim().toLowerCase(Locale.ROOT);
            if (previous.email() != null && !previous.email().isBlank() && email.isEmpty())
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Không được xóa email đăng nhập.");
            if (!email.equalsIgnoreCase(Objects.toString(previous.email(), ""))
                    && Boolean.TRUE.equals(jdbc.queryForObject("""
                        SELECT EXISTS(SELECT 1 FROM public.api_operator_users(?)
                          WHERE lower(email) = ? AND user_id <> ?)
                        """, Boolean.class, actor.id(), email, id)))
                throw new ApiException(HttpStatus.CONFLICT, "USER_EMAIL_IN_USE", "Email này đã được tài khoản khác sử dụng.");
            // Perform DB validation/writes first, then Auth. Auth failure rolls back DB changes.
            jdbc.update("UPDATE public.profiles SET display_name = ?, locale = ?, is_active = ? WHERE id = ?",
                    name, input.locale(), input.accountActive(), id);
            jdbc.update("UPDATE public.provider_members SET display_name = ?, contact_phone_e164 = ?, rescue_vehicle_label = ? WHERE user_id = ?",
                    name, phone, input.vehicleLabel() == null ? null : input.vehicleLabel().trim(), id);
            if (!input.accountActive()) revokeAccess(id);
            audit.record(actor.id(), "account.details_updated", "profile", id);
            Map<String, Object> attributes = new HashMap<>();
            attributes.put("user_metadata", Map.of("display_name", name, "contact_phone", phone));
            if (!email.equalsIgnoreCase(Objects.toString(previous.email(), ""))) {
                attributes.put("email", email);
                // Administrative correction uses the Auth admin API, not direct Auth table writes.
                attributes.put("email_confirm", true);
            }
            auth.update(id, attributes);
        });
    }
    public void delete(Actor actor, UUID id, String version) {
        requireAdmin(actor);
        transactions.executeWithoutResult(tx -> {
            lock(id);
            User previous = detail(actor, id);
            checkVersion(previous.version(), version);
            if ("admin".equals(previous.role()))
                throw new ApiException(HttpStatus.CONFLICT, "ADMIN_ACCOUNT_PROTECTED",
                        "Không xóa tài khoản quản trị ở đây. Hãy xử lý quyền quản trị trước.");
            requireNotRepresentative(id);
            requireNoWork(id);
            jdbc.update("UPDATE public.profiles SET deleted_at = NOW(), deletion_requested_at = COALESCE(deletion_requested_at,NOW()), is_active = FALSE WHERE id = ?", id);
            revokeAccess(id);
            jdbc.update("UPDATE public.provider_members SET status = 'left' WHERE user_id = ?", id);
            jdbc.update("UPDATE public.team_invitations SET status = 'revoked', answered_at = NOW() WHERE invitee_id = ? AND status = 'pending'", id);
            audit.record(actor.id(), "account.deleted", "profile", id);
            // Soft Auth deletion preserves FKs from old cases/reviews; access is denied immediately.
            auth.delete(id);
        });
    }
    private void lock(UUID id) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> null, id.toString());
        jdbc.query("SELECT id FROM public.profiles WHERE id = ? FOR UPDATE", rs -> null, id);
        jdbc.query("SELECT user_id FROM public.provider_members WHERE user_id = ? FOR UPDATE", rs -> null, id);
    }
    private void requireNoWork(UUID id) {
        Boolean busy = jdbc.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM public.rescue_requests WHERE (customer_id = ? OR assigned_provider_id = ?)
              AND status NOT IN ('completed','cancelled'))
              OR EXISTS(SELECT 1 FROM public.dispatch_offers WHERE provider_id = ? AND status = 'pending')
            """, Boolean.class, id, id, id);
        if (Boolean.TRUE.equals(busy)) throw new ApiException(HttpStatus.CONFLICT, "USER_HAS_ACTIVE_WORK",
                "Tài khoản còn ca hoặc lời mời nhận ca chưa kết thúc. Xử lý ca trước khi khóa hoặc xóa.");
    }
    private void requireNotRepresentative(UUID id) {
        if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM public.team_representatives WHERE user_id = ?)", Boolean.class, id)))
            throw new ApiException(HttpStatus.CONFLICT, "REPRESENTATIVE_DELETION_REQUIRES_HANDOVER", "Cần bàn giao quyền đại diện cửa hàng trước khi khóa hoặc xóa.");
    }
    private void revokeAccess(UUID id) {
        jdbc.update("UPDATE public.provider_members SET is_available = FALSE, available_since = NULL, availability_until = NULL WHERE user_id = ?", id);
        jdbc.update("UPDATE public.push_devices SET is_active = FALSE WHERE user_id = ?", id);
    }
    static void checkVersion(String actual, String expected) {
        if (expected == null || !expected.equals(actual)) throw new ApiException(HttpStatus.CONFLICT,
                "USER_CHANGED", "Thông tin tài khoản đã thay đổi. Hãy tải lại trước khi lưu hoặc xóa.");
    }
    private ApiException missingUser() {
        return new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "Không tìm thấy tài khoản khách hàng hoặc cứu hộ viên.");
    }
    private User map(ResultSet rs, int row) throws SQLException {
        var signIn = rs.getTimestamp("last_sign_in_at");
        return new User(rs.getObject("user_id", UUID.class), rs.getString("display_name"), rs.getString("email"),
                rs.getString("contact_phone"), rs.getString("role"), rs.getString("locale"), rs.getBoolean("account_active"),
                rs.getString("member_status"), rs.getObject("team_id", UUID.class), rs.getString("team_name"),
                rs.getString("team_status"), rs.getString("vehicle_label"), rs.getTimestamp("created_at").toInstant(),
                signIn == null ? null : signIn.toInstant(), rs.getString("version"));
    }
}
