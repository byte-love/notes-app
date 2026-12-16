package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** One turn only. The projection must match agent/knowledge/snapshot.sql, including annotations. */
public final class RagEvidence {
    private static final String SQL = """
            select n.id,n.title,n.slug,n.kind,to_jsonb(n)::text as snapshot from (
                select i.owner_id, i.id, i.updated_at, i.kind, i.slug, i.title, i.summary,
                       i.visibility, i.category_id, i.parent_id, i.body, i.study_sheet, m.doc,
                       coalesce(d.manual,d.reviewed,d.suggested) as domain,
                       array(select tag from content_tag where item_id=i.id order by tag) tags,
                       array(select label from note_personal_label
                             where item_id=i.id and owner_id=i.owner_id order by label) labels,
                       array(select jsonb_build_object('id',id,'quote',quote,'body',body)
                             from content_comment where item_id=i.id and user_id=i.owner_id
                             and entry_kind='ANNOTATION' and deleted_at is null order by id) annotations
                from content_item i left join project_meta m on m.item_id=i.id
                left join library_domain d on d.owner_id=i.owner_id and d.item_id=i.id
                where current_database()=? and i.deleted_at is null and not i.is_folder
                  and i.owner_id=? and i.id in (select jsonb_array_elements_text(?::jsonb)::bigint)
            ) n
            """;

    public record Note(String title, String slug, String kind) {}
    private final Map<Long,Note> allowed = new LinkedHashMap<>();

    public List<String> verify(JdbcTemplate jdbc, String database, long owner, JsonNode ids) {
        allowed.clear();
        if (!"notes_test".equals(database) && !"notes".equals(database)) return List.of();
        if (owner <= 0 || !ids.isArray() || ids.isEmpty() || ids.size() > 10) return List.of();
        for (var id : ids) if (!id.isIntegralNumber() || id.asLong() <= 0) return List.of();
        var snapshots = new ArrayList<String>();
        try {
            jdbc.query(SQL, rs -> {
                int remaining = 1_000_000;
                while (rs.next()) {
                    String raw = rs.getString("snapshot");
                    if (raw.length() > remaining) continue;
                    remaining -= raw.length();
                    snapshots.add(raw);
                    allowed.put(rs.getLong("id"), new Note(rs.getString("title"), rs.getString("slug"), rs.getString("kind")));
                }
                return null;
            }, database, owner, ids.toString());
            return snapshots;
        } catch (DataAccessException unavailable) {
            allowed.clear();
            return List.of();
        }
    }

    public Note get(long id) { return allowed.get(id); }
}
