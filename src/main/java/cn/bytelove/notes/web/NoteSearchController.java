package cn.bytelove.notes.web;

import cn.bytelove.notes.service.NoteSemanticSearch;
import cn.bytelove.notes.service.ViewerService;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;

@Controller
public class NoteSearchController {
    private final ViewerService viewers;
    private final NoteSemanticSearch search;

    public NoteSearchController(ViewerService viewers, NoteSemanticSearch search) {
        this.viewers = viewers;
        this.search = search;
    }

    @GetMapping("/note-search")
    public String page(Model model, Authentication authentication) {
        owner(authentication);
        model.addAttribute("tabActive", "notes");
        return "note-search";
    }

    @PostMapping("/note-search")
    public String results(@RequestParam String query, Model model, Authentication authentication)
            throws InterruptedException {
        long owner = owner(authentication);
        model.addAttribute("tabActive", "notes");
        model.addAttribute("query", query.strip());
        model.addAttribute("hits", List.of());
        if (query.isBlank() || query.length() > 300) {
            model.addAttribute("error", "请输入 1 到 300 个字符。");
            return "note-search";
        }
        try {
            if (!search.available()) {
                model.addAttribute("error", "语义搜索暂未启用。");
                return "note-search";
            }
            var result = search.search(owner, query, "");
            model.addAttribute("hits", result.hits());
            model.addAttribute("indexing", result.indexing());
        } catch (IOException | DataAccessException unavailable) {
            model.addAttribute("error", "暂时无法完成语义搜索，请稍后重试。");
        }
        return "note-search";
    }

    private long owner(Authentication authentication) {
        var viewer = viewers.current(authentication);
        if (!search.configured() || viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return viewer.userId();
    }
}
