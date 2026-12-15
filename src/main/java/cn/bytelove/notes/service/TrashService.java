package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentKind;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * 回收站。删除只是打个 deleted_at 标记，30 天后由定时任务彻底清掉。
 * 实体的 @SQLRestriction 会把打进回收站的行挡在所有普通查询之外，所以这里都走 JDBC。
 */
@Service
public class TrashService {

    public static final int KEEP_DAYS = 30;

    private final JdbcTemplate jdbc;

    public TrashService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record TrashItem(Long id, String kindLabel, String slug, String title,
                            Instant deletedAt, long daysLeft, int extras) {
    }

    public void softDelete(Long id, Long ownerId) {
        jdbc.update("update content_item set deleted_at = now() where id = ? and owner_id = ?",
                id, ownerId);
    }

    /** 快捷入口只处理列表展示的本人叶子笔记，并校验本次确认的补充笔记。 */
    @Transactional
    public Instant moveFromList(long id, long owner, Instant revision, List<Long> supplements) {
        var note = jdbc.queryForList("""
                select id from content_item where id=? and owner_id=? and deleted_at is null
                and not is_folder and (supplement_of_id is null or supplement_of_id=id)
                and updated_at=? for update
                """,Long.class,id,owner,Timestamp.from(revision));
        if (note.isEmpty()) throw changed();
        var attached = jdbc.queryForList("""
                select id from content_item where owner_id=? and supplement_of_id=? and id<>?
                and not is_folder and deleted_at is null order by id for update
                """,Long.class,owner,id,id);
        if (!attached.equals(supplements.stream().sorted().toList())) throw changed();
        var ids = new ArrayList<>(attached);
        ids.add(id);
        Long[] batch = ids.toArray(Long[]::new);
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select from content_item where deleted_at is null and
                (parent_id=any(?) or (supplement_of_id=any(?) and not (id=any(?)))))
                """,Boolean.class,batch,batch,batch))) throw changed();
        // PostgreSQL 的 now() 在事务内不变。以主笔记和本次删除时间共同标识一批，避免恢复历史删除。
        var times = jdbc.queryForList("""
                update content_item set deleted_at=now() where owner_id=? and id=any(?)
                and deleted_at is null returning deleted_at
                """,Timestamp.class,owner,batch);
        if (times.size()!=ids.size()) throw changed();
        return times.getFirst().toInstant();
    }

    private static ResponseStatusException changed() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "笔记已变化，请刷新后重试。");
    }

    // 不允许单独操作随正文一起删除的补充笔记。
    private static final String ROOT = """
            not exists (select from content_item p where p.id=i.supplement_of_id and p.id<>i.id
                        and p.owner_id=i.owner_id and p.deleted_at=i.deleted_at)
            """;
    private static final String BATCH = """
            content_item i where i.owner_id=? and i.id=? and i.deleted_at is not null
            and t.owner_id=i.owner_id and t.deleted_at=i.deleted_at
            and (t.id=i.id or t.supplement_of_id=i.id) and
            """ + ROOT;

    public void restore(Long id, Long ownerId) {
        jdbc.update("update content_item t set deleted_at=null from " + BATCH, ownerId,id);
    }

    public void undo(long id, long owner, Instant deletedAt) {
        if (jdbc.update("update content_item t set deleted_at=null from " + BATCH + " and i.deleted_at=?",
                owner,id,Timestamp.from(deletedAt)) == 0) throw changed();
    }

    public void purge(Long id, Long ownerId) {
        jdbc.update("delete from content_item t using " + BATCH,ownerId,id);
    }

    public List<TrashItem> list(Long ownerId) {
        if (ownerId == null) {
            return List.of();
        }
        List<TrashItem> out = new ArrayList<>();
        jdbc.query("""
                select i.id, i.kind, i.slug, i.title, i.deleted_at,
                    (select count(*) from content_item a where a.owner_id=i.owner_id
                     and a.supplement_of_id=i.id and a.id<>i.id and a.deleted_at=i.deleted_at) as extras
                from content_item i where i.owner_id=? and i.deleted_at is not null and
                """ + ROOT + " order by i.deleted_at desc",
                rs -> {
                    Instant deletedAt = rs.getTimestamp("deleted_at").toInstant();
                    long passed = Duration.between(deletedAt, Instant.now()).toDays();
                    String kind = rs.getString("kind");
                    String label;
                    try {
                        label = ContentKind.valueOf(kind).getLabel();
                    } catch (IllegalArgumentException e) {
                        label = kind;
                    }
                    out.add(new TrashItem(rs.getLong("id"), label, rs.getString("slug"),
                            rs.getString("title"), deletedAt, Math.max(KEEP_DAYS - passed, 0), rs.getInt("extras")));
                },
                ownerId);
        return out;
    }

    /** 超过保留期的彻底删掉，返回删了几条。 */
    public int purgeExpired() {
        return jdbc.update("delete from content_item where deleted_at is not null "
                + "and deleted_at < now() - interval '" + KEEP_DAYS + " days'");
    }

    /** 每天 4:30 清一次，和数据库备份错开。 */
    @Scheduled(cron = "0 30 4 * * *")
    public void purgeExpiredDaily() {
        int n = purgeExpired();
        if (n > 0) {
            org.slf4j.LoggerFactory.getLogger(TrashService.class)
                    .info("回收站清理：彻底删除 {} 条超过 {} 天的内容", n, KEEP_DAYS);
        }
    }
}
