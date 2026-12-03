package com.danang.motorescue.service;

import static org.assertj.core.api.Assertions.*;

import com.danang.motorescue.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SupportAttachmentSignerTest {
    private final SupportAttachmentSigner signer = new SupportAttachmentSigner("test-secret-key-for-unit-tests");

    @Test
    void signsAndVerifiesValidAttachmentUrl() {
        UUID id = UUID.randomUUID();
        String url = signer.signUrl(id);
        assertThat(url).startsWith("/api/support/attachments/" + id + "?exp=");

        String query = url.substring(url.indexOf('?') + 1);
        long exp = Long.parseLong(query.split("&")[0].split("=")[1]);
        String sig = query.split("&")[1].split("=")[1];

        assertThat(signer.verify(id, exp, sig)).isTrue();
        assertThat(signer.verify(UUID.randomUUID(), exp, sig)).isFalse();
        assertThat(signer.verify(id, exp + 1, sig)).isFalse();
        assertThat(signer.verify(id, Instant.now().minusSeconds(10).getEpochSecond(), sig)).isFalse();
        assertThat(signer.verify(id, exp, "tampered-signature")).isFalse();
    }

    @Test
    void acceptsValidJpegPngAndWebpMagicBytes() {
        byte[] jpeg = new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10};
        byte[] png = new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00};
        byte[] webp = new byte[] {'R', 'I', 'F', 'F', 0x04, 0x00, 0x00, 0x00, 'W', 'E', 'B', 'P'};

        assertThat(signer.decodeAndValidateImage("data:image/jpeg;base64," + Base64.getEncoder().encodeToString(jpeg))
                .contentType()).isEqualTo("image/jpeg");
        assertThat(signer.decodeAndValidateImage(Base64.getEncoder().encodeToString(png))
                .contentType()).isEqualTo("image/png");
        assertThat(signer.decodeAndValidateImage(Base64.getEncoder().encodeToString(webp))
                .contentType()).isEqualTo("image/webp");
    }

    @Test
    void rejectsSvgHtmlAndOversizedPayloads() {
        String svg = Base64.getEncoder().encodeToString("<svg onload=alert(1)>".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> signer.decodeAndValidateImage(svg))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("INVALID_ATTACHMENT"));

        byte[] tooLarge = new byte[SupportAttachmentSigner.MAX_IMAGE_BYTES + 16];
        tooLarge[0] = (byte) 0xFF;
        tooLarge[1] = (byte) 0xD8;
        tooLarge[2] = (byte) 0xFF;
        String largeB64 = Base64.getEncoder().encodeToString(tooLarge);
        assertThatThrownBy(() -> signer.decodeAndValidateImage(largeB64))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("INVALID_ATTACHMENT"));
    }
}
