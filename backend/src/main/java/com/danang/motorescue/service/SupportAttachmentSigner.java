package com.danang.motorescue.service;

import com.danang.motorescue.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class SupportAttachmentSigner {
    public static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    private static final Duration URL_TTL = Duration.ofHours(2);

    public record DecodedImage(String contentType, byte[] data) {}

    private final byte[] secret;

    public SupportAttachmentSigner(
            @Value("${app.support.attachment-secret:${SUPABASE_SERVICE_ROLE_KEY:}}") String configuredSecret) {
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            this.secret = sha256(configuredSecret.getBytes(StandardCharsets.UTF_8));
        } else {
            byte[] generated = new byte[32];
            new SecureRandom().nextBytes(generated);
            this.secret = generated;
        }
    }

    public String signUrl(UUID attachmentId) {
        long exp = Instant.now().plus(URL_TTL).getEpochSecond();
        String sig = sign(attachmentId, exp);
        return "/api/support/attachments/" + attachmentId + "?exp=" + exp + "&sig=" + sig;
    }

    public boolean verify(UUID attachmentId, long exp, String sig) {
        if (attachmentId == null || sig == null || sig.isBlank()) {
            return false;
        }
        if (exp < Instant.now().getEpochSecond()) {
            return false;
        }
        String expected = sign(attachmentId, exp);
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                sig.getBytes(StandardCharsets.UTF_8));
    }

    public DecodedImage decodeAndValidateImage(String rawBase64) {
        if (rawBase64 == null || rawBase64.isBlank()) {
            throw invalid("Ảnh đính kèm trống.");
        }
        String payload = rawBase64.trim();
        int comma = payload.indexOf(',');
        if (payload.startsWith("data:") && comma > 0) {
            payload = payload.substring(comma + 1);
        }
        // Reject oversized base64 strings before decoding to avoid unnecessary memory allocation.
        if (payload.length() > (MAX_IMAGE_BYTES * 4) / 3 + 64) {
            throw invalid("Ảnh đính kèm vượt quá giới hạn 2 MB.");
        }
        byte[] bytes;
        try {
            bytes = Base64.getMimeDecoder().decode(payload);
        } catch (IllegalArgumentException exception) {
            throw invalid("Dữ liệu ảnh đính kèm không hợp lệ.");
        }
        if (bytes.length == 0 || bytes.length > MAX_IMAGE_BYTES) {
            throw invalid("Ảnh đính kèm phải có dung lượng từ 1 byte đến 2 MB.");
        }
        String detectedType = detectImageType(bytes);
        if (detectedType == null) {
            throw invalid("Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.");
        }
        return new DecodedImage(detectedType, bytes);
    }

    private String detectImageType(byte[] data) {
        if (data.length >= 3
                && (data[0] & 0xFF) == 0xFF
                && (data[1] & 0xFF) == 0xD8
                && (data[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (data.length >= 8
                && (data[0] & 0xFF) == 0x89
                && data[1] == 0x50
                && data[2] == 0x4E
                && data[3] == 0x47
                && data[4] == 0x0D
                && data[5] == 0x0A
                && data[6] == 0x1A
                && data[7] == 0x0A) {
            return "image/png";
        }
        if (data.length >= 12
                && data[0] == 'R'
                && data[1] == 'I'
                && data[2] == 'F'
                && data[3] == 'F'
                && data[8] == 'W'
                && data[9] == 'E'
                && data[10] == 'B'
                && data[11] == 'P') {
            return "image/webp";
        }
        return null;
    }

    private String sign(UUID attachmentId, long exp) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            byte[] raw = mac.doFinal((attachmentId + ":" + exp).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Unable to sign attachment URL", exception);
        }
    }

    private static byte[] sha256(byte[] input) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(input);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("SHA-256 unavailable", exception);
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ATTACHMENT", message);
    }
}
