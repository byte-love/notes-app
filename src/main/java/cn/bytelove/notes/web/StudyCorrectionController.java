package cn.bytelove.notes.web;

import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.ExamPhoto;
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

    public StudyCorrectionController(ContentItemRepository items, ViewerService viewers, ObjectMapper mapper, TagService tags) {
        this.items = items;
        this.viewers = viewers;
        this.mapper = mapper;
        this.tags = tags;
    }

    public record Correction(JsonNode original, JsonNode edited) {}

    @PostMapping("/admin/{id}/study/questions/{index}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void correct(@PathVariable long id, @PathVariable int index, @RequestBody Correction correction,
                        Authentication auth) throws JsonProcessingException {
        var item = items.lockOwnedNote(id, viewers.current(auth).userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        String current = item.currentStudySheet();
        if (current == null) throw new ResponseStatusException(HttpStatus.CONFLICT);
        JsonNode sheet = mapper.readTree(current);
        if (sheet.path("version").asInt() != 2 || !(sheet.get("questions") instanceof ArrayNode rows)
                || index < 0 || index >= rows.size()) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (!rows.get(index).equals(correction.original())) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (correction.edited() == null || !correction.edited().isObject())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        rows.set(index, correction.edited());
        ExamPhoto exam;
        try {
            exam = ExamPhoto.parse(sheet);
        } catch (IllegalArgumentException invalid) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, invalid.getMessage());
        }
        item.setBody(exam.markdown());
        item.attachStudySheet(mapper.writeValueAsString(exam));
        tags.retag(item.getId(), item.getTitle(), item.getBody());
    }
}
