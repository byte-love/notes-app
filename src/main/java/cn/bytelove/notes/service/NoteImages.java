package cn.bytelove.notes.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class NoteImages {
    private static final Map<String, MediaType> TYPES = Map.of(
            "png", MediaType.IMAGE_PNG, "jpg", MediaType.IMAGE_JPEG, "jpeg", MediaType.IMAGE_JPEG,
            "gif", MediaType.IMAGE_GIF, "webp", MediaType.valueOf("image/webp"));
    private static final Pattern FILENAME = Pattern.compile("[a-f0-9]{16,32}\\.(?:png|jpe?g|gif|webp)");
    private static final String READ = """
            select a.image_bytes
              from note_image a
             where a.filename = ? and (a.owner_id = ? or (
                 select bool_and(i.recommended and
                            (i.visibility = 'PUBLIC' or (i.visibility = 'MEMBER' and ?)))
                   from note_image_sources ref join content_item i on ref.item_id = i.id
                  where ref.filenames @> array[a.filename] and i.owner_id = a.owner_id
                    and i.deleted_at is null and i.copied_from_id is null
             ))
            """;
    private final JdbcTemplate jdbc;
    private final Path legacyDirectory;

    public NoteImages(JdbcTemplate jdbc, @Value("${notes.media-dir:/srv/data/uploads/media}") String mediaDir) {
        this.jdbc = jdbc;
        this.legacyDirectory = Path.of(mediaDir, "notes");
    }

    public String store(Long owner, MultipartFile file) throws IOException {
        if (owner == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (file == null || file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到文件");
        if (file.getSize() > 8L * 1024 * 1024)
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "图片超过 8MB");
        String original = file.getOriginalFilename();
        int dot = original == null ? -1 : original.lastIndexOf('.');
        String extension = dot < 0 ? "" : original.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!TYPES.containsKey(extension))
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "只收 png / jpg / gif / webp");
        String name = UUID.randomUUID().toString().replace("-", "") + "." + extension;
        jdbc.update("insert into note_image(filename, owner_id, image_bytes) values (?, ?, ?)",
                name, owner, file.getBytes());
        return "/media/notes/" + name;
    }

    public record Image(Resource data, MediaType type) {}

    public Image read(String name, Long viewer) {
        if (!FILENAME.matcher(name).matches()) return null;
        return jdbc.query(READ, rs -> {
            if (!rs.next()) return null;
            byte[] data = rs.getBytes(1);
            MediaType type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
            if (data != null) return new Image(new ByteArrayResource(data), type);
            Path path = legacyDirectory.resolve(name);
            if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) return null;
            return new Image(new FileSystemResource(path), type);
        }, name, viewer, viewer != null);
    }
}
