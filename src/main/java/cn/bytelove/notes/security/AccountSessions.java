package cn.bytelove.notes.security;

import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionAttributeListener;
import jakarta.servlet.http.HttpSessionBindingEvent;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.stereotype.Component;
import java.util.concurrent.ConcurrentHashMap;

/** 注册、表单登录和自动登录都把认证上下文放进同一个会话属性。 */
@Component
public class AccountSessions implements HttpSessionAttributeListener {
    private final ConcurrentHashMap<HttpSession, String> users = new ConcurrentHashMap<>();
    private boolean isAuth(HttpSessionBindingEvent event) {
        return HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY.equals(event.getName());
    }
    @Override public void attributeAdded(HttpSessionBindingEvent event) { track(event); }
    @Override public void attributeReplaced(HttpSessionBindingEvent event) { track(event); }
    @Override public void attributeRemoved(HttpSessionBindingEvent event) {
        if (isAuth(event)) users.remove(event.getSession());
    }
    private void track(HttpSessionBindingEvent event) {
        if (!isAuth(event)) return;
        var session = event.getSession();
        if (session.getAttribute(event.getName()) instanceof SecurityContext context && context.getAuthentication() != null)
            users.put(session, context.getAuthentication().getName());
        else users.remove(session);
    }
    public void revoke(String username) {
        users.forEach((session, owner) -> {
            if (username.equals(owner)) {
                try { session.invalidate(); } catch (IllegalStateException alreadyClosed) { users.remove(session); }
            }
        });
    }
}
