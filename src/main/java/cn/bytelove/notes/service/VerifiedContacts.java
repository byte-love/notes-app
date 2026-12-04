package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.AppUser;
import cn.bytelove.notes.repo.AppUserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Optional;

@Service
public class VerifiedContacts {
    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final LoginAttemptService attempts;
    public VerifiedContacts(AppUserRepository users, PasswordEncoder encoder, LoginAttemptService attempts) {
        this.users = users; this.encoder = encoder; this.attempts = attempts;
    }

    public Optional<AppUser> owner(ContactChannel channel, String address) {
        return (channel == ContactChannel.EMAIL ? users.findByVerifiedEmail(address) : users.findByVerifiedPhone(address))
                .filter(AppUser::isEnabled);
    }

    public AppUser authenticatedOwner(String username, String password) {
        var user = users.findByUsername(username).orElseThrow();
        verifyCurrentPassword(user, password);
        return user;
    }

    private void verifyCurrentPassword(AppUser user, String password) {
        String username = user.getUsername();
        if (!user.isEnabled() || attempts.isBlocked(username) || !encoder.matches(password, user.getPasswordHash())) {
            attempts.loginFailed(username);
            throw new IllegalArgumentException("当前密码错误或账号暂时锁定。");
        }
    }

    @Transactional
    public void unbindEmail(String username, long revision, String password) {
        var user = users.findByUsernameForUpdate(username).orElseThrow();
        verifyCurrentPassword(user, password);
        if (user.getEmailRevision() != revision || user.getVerifiedEmail() == null)
            throw new IllegalArgumentException("邮箱绑定已变更，请查看当前状态。");
        user.setVerifiedEmail(null);
    }

    @Transactional
    public String complete(ContactCodes.Proof proof, String username, String newPassword) {
        var user = users.findByIdForUpdate(proof.userId()).orElseThrow(() -> new IllegalArgumentException("账号状态已改变。"));
        if (!user.isEnabled() || !user.getPasswordHash().equals(proof.passwordHash()))
            throw new IllegalArgumentException("账号状态已改变，请重新验证。");
        if (proof.channel() == ContactChannel.EMAIL && proof.emailRevision() != user.getEmailRevision())
            throw new IllegalArgumentException("联系方式已变更，请重新验证。");
        if (proof.binding()) {
            if (!user.getUsername().equals(username)) throw new IllegalArgumentException("请重新登录再绑定。");
            if (proof.channel() == ContactChannel.EMAIL) user.setVerifiedEmail(proof.address());
            else user.setVerifiedPhone(proof.address());
            users.saveAndFlush(user);
        } else {
            if (!proof.address().equals(proof.channel().contact(user)))
                throw new IllegalArgumentException("联系方式已变更，请重新验证。");
            if (!newPassword.isEmpty()) {
                user.setPasswordHash(encoder.encode(newPassword));
                attempts.loginSucceeded(user.getUsername());
            }
        }
        return user.getUsername();
    }
}
