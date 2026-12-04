package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.CategoryService;
import cn.bytelove.notes.service.TagService;
import cn.bytelove.notes.service.ViewerService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Controller
public class NoteWriterController {
    private final ViewerService viewers;
    private final ContentItemRepository items;
    private final CategoryService categories;
    private final TagService tags;

    public NoteWriterController(ViewerService viewers, ContentItemRepository items, CategoryService categories, TagService tags) {
        this.viewers = viewers;
        this.items = items;
        this.categories = categories;
        this.tags = tags;
    }

    @GetMapping("/write")
    public String editor(@RequestParam(defaultValue = "NOTE") ContentKind kind,
                         @RequestParam(required = false) String category, Model model) {
        model.addAttribute("kind", kind);
        model.addAttribute("category", category);
        return "write-note";
    }

    @PostMapping("/admin/write")
    @Transactional
    public String save(@RequestParam ContentKind kind, @RequestParam(required = false) String category,
                       @RequestParam String title, @RequestParam String body, Authentication auth, Model model) {
        Long owner = viewers.current(auth).userId();
        if (owner == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (title.isBlank() || title.strip().length() > 200 || body.isBlank() || body.length() > 200000) {
            model.addAttribute("error", "请填写标题和正文，标题最多 200 字，正文最多 20 万字。");
            model.addAttribute("title", title);
            model.addAttribute("body", body);
            return editor(kind, category, model);
        }
        var item = new ContentItem(owner, kind, "note-" + UUID.randomUUID(), title.strip(), null, body, Visibility.PRIVATE);
        if (category == null || category.isBlank()) {
            categories.attachDefault(item);
        } else if (!CategoryService.UNCATEGORIZED.equals(category)) {
            var dest = categories.find(owner, category).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
            item.setKind(dest.getKind());
            item.setCategoryId(dest.getId());
        }
        items.save(item);
        tags.retag(item.getId(), item.getTitle(), item.getBody());
        String shelf = categories.of(owner).stream().filter(c -> c.getId().equals(item.getCategoryId()))
                .map(c -> c.getSlug()).findFirst().orElse(CategoryService.UNCATEGORIZED);
        return "redirect:/c/" + shelf + "/" + item.getSlug();
    }
}
