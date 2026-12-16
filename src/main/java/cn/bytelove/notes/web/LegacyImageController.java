package cn.bytelove.notes.web;

import cn.bytelove.notes.service.ViewerService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/** Only the administrator-provisioned copies are served. Markdown cannot grant access. */
@RestController
public class LegacyImageController {
    private record Entry(long owner, long note, Path file) {}
    private final Map<String, Entry> files = new HashMap<>();
    private final JdbcTemplate jdbc;
    private final ViewerService viewers;

    public LegacyImageController(JdbcTemplate jdbc, ViewerService viewers,
                                 @Value("${notes.legacy-images:}") String directory) throws IOException {
        this.jdbc = jdbc;
        this.viewers = viewers;
        if (directory.isBlank()) return;
        Path root = Path.of(directory).toRealPath();
        for (String line : Files.readAllLines(root.resolve("owners.tsv"))) {
            String[] row = line.split("\t");
            if (row.length != 4 || !row[3].matches("(redis|mysql|java-ch7)/[0-9]{2}(-clean)?\\.(png|gif|webp)"))
                throw new IOException("Invalid legacy image manifest");
            Path file = root.resolve(row[3]);
            Entry entry = new Entry(Long.parseLong(row[0]), Long.parseLong(row[1]), file);
            if (!file.equals(file.toRealPath()) || files.putIfAbsent(row[3], entry) != null)
                throw new IOException("Invalid legacy image mapping");
        }
    }

    @GetMapping("/media/{collection:redis|mysql|java-ch7}/{name}")
    public ResponseEntity<Resource> read(@PathVariable String collection, @PathVariable String name,
                                         Authentication auth) {
        return read(collection, name, viewers.current(auth));
    }

    ResponseEntity<Resource> read(String collection, String name,
                                  cn.bytelove.notes.service.VisibilityService.Viewer viewer) {
        String relative = collection + "/" + name;
        Entry entry = files.get(relative);
        if (entry == null || !viewer.authenticated() || !Files.isRegularFile(entry.file, LinkOption.NOFOLLOW_LINKS)
                || !Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from content_item where id=? and owner_id=?
                  and deleted_at is null and copied_from_id is null and not is_folder
                  and strpos(body, ?) > 0
                  and (owner_id=? or ? or (recommended and visibility in ('PUBLIC','MEMBER'))))
                """, Boolean.class, entry.note, entry.owner, "](/app/media/" + relative + ")",
                viewer.userId(), viewer.admin()))) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
        MediaType type = name.endsWith(".webp") ? MediaType.valueOf("image/webp")
                : name.endsWith(".gif") ? MediaType.IMAGE_GIF : MediaType.IMAGE_PNG;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(type)
                .body(new FileSystemResource(entry.file));
    }
}
