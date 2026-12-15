package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.CategoryService;
import cn.bytelove.notes.service.TagService;
import cn.bytelove.notes.service.SupplementService;
import cn.bytelove.notes.domain.NoteCategory;
import cn.bytelove.notes.service.ViewerService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.ui.Model;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;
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
    private final SupplementService supplements;

    public NoteWriterController(ViewerService viewers, ContentItemRepository items, CategoryService categories, TagService tags, SupplementService supplements) {
        this.viewers = viewers;
        this.items = items;
        this.categories = categories;
        this.tags = tags;
        this.supplements = supplements;
    }

    @GetMapping("/write")
    public String editor(@RequestParam(defaultValue = "NOTE") ContentKind kind,
                         @RequestParam(required = false) String category, Authentication auth, Model model) {
        Long owner = viewers.current(auth).userId();
        if (owner != null) {
            model.addAttribute("choices", categories.of(owner));
            if (category == null || category.isBlank()) {
                category = categories.writerDefault(owner, kind).map(NoteCategory::getSlug).orElse(CategoryService.UNCATEGORIZED);
            } else if (!CategoryService.UNCATEGORIZED.equals(category) && categories.find(owner, category).isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND);
            }
        }
        model.addAttribute("kind", kind);
        model.addAttribute("category", category);
        return "write-note";
    }

    @PostMapping("/admin/write")
    @Transactional
    public String save(@RequestParam ContentKind kind, @RequestParam(required = false) String category,
                       @RequestParam String title, @RequestParam String body,
                       @RequestParam(defaultValue = "") String supplementTitle, @RequestParam(defaultValue = "") String supplementBody,
                       Authentication auth, Model model, RedirectAttributes redirect) {
        Long owner = viewers.current(auth).userId();
        if (owner == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String error = null;
        if (title.isBlank() || title.strip().length() > 200 || body.isBlank() || body.length() > 200000) {
            error = "请填写标题和正文，标题最多 200 字，正文最多 20 万字。";
        } else if ((!supplementTitle.isBlank() && supplementBody.isBlank()) || supplementTitle.length() > 200 || supplementBody.length() > 200000) {
            error = "请填写卡片内容，卡片标题最多 200 字，内容最多 20 万字。";
        }
        if (error != null) {
            model.addAttribute("error", error);
            model.addAttribute("supplementTitle", supplementTitle);
            model.addAttribute("supplementBody", supplementBody);
            model.addAttribute("title", title);
            model.addAttribute("body", body);
            return editor(kind, category, auth, model);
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
        if (!supplementBody.isBlank()) supplements.save(item, supplementTitle, supplementBody);
        String shelf = categories.of(owner).stream().filter(c -> c.getId().equals(item.getCategoryId()))
                .map(c -> c.getSlug()).findFirst().orElse(CategoryService.UNCATEGORIZED);
        redirect.addFlashAttribute("savedNoteSlug", item.getSlug());
        return "redirect:/c/" + shelf + "/" + item.getSlug();
    }
}
