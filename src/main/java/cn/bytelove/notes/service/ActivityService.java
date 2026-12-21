package cn.bytelove.notes.service;

import cn.bytelove.notes.config.AppProperties;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
public class ActivityService {
    public enum Event { LOGIN, VISIT, READ, CHAT, DICTATION, EXPORT, LEARNING }

    private final JdbcTemplate db;
    private final String owner;
    public ActivityService(JdbcTemplate db, AppProperties props) {
        this.db = db;
        this.owner = props.ownerUsername();
    }

    // Check both the authenticated principal and the current account. A role alone
    // is insufficient and an old admin session cannot outlive a role revocation.
    public boolean allowed(Authentication auth) {
        return auth != null && auth.isAuthenticated() && "owner".equals(auth.getName())
                && auth.getName().equals(owner)
                && auth.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()))
                && Boolean.TRUE.equals(db.queryForObject("""
                    select exists(select 1 from app_user where username=? and enabled and role='ADMIN')
                    """, Boolean.class, owner));
    }

    public void record(Authentication auth, Event event) {
        if (auth == null || !auth.isAuthenticated() || auth.getName().equals(owner)) return;
        try {
            db.update("""
                insert into account_activity as a
                  (user_id,day,last_visit,last_login,last_read,chats,dictations,exports,learning)
                select id,(now() at time zone 'Asia/Shanghai')::date,now(),
                    case when ? then now() end, case when ? then now() end,?,?,?,?
                from app_user where username=? and enabled and role='USER'
                on conflict(user_id,day) do update set
                    last_visit=greatest(a.last_visit,excluded.last_visit),
                    last_login=greatest(a.last_login,excluded.last_login),
                    last_read=greatest(a.last_read,excluded.last_read),
                    chats=a.chats+excluded.chats,dictations=a.dictations+excluded.dictations,
                    exports=a.exports+excluded.exports,learning=a.learning+excluded.learning
                """, event == Event.LOGIN, event == Event.READ, event == Event.CHAT ? 1 : 0,
                    event == Event.DICTATION ? 1 : 0, event == Event.EXPORT ? 1 : 0,
                    event == Event.LEARNING ? 1 : 0, auth.getName());
        } catch (org.springframework.dao.DataAccessException e) {
            // A statistics write cannot block sign-in or a completed operation.
            LoggerFactory.getLogger(ActivityService.class).warn("Activity unavailable ({})", e.getClass().getSimpleName());
        }
    }
}
