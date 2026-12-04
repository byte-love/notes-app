package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.service.InterviewOnboarding;
import cn.bytelove.notes.service.MarkdownRenderer;
import cn.bytelove.notes.service.QuestDeckService;
import cn.bytelove.notes.service.QuestService;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Fixed exercise data for the ordinary site templates. Exercises have no persistence. */
@Controller
@RequestMapping("/guide/practice")
public class GuidePracticeController {
    private final QuestDeckService decks;
    private final MarkdownRenderer markdown;
    public GuidePracticeController(QuestDeckService decks, MarkdownRenderer markdown) {
        this.decks = decks;
        this.markdown = markdown;
    }

    public record Note(long id, long ownerId, String slug, String title, String summary,
                       ContentKind kind, int rating, LocalDateTime updatedAt) {}
    private static final Note NOTE = new Note(-11, -1, "guide-session", InterviewOnboarding.TITLE,
            InterviewOnboarding.SUMMARY, ContentKind.NOTE, 1, LocalDateTime.of(2026,12,3,0,0));
    private static final Note GROUP = new Note(-12, -1, "guide-web", "网络与 Web",
            "登录认证与会话管理", ContentKind.NOTE, 1, NOTE.updatedAt());

    @GetMapping("/{lesson:ai|plaza|quiz}")
    public String lesson(@PathVariable String lesson, Model m) {
        m.addAttribute("lesson", lesson);
        if ("ai".equals(lesson)) m.addAttribute("sampleSheet", SAMPLE_SHEET);
        m.addAttribute("kind", ContentKind.NOTE);
        m.addAttribute("hasDirectory", false);
        m.addAttribute("mineTabsOwned", true);
        m.addAttribute("mineTabs", List.of());
        m.addAttribute("tabActive", "guide");
        m.addAttribute("pageTitle", "功能练习");
        m.addAttribute("item", NOTE);
        m.addAttribute("basePath", "lesson");
        m.addAttribute("lockedIds", Set.of());
        if (lesson.equals("plaza")) {
            m.addAttribute("html", markdown.toHtml(InterviewOnboarding.BODY));
            m.addAttribute("previews", Map.of(NOTE.id(), NOTE.summary()));
            m.addAttribute("root", GROUP);
            m.addAttribute("items", List.of(NOTE));
            m.addAttribute("kinds", ContentKind.values());
            m.addAttribute("kindLabel", "笔记");
            m.addAttribute("viewerId", 0L);
            m.addAttribute("joinedIds", Set.of());
            m.addAttribute("hasAny", true);
            m.addAttribute("sections", List.of(Map.of("kind", ContentKind.NOTE, "label", "笔记",
                    "cards", List.of(Map.of("item", GROUP, "count", 1, "previewTitles", List.of(NOTE.title()))))));
        }
        if (lesson.equals("quiz")) {
            var deck = decks.build(InterviewOnboarding.BODY);
            var chapter = new QuestService.Chapter("guide-web", GROUP.title(), List.of(
                    new QuestService.Item(NOTE.id(), NOTE.slug(), NOTE.title(), 1, deck.mode(), false)),1,0);
            m.addAttribute("chapters", List.of(chapter));
            m.addAttribute("exampleChapter", chapter);
            m.addAttribute("chapterTitle", chapter.title());
            m.addAttribute("deck", deck);
            m.addAttribute("progress", Map.of("clears", 0));
            m.addAttribute("starterExercise", false);
            m.addAttribute("interviewStarter", false);
            m.addAttribute("point", new QuestService.Point(0,1,0,100,0,false));
            m.addAttribute("totalPassed", 0);
            m.addAttribute("totalItems", 1);
        }
        return "guide-practice";
    }

    private static final String SAMPLE_SHEET = """
                {"version":2,"title":"数学练习 · 分数与方程","questions":[
                  {"number":"1","topic":"分数加法","stem":"计算 1/2 + 1/3。","steps":["通分为 3/6 + 2/6。"],"answer":"5/6","concepts":["通分"],"review":""},
                  {"number":"2","topic":"解方程","stem":"x + 1/2 = 5/6，求 x。","steps":["两边减去 1/2。","通分后相减。"],"answer":"x = 1/3","concepts":["等式性质","通分"],"review":""},
                  {"number":"3","topic":"缺失条件","stem":"已知 y + [污损] = 4，求 y。","steps":[],"answer":"","concepts":[],"review":"加数不清晰，请核对原卷。"}]}
                """;

    @GetMapping("/sheet")
    public String sheet(Model m, jakarta.servlet.http.HttpServletResponse response) {
        // Only the fixed sample reader is embedded in the practice page.
        response.setHeader("X-Frame-Options", "SAMEORIGIN");
        response.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
        m.addAttribute("guideReader", true);
        m.addAttribute("item", Map.of("title", "数学练习 · 分数与方程"));
        m.addAttribute("basePath", "ai");
        m.addAttribute("studyLink", "ai");
        m.addAttribute("studySheet", SAMPLE_SHEET);
        return "study-sheet";
    }

    @PostMapping("/check")
    @ResponseBody
    public Map<String,Object> check(@RequestBody QuestController.CheckBody input) {
        var answers = decks.build(InterviewOnboarding.BODY).answers();
        if (input.answers() == null || input.answers().size() != answers.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var marks = new java.util.ArrayList<Boolean>();
        for (int i = 0; i < answers.size(); i++) marks.add(decks.matches(answers.get(i), input.answers().get(i)));
        long count = marks.stream().filter(Boolean::booleanValue).count();
        return Map.of("answers", answers, "marks", marks, "accuracy", Math.round(100d * count / answers.size()),
                "passed", count == answers.size(), "xp", 0);
    }
}
