package cn.bytelove.notes.web;

import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.ExamPhoto;
import cn.bytelove.notes.service.ExamMarkdown;
import cn.bytelove.notes.service.QuestionFigures;
import cn.bytelove.notes.service.StudySourcePages;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.http.CacheControl;
import cn.bytelove.notes.service.TagService;
import cn.bytelove.notes.service.ViewerService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class StudyCorrectionController {
    private final ContentItemRepository items;
    private final ViewerService viewers;
    private final ObjectMapper mapper;
    private final TagService tags;

    private final QuestionFigures figures;
    private final StudySourcePages sources;

    public StudyCorrectionController(ContentItemRepository items, ViewerService viewers, ObjectMapper mapper, TagService tags,
                                     QuestionFigures figures, StudySourcePages sources) {
        this.items = items;
        this.viewers = viewers;
        this.mapper = mapper;
        this.tags = tags;
        this.figures = figures;
        this.sources = sources;
    }

    public record Correction(JsonNode original, JsonNode edited, String figureData) {}

    @GetMapping("/study/source/{id}/{page}")
    public ResponseEntity<byte[]> source(@PathVariable long id, @PathVariable int page, Authentication auth) {
        return sources.read(id, page, viewers.current(auth).userId()).response();
    }

    @GetMapping("/admin/{id}/study/questions/{index}/figure/{revision}")
    public ResponseEntity<byte[]> figure(@PathVariable long id, @PathVariable int index, @PathVariable UUID revision, Authentication auth) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG)
                .body(figures.read(id, index, revision, viewers.current(auth).userId()));
    }

    @PostMapping("/admin/{id}/study/questions/{index}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void correct(@PathVariable long id, @PathVariable int index, @RequestBody Correction correction,
                        Authentication auth) throws JsonProcessingException {
        var item = items.lockOwnedNote(id, viewers.current(auth).userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        String current = ExamMarkdown.reader(item, mapper);
        if (current == null) throw new ResponseStatusException(HttpStatus.CONFLICT);
        JsonNode sheet = mapper.readTree(current);
        if (sheet.path("version").asInt() != 2 || !(sheet.get("questions") instanceof ArrayNode rows)
                || index < 0 || index >= rows.size()) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (!rows.get(index).equals(correction.original())) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (correction.edited() == null || !correction.edited().isObject())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        JsonNode original = rows.get(index);
        rows.set(index, correction.edited());
        ExamPhoto exam;
        try {
            exam = ExamPhoto.parse(sheet);
        } catch (IllegalArgumentException invalid) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, invalid.getMessage());
        }
        ObjectNode stored = mapper.valueToTree(exam);
        if (sheet.hasNonNull("legacyNote")) stored.set("legacyNote", sheet.get("legacyNote"));
        ArrayNode normalized = (ArrayNode) stored.get("questions");
        for (int i = 0; i < rows.size(); i++) {
            String revision = (i == index ? original : rows.get(i)).path("figure").asText(null);
            if (i == index && correction.figureData() != null) {
                revision = figures.replace(id, index, correction.figureData());
            }
            var row = (ObjectNode) normalized.get(i);
            if (revision != null) {
                row.put("figure", revision);
                ExamMarkdown.resolveMissingFigure(row);
            } else if (i == index && original.hasNonNull("figure") && row.path("stem").asText().contains("如图")) {
                String review = row.path("review").asText();
                row.put("review", review.isBlank() ? "缺少题图。" : review);
            }
        }
        String structured = mapper.writeValueAsString(stored);
        if (item.hasCanonicalStudySheet() || ExamMarkdown.onlyQuestions(item.getBody())) {
            item.attachStudySheet(structured);
        } else {
            String revised = ExamMarkdown.revisedBody(item.getBody(), ExamPhoto.parse(stored), index);
            item.updateLegacyStudySheet(revised, structured);
        }
        tags.retag(item.getId(), item.getTitle(), item.getBody());
    }
}
