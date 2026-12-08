package cn.bytelove.notes.web;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
@ConditionalOnProperty(prefix = "notes", name = "learning-preview-enabled", havingValue = "true")
public class LearningPreviewController {
    @GetMapping("/quest/preview/learning")
    public String practice(Model model) {
        return preview(model, "quest", "知识考核样品");
    }

    @GetMapping("/explore/preview")
    public String discover(Model model) {
        return preview(model, "explore", "知识广场样品");
    }

    private String preview(Model model, String tab, String title) {
        model.addAttribute("learningPreviewPage", true);
        model.addAttribute("tabActive", tab);
        model.addAttribute("pageTitle", title);
        return "learning-preview";
    }
}
