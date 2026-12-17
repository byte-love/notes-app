package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.util.UriUtils;

import java.io.IOException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class NoteSemanticSearch {
    private static final int NOTE_BATCH = 8;
    private static final int CHUNK_LIMIT = 32;
    private static final int CHUNK_LENGTH = 650;
    private static final int RESULT_LIMIT = 8;
    private static final double MIN_SIMILARITY = .44;
    private static final Pattern HEADING = Pattern.compile("^#{1,6}\\h+(.+)$");
    private static final Pattern SEARCH_PREFIX = Pattern.compile(
            "^(?:(?:请你?|麻烦你?|能不能|可以|你)\\h*)?(?:(?:帮我|给我)\\h*)?"
                    + "(?:(?:看看|查查|找找|搜一下|找一下|有没有(?:什么)?|有什么|我想找|想找)\\h*){1,2}");
    private static final Pattern SEARCH_SUFFIX = Pattern.compile(
            "\\h*(?:相关的?(?:笔记|资料|内容|题目|练习)?|的(?:笔记|资料|内容|题目|练习)(?:有哪些|有什么))$");
    private static final Pattern QUERY_END = Pattern.compile("[？。！!?]+$");
    private static final String VISIBLE_CHUNKS = """
            from note_search_chunk c join content_item i on i.id = c.note_id
            where i.owner_id = ? and i.deleted_at is null and not i.is_folder
              and i.updated_at = c.source_updated_at and c.embedding_model = ?
              and (? = '' or i.kind = ?)
            """;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final String endpoint;
    private final String key;
    private final String model;
    private final int dimensions;
    private final String indexVersion;

    public NoteSemanticSearch(JdbcTemplate jdbc, PlatformTransactionManager manager, ObjectMapper mapper,
                              @Value("${notes.embeddings.url:}") String endpoint,
                              @Value("${notes.embeddings.key:}") String key,
                              @Value("${notes.embeddings.model:BAAI/bge-small-zh-v1.5}") String model,
                              @Value("${notes.embeddings.dimensions:512}") int dimensions) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(manager);
        this.mapper = mapper;
        this.endpoint = endpoint.strip();
        this.key = key;
        this.model = model;
        this.dimensions = dimensions;
        this.indexVersion = model + ":" + dimensions + ":1";
    }

    public boolean configured() {
        return !endpoint.isEmpty();
    }

    public boolean available() {
        return configured() && Boolean.TRUE.equals(
                jdbc.queryForObject("select to_regtype('vector') is not null", Boolean.class));
    }

    public record Hit(long noteId, String slug, String title, String kind, String heading, String excerpt) {
        public String path() {
            return notePath(slug, kind);
        }
    }

    public static String notePath(String slug, String kind) {
        return switch (kind) {
            case "BAGU" -> "/bagu/";
            case "INTERVIEW" -> "/interview/";
            case "ALGO" -> "/algo/";
            case "PROJECT" -> "/projects/";
            default -> "/notes/";
        } + UriUtils.encodePathSegment(slug, StandardCharsets.UTF_8);
    }

    public record SearchResult(List<Hit> hits, boolean indexing) {}
    private record Note(long id, String title, String body, OffsetDateTime updated) {}
    private record Chunk(String heading, String text) {}
    private record Ranked(long noteId, Hit hit) {}

    /** Refresh a bounded batch before searching. Older notes get indexed on subsequent searches. */
    public SearchResult search(long owner, String query, String kind) throws IOException, InterruptedException {
        String input = query.strip();
        if (input.isEmpty() || input.length() > 300) return new SearchResult(List.of(), false);
        String term = searchTerm(input);

        List<Note> notes = jdbc.query("""
                select i.id, i.title, note_body_text(i.body, i.study_sheet) as body, i.updated_at from content_item i
                where i.owner_id = ? and i.deleted_at is null and not i.is_folder
                  and (i.study_sheet is not null or trim(i.body) <> '') and (? = '' or i.kind = ?)
                  and not exists (select 1 from note_search_chunk c where c.note_id = i.id
                    and c.source_updated_at = i.updated_at and c.embedding_model = ?)
                order by i.updated_at desc, i.id desc limit ?
                """, (rs, row) -> new Note(rs.getLong(1), rs.getString(2), rs.getString(3),
                rs.getObject(4, OffsetDateTime.class)), owner, kind, kind, indexVersion, NOTE_BATCH + 1);

        for (Note note : notes.stream().limit(NOTE_BATCH).toList()) index(owner, note);

        String vector = embeddings(List.of(term), true).getFirst();
        List<Ranked> semantic = jdbc.query("""
                select id, position, slug, title, kind, heading, excerpt from (
                    select i.id, c.position, i.slug, i.title, i.kind, c.heading, c.excerpt,
                           c.embedding::vector <=> cast(? as vector) as distance
                """ + VISIBLE_CHUNKS + """
                ) ranked where distance <= ? order by distance, id, position limit 24
                """, NoteSemanticSearch::ranked, vector, owner, indexVersion, kind, kind, 1.0 - MIN_SIMILARITY);
        String pattern = "%" + term.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        List<Ranked> lexical = jdbc.query("""
                select i.id, 0, i.slug, i.title, i.kind, '',
                       substring(note_body_text(i.body, i.study_sheet) from greatest(
                           strpos(lower(note_body_text(i.body, i.study_sheet)), lower(?)) - 100, 1) for 650)
                from content_item i
                where i.owner_id = ? and i.deleted_at is null and not i.is_folder
                  and (? = '' or i.kind = ?) and (i.title ilike ? escape '!' or note_body_text(i.body, i.study_sheet) ilike ? escape '!')
                order by (i.title ilike ? escape '!') desc, i.updated_at desc, i.id desc
                limit 24
                """, NoteSemanticSearch::ranked, term, owner, kind, kind, pattern, pattern, pattern);
        return new SearchResult(fuse(semantic, lexical), notes.size() > NOTE_BATCH);
    }

    private static String searchTerm(String query) {
        String sentence = QUERY_END.matcher(query).replaceFirst("").strip();
        String withoutPrefix = SEARCH_PREFIX.matcher(sentence).replaceFirst("");
        String topic = SEARCH_SUFFIX.matcher(withoutPrefix).replaceFirst("").strip();
        return !topic.equals(sentence) && topic.codePointCount(0, topic.length()) >= 2 ? topic : query;
    }

    private static Ranked ranked(ResultSet rs, int row) throws SQLException {
        return new Ranked(rs.getLong(1),
                new Hit(rs.getLong(1), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7)));
    }

    private static List<Hit> fuse(List<Ranked> semantic, List<Ranked> lexical) {
        Map<Long, Double> scores = new LinkedHashMap<>();
        Map<Long, Hit> hits = new LinkedHashMap<>();
        for (List<Ranked> leg : List.of(lexical, semantic)) {
            var seen = new HashSet<Long>();
            for (Ranked row : leg) {
                if (!seen.add(row.noteId())) continue;
                hits.putIfAbsent(row.noteId(), row.hit());
                scores.merge(row.noteId(), 1.0 / (60 + seen.size()), Double::sum);
            }
        }
        return scores.keySet().stream().sorted(Comparator.comparingDouble(scores::get).reversed())
                .limit(RESULT_LIMIT).map(hits::get).toList();
    }

    private void index(long owner, Note note) throws IOException, InterruptedException {
        List<Chunk> sections = chunks(note.body());
        List<Chunk> chunks = sections.isEmpty() ? List.of(new Chunk("", note.title())) : sections;

        List<String> vectors = new ArrayList<>(chunks.size());
        for (int start = 0; start < chunks.size(); start += 8) {
            var input = chunks.subList(start, Math.min(chunks.size(), start + 8)).stream()
                    .map(chunk -> note.title() + "\n" + chunk.heading() + "\n" + chunk.text()).toList();
            vectors.addAll(embeddings(input, false));
        }
        transaction.executeWithoutResult(status -> {
            var current = jdbc.query("""
                    select i.updated_at from content_item i where i.id = ? and i.owner_id = ?
                    and i.deleted_at is null and not i.is_folder for update
                    """, (rs, row) -> rs.getObject(1, OffsetDateTime.class), note.id(), owner);
            if (current.isEmpty() || !current.getFirst().toInstant().equals(note.updated().toInstant())) return;
            jdbc.update("delete from note_search_chunk where note_id = ?", note.id());
            var rows = new ArrayList<Object[]>(chunks.size());
            for (int i = 0; i < chunks.size(); i++) {
                Chunk chunk = chunks.get(i);
                rows.add(new Object[]{note.id(), i, note.updated(), indexVersion, chunk.heading(), chunk.text(), vectors.get(i)});
            }
            jdbc.batchUpdate("""
                    insert into note_search_chunk
                       (note_id, position, source_updated_at, embedding_model, heading, excerpt, embedding)
                    values (?, ?, ?, ?, ?, ?, cast(cast(? as vector) as real[]))
                    """, rows);
        });
    }

    private static List<Chunk> chunks(String body) {
        var chunks = new ArrayList<Chunk>();
        String heading = "";
        var buffer = new StringBuilder();
        for (String line : body.lines().toList()) {
            var match = HEADING.matcher(line);
            if (match.matches()) {
                if (!buffer.isEmpty()) chunks.add(new Chunk(heading, buffer.toString()));
                buffer.setLength(0);
                String label = match.group(1).strip();
                heading = label.substring(0, Math.min(160, label.length()));
            } else if (!line.isBlank()) {
                int[] text = line.strip().codePoints().toArray();
                for (int start = 0; start < text.length; start += CHUNK_LENGTH) {
                    int count = Math.min(CHUNK_LENGTH, text.length - start);
                    if (!buffer.isEmpty() && buffer.length() + count + 1 > CHUNK_LENGTH) {
                        chunks.add(new Chunk(heading, buffer.toString()));
                        buffer.setLength(0);
                    }
                    if (chunks.size() >= CHUNK_LIMIT) return chunks;
                    if (!buffer.isEmpty()) buffer.append('\n');
                    buffer.append(new String(text, start, count));
                }
            }
            if (chunks.size() >= CHUNK_LIMIT) return chunks;
        }
        if (!buffer.isEmpty()) chunks.add(new Chunk(heading, buffer.toString()));
        return chunks;
    }

    private List<String> embeddings(List<String> texts, boolean query) throws IOException, InterruptedException {
        List<String> input = query && model.toLowerCase(Locale.ROOT).contains("bge-")
                ? texts.stream().map(text -> "为这个句子生成表示以用于检索相关文章：" + text).toList() : texts;
        var request = HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(12))
                .header("Content-Type", "application/json");
        if (!key.isBlank()) request.header("Authorization", "Bearer " + key);
        var response = http.send(request.POST(HttpRequest.BodyPublishers.ofString(
                mapper.writeValueAsString(Map.of("model", model, "input", input, "dimensions", dimensions)))).build(),
                HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) throw new IOException("Embedding service error");
        JsonNode rows = mapper.readTree(response.body()).path("data");
        if (!rows.isArray() || rows.size() != texts.size()) throw new IOException("Incomplete embeddings");
        var vectors = new String[rows.size()];
        for (JsonNode row : rows) {
            int index = row.path("index").asInt(-1);
            JsonNode value = row.path("embedding");
            if (index < 0 || index >= vectors.length || vectors[index] != null
                    || !value.isArray() || value.size() != dimensions) throw new IOException("Invalid embedding");
            double norm = 0;
            for (JsonNode coordinate : value) {
                double component = coordinate.asDouble(Double.NaN);
                if (!coordinate.isNumber() || !Double.isFinite(component)) throw new IOException("Invalid coordinate");
                norm += component * component;
            }
            if (norm == 0 || !Double.isFinite(norm)) throw new IOException("Invalid embedding norm");
            vectors[index] = value.toString();
        }
        return List.of(vectors);
    }
}
