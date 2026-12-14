package cn.bytelove.notes.web;

import cn.bytelove.notes.config.AppProperties;
import cn.bytelove.notes.domain.ContentCard;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.service.MarkdownRenderer;
import cn.bytelove.notes.service.PlazaCatalog;
import cn.bytelove.notes.service.VisibilityService;
import cn.bytelove.notes.service.RecommendService;
import cn.bytelove.notes.service.RecommendService.Card;
import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.service.VisibilityService.Viewer;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 技术广场：公开的推荐内容当模板，点一下就复制一份到自己空间。
 * 会员可见和私密的内容不在这里挂着，只能靠作者手动把链接发出去。
 */
@Controller
public class RecommendController {

    private final RecommendService recommend;
    private final ViewerService viewers;

    private final VisibilityService visibility;
    private final MarkdownRenderer markdown;
    private final PlazaCatalog catalog;
    private final AppProperties props;

    public RecommendController(RecommendService recommend, ViewerService viewers, VisibilityService visibility,
                               MarkdownRenderer markdown, PlazaCatalog catalog, AppProperties props) {
        this.visibility = visibility;
        this.markdown = markdown;
        this.recommend = recommend;
        this.viewers = viewers;
        this.catalog = catalog;
        this.props = props;
    }

    public record Section(ContentKind kind, String label, List<Card> cards) {
    }

    @GetMapping("/explore")
    public String explore(@RequestParam(required = false) String kind,
                          @RequestParam(required = false) String area,
                          @RequestParam(required = false) String subject,
                          @RequestParam(name = "q", required = false, defaultValue = "") String query,
                          @RequestParam(required = false) Integer copied,
                          Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentKind only = parseKind(kind);

        Map<ContentKind, List<Card>> cardsOf = recommend.sections(only);
        model.addAttribute("copied", copied);
        model.addAttribute("joinedIds", recommend.joined(viewer.userId()));
        model.addAttribute("tabActive", "explore");
        if (props.plazaCatalogEnabled()) {
            String term = query.strip();
            model.addAttribute("plazaCatalogPage", true);
            model.addAttribute("catalog", catalog.browse(cardsOf, PlazaCatalog.Area.parse(area), subject, term));
            model.addAttribute("searchTerm", term);
            model.addAttribute("filterKind", only);
            return "plaza-catalog";
        }

        // 先把四类都算出来：顶上的分类标签要一直摆着，不能因为选了某一类就把其余几个藏掉
        List<ContentKind> shown = new ArrayList<>();
        boolean any = false;
        // 固定顺序：闪念 -> 八股 -> 算法 -> 项目 -> 面试
        // 面试分区常驻：还没有内容时也要摆出入口，不然没人知道有这块地方
        for (ContentKind k : new ContentKind[]{ContentKind.NOTE, ContentKind.BAGU,
                ContentKind.ALGO, ContentKind.PROJECT, ContentKind.INTERVIEW}) {
            if (cardsOf.containsKey(k)) {
                shown.add(k);
            }
        }

        List<Section> sections = new ArrayList<>();
        for (ContentKind k : shown) {
            if (only != null && only != k) {
                continue;
            }
            if (cardsOf.get(k).isEmpty()) continue;
            sections.add(new Section(k, k.getLabel(), cardsOf.get(k)));
            any = true;
        }

        model.addAttribute("sections", sections);
        model.addAttribute("hasAny", any);
        model.addAttribute("filterKind", only);
        // 没有内容的分区不摆标签：广场上一个空的「闪念」点进去什么都没有
        model.addAttribute("kinds", shown);
        return "explore";
    }

    @GetMapping("/explore/{kind}/{slug}")
    public String group(@PathVariable String kind, @PathVariable String slug,
                        Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentKind k = parseKind(kind);
        if (k == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        List<ContentCard> list = recommend.group(k, slug);
        if (list.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        // 游客看不全的时候，锁住的那部分只列标题、不给链接
        list = list.stream().filter(i -> visibility.canRead(i, viewer) || visibility.isLocked(i, viewer)).toList();
        Map<Long, String> previews = recommend.previews(list.stream().filter(i -> visibility.canRead(i, viewer)).toList(), markdown);
        model.addAttribute("previews", previews);
        Set<Long> lockedIds = new LinkedHashSet<>();
        if (!viewer.authenticated()) {
            for (ContentCard i : list) {
                if (i.getVisibility() == Visibility.MEMBER) {
                    lockedIds.add(i.getId());
                }
            }
        }

        // 根节点是路径里那一条，不是排序后的第一条
        ContentCard root = null;
        for (ContentCard i : list) {
            if (i.getSlug().equals(slug)) {
                root = i;
                break;
            }
        }
        List<ContentCard> ordered = new ArrayList<>();
        if (root == null) {
            root = list.get(0);
            ordered.addAll(list);
        } else {
            boolean directoryOnly = list.size() > 1 && previews.getOrDefault(root.getId(), "").isBlank()
                    && (root.getSummary() == null || root.getSummary().isBlank() || root.getTitle().equals(root.getSummary()));
            if (!directoryOnly) ordered.add(root);
            for (ContentCard i : list) {
                if (!i.getId().equals(root.getId())) {
                    ordered.add(i);
                }
            }
        }

        model.addAttribute("items", ordered);
        model.addAttribute("lockedIds", lockedIds);
        model.addAttribute("root", root);
        var topic = props.plazaCatalogEnabled() ? catalog.topicFor(root.getId()) : null;
        model.addAttribute("kindLabel", topic == null ? k.getLabel() : topic.subject());
        model.addAttribute("basePath", contextPath() + basePath(k));
        // 行尾按钮要靠这两个判断状态：你自己的（显示「你的」）、已经副本到自己空间里（显示「已加入」+ 移除）
        model.addAttribute("joinedIds", recommend.joined(viewer.userId()));
        model.addAttribute("viewerId", viewer.userId());
        model.addAttribute("tabActive", "explore");
        return "explore-group";
    }

    /** 把「我复制来的那份」移出空间（软删进回收站）；正本和别人的副本不受影响。 */
    @PostMapping("/explore/remove/{id}")
    public String remove(@PathVariable Long id, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        // 先记下这条属于哪个分组，删完还回原来那个分组页
        String back = recommend.groupPathOf(id);
        recommend.removeCopy(viewer.userId(), id);
        return "redirect:" + (back == null ? "/explore" : back);
    }

    @PostMapping("/explore/copy/{id}")
    public String copy(@PathVariable Long id, @RequestParam(defaultValue = "false") boolean stayInGroup, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        int n = recommend.copyTo(viewer, id);
        String group = stayInGroup ? recommend.groupPathOf(id) : null;
        return "redirect:" + (group == null ? "/explore" : group) + "?copied=" + n;
    }


    private static ContentKind parseKind(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return ContentKind.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String basePath(ContentKind kind) {
        return switch (kind) {
            case BAGU -> "/bagu";
            case INTERVIEW -> "/interview";
            case ALGO -> "/algo";
            case PROJECT -> "/projects";
            default -> "/notes";
        };
    }

    /** 应用挂在 /app 下，模板里的链接是字符串拼的，要显式带上前缀。 */
    private static String contextPath() {
        var attrs = RequestContextHolder.getRequestAttributes();
        if (attrs instanceof ServletRequestAttributes servletAttrs) {
            return servletAttrs.getRequest().getContextPath();
        }
        return "";
    }
}
