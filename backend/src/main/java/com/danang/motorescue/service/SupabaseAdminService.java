package com.danang.motorescue.service;

import com.danang.motorescue.web.ApiException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/** Auth admin credentials are used only on the backend, never returned to the app. */
@Service
public class SupabaseAdminService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SupabaseAdminService.class);
    private final RestClient client;
    private final boolean configured;
    public SupabaseAdminService(@Value("${SUPABASE_URL:}") String url,
            @Value("${SUPABASE_SERVICE_ROLE_KEY:}") String key) {
        this.configured = !url.isBlank() && !key.isBlank();
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3)).build());
        factory.setReadTimeout(Duration.ofSeconds(8));
        this.client = RestClient.builder().requestFactory(factory)
                .baseUrl(url + "/auth/v1/admin/users")
                .defaultHeader("apikey", key).defaultHeader("Authorization", "Bearer " + key).build();
    }
    public void update(UUID id, Map<String, Object> attributes) {
        execute(() -> client.put().uri("/{id}", id).body(attributes).retrieve().toBodilessEntity());
    }
    public void delete(UUID id) {
        execute(() -> client.method(org.springframework.http.HttpMethod.DELETE).uri("/{id}", id)
                .body(Map.of("should_soft_delete", true)).retrieve().toBodilessEntity());
    }
    private void execute(Runnable action) {
        if (!configured) throw new ApiException(HttpStatus.CONFLICT, "USER_AUTH_NOT_CONFIGURED",
                "Backend chưa cấu hình quyền quản lý tài khoản xác thực.");
        try { action.run(); }
        catch (RestClientResponseException ex) {
            log.warn("Auth administration rejected request: HTTP {}", ex.getStatusCode().value());
            // Never expose Auth responses, keys or account details in an API error.
            if (ex.getStatusCode().is4xxClientError()) throw new ApiException(HttpStatus.CONFLICT,
                    "USER_AUTH_UPDATE_REJECTED", "Không thể cập nhật xác thực. Kiểm tra email trùng hoặc tải lại tài khoản.");
            throw unavailable();
        } catch (RestClientException ex) {
            Throwable cause = ex.getMostSpecificCause();
            log.warn("Auth administration transport failure: {} / {}", ex.getClass().getSimpleName(), cause.getClass().getSimpleName());
            throw unavailable();
        }
    }
    private ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE",
                "Dịch vụ xác thực chưa phản hồi. Hãy tải lại tài khoản trước khi thử lại.");
    }
}
