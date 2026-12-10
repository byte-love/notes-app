package db.migration;

import cn.bytelove.notes.service.ExamMarkdown;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

public class V42__preserve_legacy_exam_introduction extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var mapper = new ObjectMapper();
        var connection = context.getConnection();
        try (var read = connection.createStatement();
             var rows = read.executeQuery("""
                     select id, title, body, study_sheet from content_item
                     where study_sheet is not null and body <> ''
                     """);
             var update = connection.prepareStatement("update content_item set body = '', study_sheet = ? where id = ?")) {
            while (rows.next()) {
                String body = rows.getString("body");
                String sheet = rows.getString("study_sheet");
                String projected;
                try {
                    projected = ExamMarkdown.project(rows.getString("title"), sheet);
                } catch (IllegalStateException | IllegalArgumentException | ClassCastException invalid) {
                    continue;
                }
                if (!body.equals(projected)) {
                    // 一行占位说明独立于题目，保留在同一结构化文档的说明字段中。
                    if (body.length() > 24 || !body.matches("[\\p{IsHan}，。！？、\\h]+")) continue;
                    var document = (ObjectNode) mapper.readTree(sheet);
                    if (document.hasNonNull("legacyNote")) continue;
                    document.put("legacyNote", body);
                    sheet = mapper.writeValueAsString(document);
                }
                update.setString(1, sheet);
                update.setLong(2, rows.getLong("id"));
                update.addBatch();
            }
            update.executeBatch();
        }
        try (var schema = connection.createStatement()) {
            schema.execute("""
                    create or replace function note_body_text(body text, sheet text) returns text
                    language sql immutable parallel safe as $$
                        select case when body <> '' or sheet is null then body else concat_ws(E'\\n\\n',
                            nullif(sheet::jsonb->>'legacyNote', ''), (
                                select string_agg(concat_ws(E'\\n', q->>'topic', q->>'stem', q->>'options',
                                             q->>'steps', q->>'answer', q->>'concepts', q->>'studentWork', q->>'review'),
                                                  E'\\n\\n' order by position)
                                from jsonb_array_elements(sheet::jsonb->'questions') with ordinality as questions(q, position)
                            )) end
                    $$
                    """);
        }
    }
}
