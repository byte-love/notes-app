package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.InterviewOnboarding;
import cn.bytelove.notes.service.MarkdownRenderer;
import cn.bytelove.notes.service.NoteReview;
import cn.bytelove.notes.service.LearningCatalog;
import cn.bytelove.notes.service.PracticeMath;
import cn.bytelove.notes.service.QuestDeckService;
import cn.bytelove.notes.service.QuestService;
import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.service.VisibilityService.Viewer;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 学习中心：章节进度 + 一题一关（读 → 背 → 考）。
 * <p>
 * 只考自己空间里的内容，游客没有入口（八股是 MEMBER 可见，本来就进不来）。
 */
@Controller
@RequestMapping("/quest")
public class QuestController {

    private final QuestService quests;
    private final QuestDeckService decks;
    private final ContentItemRepository items;
    private final ViewerService viewers;
    private final MarkdownRenderer markdown;
    private final LearningCatalog catalog;

    public QuestController(QuestService quests, QuestDeckService decks, ContentItemRepository items,
                           ViewerService viewers, MarkdownRenderer markdown, LearningCatalog catalog) {
        this.quests = quests;
        this.decks = decks;
        this.items = items;
        this.viewers = viewers;
        this.markdown = markdown;
        this.catalog = catalog;
    }

    @GetMapping
    public String index(@RequestParam(name = "chapter", required = false) String chapter,
                        @RequestParam(required = false) String tab, @RequestParam(required = false) String note,
                        @RequestParam(required = false) String scope, @RequestParam(defaultValue = "0") int question, Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (!viewer.authenticated()) {
            model.addAttribute("tabActive", "quest");
            return "quest-guest";
        }
        boolean chapterTab = chapter != null || "chapters".equals(tab);
        boolean aiTab = !chapterTab && "ai".equals(tab);
        boolean drillTab = !chapterTab && "drill".equals(tab);
        model.addAttribute("drillTab", drillTab);
        model.addAttribute("chapterTab", chapterTab);
        model.addAttribute("aiTab", aiTab);
        model.addAttribute("tabActive", "quest");
        model.addAttribute("pageTitle", "学习中心");
        if (!chapterTab) {
            var choices = catalog.list(viewer.userId(), drillTab);
            model.addAttribute("reviewNotes", choices);
            if (drillTab && scope != null && !scope.isBlank()) {
                var scoped = choices.stream().filter(choice -> choice.within(scope)).toList();
                if (scoped.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
                var path = scoped.getFirst().path();
                int depth = 0;
                while (!path.get(depth).key().equals(scope)) depth++;
                model.addAttribute("selectedScope", scope);
                model.addAttribute("selectedTitle", path.get(depth).name() + " · " + scoped.size() + " 篇");
                model.addAttribute("sampleSize", Math.min(LearningCatalog.SAMPLE, scoped.size()));
            } else if (note != null && !note.isBlank()) {
                var selected = choices.stream().filter(i -> i.slug().equals(note)).findFirst();
                if (selected.isEmpty()) {
                    items.findByOwnerIdAndSlug(viewer.userId(), note).filter(i -> !i.isFolder())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
                    model.addAttribute("unavailableNote", true);
                } else {
                    model.addAttribute("selectedNote", note);
                    model.addAttribute("selectedTitle", selected.get().title());
                    if (!drillTab && !aiTab) {
                        var item = items.findByOwnerIdAndSlug(viewer.userId(), note)
                                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
                        var review = catalog.review(viewer.userId(), item);
                        if (review != null) prepareSelfPractice(model, review, question);
                        else model.addAttribute("unavailableNote", true);
                    }
                }
            }
            if (drillTab) model.addAttribute("recentNotes", choices.stream().limit(3).toList());
            return "quest";
        }
        List<QuestService.Chapter> chapters = quests.chapters(viewer.userId());

        QuestService.Chapter current = null;
        if (chapter != null && !chapter.isBlank()) {
            for (QuestService.Chapter c : chapters) {
                if (chapter.equals(c.slug())) {
                    current = c;
                    break;
                }
            }
        }

        int total = 0;
        int passed = 0;
        for (QuestService.Chapter c : chapters) {
            total += c.total();
            passed += c.passed();
        }

        model.addAttribute("point", quests.point(viewer.userId()));
        model.addAttribute("chapters", chapters);
        model.addAttribute("current", current);
        model.addAttribute("totalItems", total);
        model.addAttribute("totalPassed", passed);
        return "quest";
    }

    @GetMapping("/preview/learning")
    public String retiredPracticePreview() {
        return "redirect:/quest";
    }

    @GetMapping("/picker/matches")
    @ResponseBody
    public org.springframework.http.ResponseEntity<List<String>> search(@RequestParam String q, Authentication auth) {
        var viewer = viewers.current(auth);
        if (!viewer.authenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return org.springframework.http.ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore())
                .body(catalog.search(viewer.userId(),q));
    }

    private void prepareSelfPractice(Model model, NoteReview review, int index) {
        int active = Math.clamp(index, 0, review.questions().size() - 1);
        NoteReview.Question question = review.question(active);
        String answer = question.answer();
        List<String> parts = new ArrayList<>(question.steps());
        if (!answer.isBlank()) {
            // Keep fenced code and display math intact when rendering a long note.
            if (answer.contains("```") || answer.contains("$$") || answer.contains("\\[")) {
                parts.add(answer);
            } else {
                parts.addAll(List.of(answer.split("\\R\\h*\\R", 16)));
            }
        }
        model.addAttribute("selfReview", review);
        model.addAttribute("selfIndex", active);
        model.addAttribute("selfQuestion", question);
        model.addAttribute("selfStem", PracticeMath.render(question.stem(), markdown));
        model.addAttribute("selfAnswers", parts.stream().map(part -> PracticeMath.render(part, markdown)).toList());
    }

    @GetMapping("/{slug}")
    public String level(@PathVariable String slug, Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = owned(viewer, slug);
        QuestDeckService.Deck deck = decks.build(item.getBody());

        QuestService.ChapterLink chapter = deck.playable() ? quests.chapterOf(viewer.userId(), item.getId()) : null;
        String chapterSlug = chapter == null ? null : chapter.slug();
        String chapterTitle = chapter == null ? null : chapter.title();

        model.addAttribute("item", item);
        model.addAttribute("deck", deck);
        boolean starter = InterviewOnboarding.isStarterNote(item);
        model.addAttribute("interviewStarter", starter);
        model.addAttribute("starterExercise", starter && InterviewOnboarding.BODY.equals(item.getBody())
                && deck.answers().equals(List.of("服务端", "验证签名")));
        model.addAttribute("html", decks.readingHtml(deck, markdown));
        model.addAttribute("progress", quests.progressOf(viewer.userId(), item.getId()));
        model.addAttribute("point", quests.point(viewer.userId()));
        model.addAttribute("chapterSlug", chapterSlug);
        model.addAttribute("chapterTitle", chapterTitle);
        model.addAttribute("tabActive", "quest");
        model.addAttribute("pageTitle", item.getTitle());
        return "quest-item";
    }

    /** 提交一次作答。答案以服务端现算的为准，前端传回来的只是用户填的内容。 */
    @PostMapping("/{slug}/check")
    @ResponseBody
    public Map<String, Object> check(@PathVariable String slug, @RequestBody CheckBody body,
                                     Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = owned(viewer, slug);
        QuestDeckService.Deck deck = decks.build(item.getBody());

        QuestService.CheckResult result;
        int hint = 0;
        if (!deck.answers().isEmpty()) {
            List<String> given = body == null || body.answers() == null ? List.of() : body.answers();
            result = quests.checkCloze(viewer.userId(), item, given, deck);
        } else {
            hint = body == null || body.hint() == null ? 0 : Math.max(0, Math.min(100, body.hint()));
            result = quests.checkRecall(viewer.userId(), item, body == null ? null : body.self(), hint);
        }

        QuestService.Point point = quests.point(viewer.userId());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accuracy", Math.round(result.accuracy() * 100));
        out.put("passed", result.passed());
        out.put("firstClear", result.firstClear());
        out.put("xp", result.xpGained());
        out.put("marks", result.marks());
        out.put("answers", deck.answers());
        out.put("hint", hint);
        out.put("xpTotal", point.xp());
        out.put("level", point.level());
        return out;
    }

    private ContentItem owned(Viewer viewer, String slug) {
        if (viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return items.findByOwnerIdAndSlug(viewer.userId(), slug)
                .filter(i -> i.getKind() == ContentKind.BAGU)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    public record CheckBody(List<String> answers, String self, Integer hint) {
    }

    /** 关卡列表里的「下一个没过的」：进页面时给个入口，省得自己找。 */
    public static List<QuestService.Item> pending(List<QuestService.Chapter> chapters) {
        List<QuestService.Item> out = new ArrayList<>();
        for (QuestService.Chapter c : chapters) {
            for (QuestService.Item i : c.items()) {
                if (!i.passed()) {
                    out.add(i);
                }
            }
        }
        return out;
    }
}
