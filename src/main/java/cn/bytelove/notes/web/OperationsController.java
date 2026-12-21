package cn.bytelove.notes.web;

import cn.bytelove.notes.service.ActivityService;
import cn.bytelove.notes.service.OperationsReport;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Controller
public class OperationsController {
    private final ActivityService activity;
    private final OperationsReport report;

    public OperationsController(ActivityService activity, OperationsReport report) {
        this.activity = activity;
        this.report = report;
    }

    @GetMapping("/admin/operations")
    public String dashboard(Authentication auth, @RequestParam(defaultValue="30") int days,
                            Model model, HttpServletResponse response) {
        if (!activity.allowed(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (days != 7 && days != 30 && days != 90) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        response.setHeader("Cache-Control","private, no-store");
        response.setHeader("Referrer-Policy","no-referrer");
        model.addAttribute("tabActive","operations");
        model.addAttribute("periods",java.util.List.of(7,30,90));
        model.addAttribute("report",report.summary(days));
        return "admin/operations";
    }

    @PostMapping("/activity/pulse")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void pulse(@RequestParam String account, Authentication auth) {
        if (auth == null || !auth.getName().equals(account)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        activity.record(auth, ActivityService.Event.VISIT);
    }
}
