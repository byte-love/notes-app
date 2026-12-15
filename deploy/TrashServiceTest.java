package cn.bytelove.notes.service;

import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.web.server.ResponseStatusException;

/** 只连接本机临时 PostgreSQL。独立连接只查询临时表，不使用应用库表。 */
public class TrashServiceTest {
    public static void main(String[] args) {
        int port = Integer.parseInt(System.getenv("PGPORT"));
        var db = new SingleConnectionDataSource("jdbc:postgresql://127.0.0.1:" + port + "/postgres",
                System.getenv("PGUSER"), System.getenv("PGPASSWORD"), true);
        try {
            var jdbc = new JdbcTemplate(db);
            jdbc.execute("set search_path to pg_temp");
            jdbc.execute("""
                    create temporary table content_item(
                      id bigint primary key, owner_id bigint, kind text default 'NOTE', title text, slug text,
                      parent_id bigint, supplement_of_id bigint references content_item(id),
                      is_folder boolean default false, updated_at timestamptz default '2026-01-01T00:00:00Z',
                      deleted_at timestamptz)
                    """);
            jdbc.update("""
                    insert into content_item(id, owner_id, parent_id, supplement_of_id, is_folder) values
                    (1,1,null,null,false),(2,1,null,1,false),(3,1,null,1,false),(4,2,null,null,false),
                    (5,1,null,null,true),(6,1,5,null,false),(7,1,null,null,false),(8,1,7,null,false)
                    """);
            var trash = new TrashService(jdbc);
            var version = Instant.parse("2026-01-01T00:00:00Z");
            for (long id : List.of(1L,2L,4L,5L,7L))
                conflict(() -> trash.moveFromList(id,1,version,List.of()));
            conflict(() -> trash.moveFromList(1,1,version,List.of(2L)));
            conflict(() -> trash.moveFromList(6,1,version.plusSeconds(1),List.of()));
            check(trash.list(1L).isEmpty());
            var time = trash.moveFromList(1,1,version,List.of(3L,2L));
            check(trash.list(1L).size()==1 && trash.list(1L).getFirst().extras()==2);
            conflict(() -> trash.undo(1,2,time));
            conflict(() -> trash.undo(1,1,time.minusSeconds(1)));
            trash.restore(2L,1L);
            check(trash.list(1L).getFirst().extras()==2);
            trash.undo(1,1,time);
            check(trash.list(1L).isEmpty());
            trash.moveFromList(1,1,version,List.of(2L,3L));
            trash.restore(1L,1L);
            check(trash.list(1L).isEmpty());
            trash.moveFromList(1,1,version,List.of(2L,3L));
            trash.purge(1L,1L);
            check(jdbc.queryForList("select id from content_item order by id",Long.class)
                    .equals(List.of(4L,5L,6L,7L,8L)));
            System.out.println("PASS shelf trash, group restore, stale undo, ownership and grouped purge");
        } finally {
            db.destroy();
        }
    }

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }
    private static void conflict(Runnable action) {
        try { action.run(); } catch (ResponseStatusException ex) {
            check(ex.getStatusCode().value()==409);
            return;
        }
        throw new AssertionError("Expected 409");
    }
}
