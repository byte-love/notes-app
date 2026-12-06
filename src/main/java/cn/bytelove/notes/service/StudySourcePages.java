package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StudySourcePages {
    private static final int MAX_BYTES = 12 * 1024 * 1024;

    public record Page(int number, String contentType, byte[] image) {
        public ResponseEntity<byte[]> response() {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .contentType(MediaType.parseMediaType(contentType)).body(image);
        }
    }

    private final JdbcTemplate db;

    public StudySourcePages(JdbcTemplate db) {
        this.db = db;
    }

    public static List<Page> fromUpload(JsonNode content) {
        var pages = new ArrayList<Page>();
        int number = 0;
        int bytes = 0;
        for (var part : content) {
            if (!"image_url".equals(part.path("type").asText())) continue;
            number++;
            String url = part.path("image_url").path("url").asText();
            int separator = url.indexOf(',');
            if (separator < 0 || !url.startsWith("data:image/")) return List.of();
            String type = switch (url.substring(0, separator)) {
                case "data:image/jpeg;base64" -> "image/jpeg";
                case "data:image/png;base64" -> "image/png";
                case "data:image/webp;base64" -> "image/webp";
                default -> throw invalid();
            };
            byte[] image;
            try {
                image = Base64.getDecoder().decode(url.substring(separator + 1));
            } catch (IllegalArgumentException invalid) {
                throw invalid();
            }
            if (!validHeader(type, image)) throw invalid();
            bytes += image.length;
            if (bytes > MAX_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "原卷照片过大，请分批上传。");
            pages.add(new Page(number, type, image));
        }
        return List.copyOf(pages);
    }

    private static boolean validHeader(String type, byte[] bytes) {
        if (bytes.length < 12) return false;
        return switch (type) {
            case "image/jpeg" -> bytes[0] == (byte) 0xFF && bytes[1] == (byte) 0xD8 && bytes[2] == (byte) 0xFF;
            case "image/png" -> bytes[0] == (byte) 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
            case "image/webp" -> bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                    && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
            default -> false;
        };
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "无法保存原卷照片，请重新拍摄或选择 JPG、PNG、WebP 图片。");
    }

    public void store(long noteId, List<Page> pages) {
        for (var page : pages) {
            db.update("insert into study_source_page(note_id,page_number,content_type,image) values (?,?,?,?)",
                    noteId, page.number(), page.contentType(), page.image());
        }
    }

    public Page read(long noteId, int number, Long owner) {
        return db.query("""
                select p.page_number, p.content_type, p.image
                from study_source_page p join content_item n on n.id=p.note_id
                where p.note_id=? and p.page_number=? and n.owner_id=? and n.deleted_at is null
                """, (rs, i) -> new Page(rs.getInt(1), rs.getString(2), rs.getBytes(3)), noteId, number, owner)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
}
