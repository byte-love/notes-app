package db.migration;

import cn.bytelove.notes.service.ExamMarkdown;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/** 只清理能原样重建的正文。旧笔记的自写正文和额外题目信息继续保留。 */
public class V40__canonical_exam extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var connection = context.getConnection();
        try (var schema = connection.createStatement()) {
            schema.execute("alter table content_item drop constraint ck_content_study_sheet_pair");
        }
        var digest = MessageDigest.getInstance("SHA-256");
        try (var read = connection.createStatement();
             var notes = read.executeQuery("""
                     select id, title, body, study_sheet, study_sheet_source_hash
                     from content_item where study_sheet is not null
                     """);
             var keepQuestions = connection.prepareStatement("update content_item set body = '' where id = ?");
             var keepText = connection.prepareStatement("update content_item set study_sheet = null where id = ?")) {
            while (notes.next()) {
                String title = notes.getString("title");
                String body = notes.getString("body");
                String previousHash = HexFormat.of().formatHex(digest.digest((title + "\n" + body).getBytes(StandardCharsets.UTF_8)));
                if (!previousHash.equals(notes.getString("study_sheet_source_hash"))) {
                    keepText.setLong(1, notes.getLong("id"));
                    keepText.addBatch();
                    continue;
                }
                try {
                    if (body.equals(ExamMarkdown.project(title, notes.getString("study_sheet")))) {
                        keepQuestions.setLong(1, notes.getLong("id"));
                        keepQuestions.addBatch();
                    }
                } catch (IllegalArgumentException | IllegalStateException | ClassCastException unreadable) {
                    keepText.setLong(1, notes.getLong("id"));
                    keepText.addBatch();
                }
            }
            keepQuestions.executeBatch();
            keepText.executeBatch();
        }
        try (var schema = connection.createStatement()) {
            schema.execute("alter table content_item drop column study_sheet_source_hash");
        }
    }
}
