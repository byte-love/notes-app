package cn.bytelove.notes.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AgentKeys {
    public record State(boolean bound, String revision, boolean enabled) {}

    private final JdbcTemplate jdbc;
    private final SecretKeySpec master;
    private final SecureRandom random = new SecureRandom();
    private static final int NONCE_SIZE = 12;

    public AgentKeys(JdbcTemplate jdbc, @Value("${NOTES_AGENT_KEY_MASTER:}") String secret) {
        this.jdbc = jdbc;
        byte[] bytes = Base64.getDecoder().decode(secret.trim());
        if (bytes.length != 0 && bytes.length != 32) throw new IllegalArgumentException("账号密钥配置无效");
        master = bytes.length == 0 ? null : new SecretKeySpec(bytes, "AES");
    }

    public State status(long owner) {
        return jdbc.query("select sealed is not null, revision from account_agent_key where user_id=?",
                rs -> rs.next() ? new State(rs.getBoolean(1), rs.getString(2), master != null)
                                : new State(false, "new", master != null), owner);
    }

    public State bind(long owner, String expected, String input) {
        String value = input.strip();
        if (!value.matches("sk-[a-zA-Z0-9._-]{12,250}"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请检查 DeepSeek API Key 格式。");
        UUID revision = UUID.randomUUID();
        byte[] nonce = new byte[NONCE_SIZE];
        random.nextBytes(nonce);
        byte[] cipher = crypt(Cipher.ENCRYPT_MODE, owner, revision, nonce, value.getBytes(StandardCharsets.UTF_8));
        byte[] sealed = ByteBuffer.allocate(nonce.length + cipher.length).put(nonce).put(cipher).array();
        return update(owner, expected, revision, sealed);
    }

    public State clear(long owner, String expected) {
        if ("new".equals(expected)) throw conflict();
        return update(owner, expected, UUID.randomUUID(), null);
    }

    private State update(long owner, String expected, UUID revision, byte[] sealed) {
        int changed = "new".equals(expected)
                ? jdbc.update("insert into account_agent_key(user_id, revision, sealed) values (?,?,?) on conflict do nothing",
                              owner, revision, sealed)
                : jdbc.update("update account_agent_key set revision=?, sealed=?, updated_at=now() where user_id=? and revision::text=?",
                              revision, sealed, owner, expected);
        if (changed != 1) throw conflict();
        return new State(sealed != null, revision.toString(), master != null);
    }

    private ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "其他设备已更新绑定，请确认后再操作。");
    }

    // Only accounts that have never bound a key can use the legacy per-request header.
    public String resolve(long owner, String local) {
        return jdbc.query("select revision, sealed from account_agent_key where user_id=?", rs -> {
            if (!rs.next()) return local;
            byte[] sealed = rs.getBytes(2);
            if (sealed == null) return null;
            if (sealed.length < NONCE_SIZE + 16) throw unavailable();
            ByteBuffer buffer = ByteBuffer.wrap(sealed);
            byte[] nonce = new byte[NONCE_SIZE];
            byte[] cipher = new byte[sealed.length - nonce.length];
            buffer.get(nonce).get(cipher);
            return new String(crypt(Cipher.DECRYPT_MODE, owner, rs.getObject(1, UUID.class), nonce, cipher),
                    StandardCharsets.UTF_8);
        }, owner);
    }

    private byte[] crypt(int operation, long owner, UUID revision, byte[] nonce, byte[] input) {
        if (master == null) throw unavailable();
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(operation, master, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(("deepseek:v1:" + owner + ":" + revision).getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(input);
        } catch (GeneralSecurityException e) {
            throw unavailable();
        }
    }

    private ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "账号密钥暂不可用，请联系管理员。");
    }
}
