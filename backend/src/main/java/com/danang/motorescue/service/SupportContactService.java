package com.danang.motorescue.service;

import static com.danang.motorescue.service.CommunicationSupport.requireAdmin;
import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SupportContactService {
    public record Contact(String phone, String hours, int version) {}
    public record Edit(@NotBlank @Pattern(regexp="^\\+84[0-9]{9,10}$") String phone,
            @NotNull @Size(max=120) String hours, @Min(0) int version) {}
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    public SupportContactService(JdbcTemplate jdbc, AuditService audit) { this.jdbc=jdbc; this.audit=audit; }
    public Contact current() {
        return jdbc.queryForObject("SELECT phone,hours,version FROM public.support_contact_settings WHERE singleton",
                (r,n)->new Contact(r.getString("phone"),r.getString("hours"),r.getInt("version")));
    }
    @Transactional
    public Contact save(Actor actor, Edit input) {
        requireAdmin(actor);
        var rows=jdbc.query("""
            UPDATE public.support_contact_settings SET phone=?,hours=?,version=version+1,updated_by=?,updated_at=NOW()
            WHERE singleton AND version=? RETURNING phone,hours,version
            """,(r,n)->new Contact(r.getString("phone"),r.getString("hours"),r.getInt("version")),
                input.phone(),input.hours().trim(),actor.id(),input.version());
        if(rows.isEmpty()) throw new ApiException(HttpStatus.CONFLICT,"SUPPORT_CONTACT_CHANGED",
                "Số hỗ trợ đã được sửa ở nơi khác. Tải lại trước khi lưu.");
        audit.record(actor.id(),"support_contact.updated","support_contact","public");
        return rows.getFirst();
    }
}
