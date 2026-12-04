package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.AppUser;
import jakarta.annotation.PreDestroy;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

@Service
public class ContactCodes {
    public record Proof(Long userId, String passwordHash, ContactChannel channel, String address, boolean binding, long emailRevision) {}
    private static final Duration HOUR = Duration.ofHours(1);
    private static final Duration TTL = Duration.ofMinutes(10);
    private final byte[] verificationKey = new byte[32];
    private final VerificationDelivery delivery;
    private final SecureRandom random = new SecureRandom();
    private final Map<UUID, Challenge> pending = new HashMap<>();
    private final ArrayDeque<Send> recent = new ArrayDeque<>();
    private final ThreadPoolExecutor mailer = new ThreadPoolExecutor(2, 2, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(80));
    private record Send(String address, String ip, Instant at) {}
    private static final class Challenge {
        final Proof proof;
        final byte[] digest;
        final Instant until;
        int remaining = 5;
        Challenge(Proof proof, byte[] digest, Instant until) {
            this.proof = proof; this.digest = digest; this.until = until;
        }
    }

    public ContactCodes(VerificationDelivery delivery) {
        this.delivery = delivery;
        random.nextBytes(verificationKey);
    }

    private byte[] digest(UUID id, String code) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(verificationKey, "HmacSHA256"));
            return mac.doFinal((id + ":" + code).getBytes(StandardCharsets.US_ASCII));
        } catch (GeneralSecurityException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }

    public boolean available(ContactChannel channel) { return delivery.available(channel); }

    public synchronized UUID issue(ContactChannel channel, String address, String ip, AppUser owner, boolean binding, UUID previous) {
        if (!available(channel)) throw new IllegalArgumentException("这个渠道尚未开通。");
        var now = Instant.now();
        while (!recent.isEmpty() && !recent.peek().at().plus(HOUR).isAfter(now)) recent.remove();
        pending.values().removeIf(c -> !c.until.isAfter(now));
        if (recent.size() >= 240 || recent.stream().filter(s -> ip.equals(s.ip())).count() >= 24 ||
                recent.stream().filter(s -> address.equals(s.address())).count() >= 6 ||
                recent.stream().anyMatch(s -> address.equals(s.address()) && s.at().plusSeconds(60).isAfter(now)))
            throw new IllegalArgumentException("验证码请求较频繁，请稍后再试。");
        recent.add(new Send(address, ip, now));
        String code = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        var id = UUID.randomUUID();
        var proof = new Proof(owner == null ? null : owner.getId(), owner == null ? "" : owner.getPasswordHash(), channel, address, binding, owner == null ? 0 : owner.getEmailRevision());
        pending.remove(previous);
        pending.put(id, new Challenge(proof, digest(id, code), now.plus(TTL)));
        // Unbound addresses follow the same HTTP flow. Delivery errors never disclose membership.
        if (owner != null) {
            try {
                mailer.execute(() -> {
                    try { delivery.send(channel, address, code); }
                    catch (RuntimeException failure) { synchronized (this) { pending.remove(id); } }
                });
            } catch (java.util.concurrent.RejectedExecutionException busy) {
                pending.remove(id);
                throw new IllegalArgumentException("发送服务繁忙，请稍后再试。");
            }
        }
        return id;
    }

    public synchronized Proof consume(UUID id, String code, boolean binding) {
        Challenge c = pending.get(id);
        if (c != null && c.until.isAfter(Instant.now()) && c.proof.binding() == binding) {
            boolean valid = code.matches("[0-9]{6}") && MessageDigest.isEqual(c.digest, digest(id, code));
            if (--c.remaining == 0 || valid) pending.remove(id);
            if (valid && c.proof.userId() != null) return c.proof;
        }
        throw new IllegalArgumentException("验证码不正确或已失效，请核对后重试。");
    }

    @PreDestroy public void close() { mailer.shutdownNow(); }
}
