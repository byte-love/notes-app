package cn.bytelove.notes.web;

import cn.bytelove.notes.service.ActivityService;
import cn.bytelove.notes.service.ActivityService.Event;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Only completed MVC actions. Never record the actual URI, query or request body. */
@Component
public class ActivityTracking implements HandlerInterceptor, WebMvcConfigurer {
    private final ActivityService activity;

    public ActivityTracking(ActivityService activity) {
        this.activity = activity;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    @Override
    public void postHandle(HttpServletRequest request, HttpServletResponse response, Object handler, ModelAndView model) {
        if (!(handler instanceof HandlerMethod action) || response.getStatus()/100 != 2
                || !(request.getUserPrincipal() instanceof Authentication)
                || "HEAD".equals(request.getMethod())
                || "prefetch".equalsIgnoreCase(request.getHeader("Purpose"))
                || String.valueOf(request.getHeader("Sec-Purpose")).contains("prefetch")) return;
        String view = model == null ? null : model.getViewName();
        if ("GET".equals(request.getMethod()) && view != null && !view.contains(":")
                && !"error".equals(view) && !"login".equals(view) && !"register".equals(view)) {
            request.setAttribute("activity.event", switch (view) {
                case "detail", "project", "study-sheet" -> Event.READ;
                case "quest", "quest-item" -> Event.LEARNING;
                default -> Event.VISIT;
            });
            return;
        }
        Class<?> type = action.getBeanType();
        String method = action.getMethod().getName();
        if ((type == NoteExportController.class && method.equals("export"))
                || (type == NoteArchiveController.class && method.equals("download"))) {
            request.setAttribute("activity.event", Event.EXPORT);
        } else if (type == VoiceController.class && method.equals("finish")) {
            request.setAttribute("activity.event", Event.DICTATION);
        } else if (type == AgentController.class && (method.equals("chat") ||
                (method.equals("stream") && Boolean.TRUE.equals(request.getAttribute("activity.done"))))) {
            request.setAttribute("activity.event", Event.CHAT);
        } else if (type == StudyController.class && method.equals("tick")) {
            request.setAttribute("activity.event", Event.VISIT);
        }
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception e) {
        if (e == null && response.getStatus()/100 == 2 && request.getAttribute("activity.event") instanceof Event event
                && request.getUserPrincipal() instanceof Authentication auth) {
            activity.record(auth, event);
        }
    }
}
