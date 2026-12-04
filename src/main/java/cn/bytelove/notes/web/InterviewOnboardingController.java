package cn.bytelove.notes.web;

import cn.bytelove.notes.service.InterviewOnboarding;
import cn.bytelove.notes.service.MarkdownRenderer;
import cn.bytelove.notes.service.ViewerService;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

@Controller
public class InterviewOnboardingController {
    private final InterviewOnboarding onboarding;
    private final MarkdownRenderer markdown;
    private final ViewerService viewers;

    public InterviewOnboardingController(InterviewOnboarding onboarding, MarkdownRenderer markdown, ViewerService viewers) {
        this.onboarding = onboarding;
        this.markdown = markdown;
        this.viewers = viewers;
    }

    @GetMapping("/interview-start")
    public String sample(Model model) {
        model.addAttribute("sampleTitle", InterviewOnboarding.TITLE);
        model.addAttribute("sampleHtml", markdown.toHtml(InterviewOnboarding.BODY));
        return "interview-start";
    }

    @PostMapping("/interview-start/save")
    public String save(Authentication auth, RedirectAttributes redirect) {
        Long userId = viewers.current(auth).userId();
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        try {
            return "redirect:/bagu/" + onboarding.saveFor(userId);
        } catch (DataAccessException ex) {
            redirect.addFlashAttribute("saveError", "暂时无法保存这篇笔记，请重试。");
            return "redirect:/interview-start";
        }
    }
}
