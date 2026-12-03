package com.danang.motorescue.service;

import com.danang.motorescue.service.ActorService.Actor;
import com.danang.motorescue.web.ApiException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class FunctionNotificationService {
    public static final Set<String> SECTIONS=Set.of("accounts","applications","teams","support","incidents",
            "reviews","quality","dispatch","attention","announcements","cases","shop","inbox");
    public record Counts(Map<String,Long> counts, Instant seenThrough) {}
    // Classification depends on stable targets/kinds, never translated titles or bodies.
    private static final String SECTION="""
        CASE
          WHEN upper(n.kind) LIKE '%REVIEW%' THEN 'reviews'
          WHEN upper(n.kind) LIKE '%QUALITY%' THEN 'quality'
          WHEN upper(n.kind) LIKE '%APPROVAL%' OR upper(n.kind) LIKE 'ACCOUNT%' THEN 'accounts'
          WHEN n.target_type='shop_application' THEN 'applications'
          WHEN n.target_type IN ('shop','team_invitation') THEN CASE WHEN ? THEN 'teams' ELSE 'shop' END
          WHEN n.target_type='announcement' THEN 'announcements'
          WHEN n.target_type='rescue' AND n.kind='support' THEN CASE WHEN EXISTS(
            SELECT 1 FROM public.incident_reports i WHERE i.request_id=n.target_id
          ) THEN 'incidents' ELSE 'support' END
          WHEN n.target_type='support' THEN CASE WHEN EXISTS(
            SELECT 1 FROM public.support_tickets t WHERE t.id=n.target_id AND t.incident_id IS NOT NULL
          ) THEN 'incidents' ELSE 'support' END
          WHEN n.target_type='rescue' AND upper(n.kind)='SUPPORT_REQUESTED' AND ? THEN 'attention'
          WHEN n.target_type='rescue' THEN CASE WHEN ? THEN 'dispatch' ELSE 'cases' END
          ELSE 'inbox' END
        """;
    private final JdbcTemplate jdbc;
    public FunctionNotificationService(JdbcTemplate jdbc){this.jdbc=jdbc;}
    public Counts counts(Actor actor){
        Instant through=databaseNow();boolean admin="admin".equals(actor.role());
        var result=new LinkedHashMap<String,Long>();
        jdbc.query("""
            WITH classified AS (SELECT n.attention_at,
            """+SECTION+"""
              AS section FROM public.user_notifications n
              WHERE n.user_id=? AND n.deleted_at IS NULL AND n.read_at IS NULL AND n.attention_at<=?)
            SELECT c.section,COUNT(*) AS total FROM classified c
            LEFT JOIN public.notification_section_reads r ON r.user_id=? AND r.section=c.section
            WHERE r.seen_through IS NULL OR c.attention_at>r.seen_through GROUP BY c.section
            """,r->{result.put(r.getString("section"),r.getLong("total"));},admin,admin,admin,actor.id(),Timestamp.from(through),actor.id());
        return new Counts(result,through);
    }
    public void acknowledge(Actor actor,String section,Instant through){
        if(!SECTIONS.contains(section)||through==null||through.isAfter(databaseNow().plusSeconds(5)))
            throw new ApiException(HttpStatus.BAD_REQUEST,"INVALID_NOTIFICATION_SECTION","Mục thông báo không hợp lệ.");
        jdbc.update("""
            INSERT INTO public.notification_section_reads(user_id,section,seen_through) VALUES (?,?,?)
            ON CONFLICT(user_id,section) DO UPDATE SET seen_through=GREATEST(
              public.notification_section_reads.seen_through,EXCLUDED.seen_through)
            """,actor.id(),section,Timestamp.from(through));
    }
    private Instant databaseNow(){return jdbc.queryForObject("SELECT clock_timestamp()",Timestamp.class).toInstant();}
}
