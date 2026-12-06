package cn.bytelove.notes.service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class QuestionFigures {
    private final JdbcTemplate db;

    public QuestionFigures(JdbcTemplate db) { this.db = db; }

    public String replace(long note, int index, String encoded) {
        if (encoded.isEmpty()) {
            db.update("delete from study_question_figure where note_id=? and question_index=?", note, index);
            return null;
        }
        if (encoded.length() > 900_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        byte[] image;
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(encoded)))) {
            var reader = ImageIO.getImageReadersByFormatName("JPEG").next();
            try {
                reader.setInput(input, true, true);
                if (reader.getWidth(0) > 1800 || reader.getHeight(0) > 1800) {
                    throw new IllegalArgumentException();
                }
                var out = new ByteArrayOutputStream();
                ImageIO.write(reader.read(0), "jpeg", out);
                image = out.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "无法读取题图");
        }
        UUID revision = UUID.randomUUID();
        db.update("""
                insert into study_question_figure(note_id,question_index,revision,image) values(?,?,?,?)
                on conflict(note_id,question_index) do update set revision=excluded.revision,image=excluded.image
                """, note, index, revision, image);
        return revision.toString();
    }

    public byte[] read(long note, int index, UUID revision, Long owner) {
        return db.query("""
                select f.image from study_question_figure f join content_item n on n.id=f.note_id
                where f.note_id=? and f.question_index=? and f.revision=? and n.owner_id=? and n.deleted_at is null
                """, (rs,n) -> rs.getBytes(1), note,index,revision,owner).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    public void copy(long source, long target) {
        db.update("""
                insert into study_question_figure(note_id,question_index,revision,image)
                select ?,question_index,revision,image from study_question_figure where note_id=?
                """,target,source);
    }
}
