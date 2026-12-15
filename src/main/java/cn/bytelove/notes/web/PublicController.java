package cn.bytelove.notes.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import cn.bytelove.notes.domain.ContentCard;
import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.NoteCategory;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.BookmarkService;
import cn.bytelove.notes.service.CategoryService;
import cn.bytelove.notes.service.ExamMarkdown;
import cn.bytelove.notes.service.CommentFilter;
import cn.bytelove.notes.service.CommentRateLimiter;
import cn.bytelove.notes.service.CommentService;
import cn.bytelove.notes.service.ContentStarService;
import cn.bytelove.notes.service.HighlightService;
import cn.bytelove.notes.service.InterviewOnboarding;
import cn.bytelove.notes.service.MarkdownRenderer;
import cn.bytelove.notes.service.ProjectMetaService;
import cn.bytelove.notes.service.ReadingPositionService;
import cn.bytelove.notes.service.RatingService;
import cn.bytelove.notes.service.NoteTreeService;

import cn.bytelove.notes.service.TagService;
import cn.bytelove.notes.service.LibraryService;
import cn.bytelove.notes.service.DomainRules;
import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.service.VisibilityService;
import cn.bytelove.notes.service.VisibilityService.Viewer;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

@Controller
public class PublicController {

    /** 一条评论 / 注释的正文上限。注释里常整段贴代码，500 字不够用。 */
    /** 注释可以写长解释：2000 字。 */
    private static final int MAX_ANNOTATION = 2000;

    /** 评论是短句：前端输入框就限了 500，服务端按同一个数截断，别让绕过输入框的请求写进长评论。 */
    private static final int MAX_COMMENT = 500;

    /** 高亮的引文只存锚点用，截 500 字就够定位了。 */
    private static final int MAX_HIGHLIGHT = 500;

    private final ContentItemRepository items;
    private final VisibilityService visibility;
    private final ViewerService viewers;
    private final ContentStarService stars;
    private final RatingService ratings;
    private final TagService tags;
    private final LibraryService library;
    private final ProjectMetaService meta;
    private final ReadingPositionService positions;
    private final BookmarkService bookmarks;
    private final MarkdownRenderer markdown;
    private final NoteTreeService tree;
    private final jakarta.servlet.http.HttpServletRequest request;
    private final CommentService comments;
    private final CommentFilter commentFilter;
    private final CommentRateLimiter commentLimiter;
    private final HighlightService highlights;
    private final CategoryService categories;
    private final ObjectMapper mapper;

    public PublicController(ContentItemRepository items, VisibilityService visibility, ViewerService viewers,
                            ContentStarService stars, RatingService ratings, TagService tags, ProjectMetaService meta, ReadingPositionService positions, BookmarkService bookmarks,
                            MarkdownRenderer markdown, NoteTreeService tree, jakarta.servlet.http.HttpServletRequest request,
                            CommentService comments, CommentFilter commentFilter,
                            CommentRateLimiter commentLimiter, HighlightService highlights,
                            CategoryService categories, ObjectMapper mapper, LibraryService library) {
        this.items = items;
        this.visibility = visibility;
        this.viewers = viewers;
        this.stars = stars;
        this.ratings = ratings;
        this.tags = tags;
        this.meta = meta;
        this.positions = positions;
        this.bookmarks = bookmarks;
        this.markdown = markdown;
        this.tree = tree;
        this.request = request;
        this.comments = comments;
        this.commentFilter = commentFilter;
        this.commentLimiter = commentLimiter;
        this.highlights = highlights;
        this.categories = categories;
        this.mapper = mapper;
        this.library = library;
    }

    @GetMapping("/")
    public String home(Model model, Authentication auth,
                       @RequestParam(name = "role", defaultValue = "") String role) {
        if (!viewers.current(auth).authenticated()) {
            if (List.of("student", "developer", "other").contains(role)) {
                model.addAttribute("welcomeRole", role);
            }
            return "interview-welcome";
        }
        return byKind(ContentKind.NOTE, "闪念", model, auth, null, false, null, null);
    }

    @GetMapping("/notes")
    public String notes(Model model, Authentication auth,
                        @RequestParam(name = "from", required = false) Integer from,
                        @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                        @RequestParam(name = "rate", required = false) String rate,
                        @RequestParam(name = "tag", required = false) String tag) {
        return byKind(ContentKind.NOTE, "闪念", model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/bagu")
    public String bagu(Model model, Authentication auth,
                       @RequestParam(name = "from", required = false) Integer from,
                       @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                       @RequestParam(name = "rate", required = false) String rate,
                       @RequestParam(name = "tag", required = false) String tag) {
        return byKind(ContentKind.BAGU, "八股", model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/interview")
    public String interview(Model model, Authentication auth,
                            @RequestParam(name = "from", required = false) Integer from,
                            @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                            @RequestParam(name = "rate", required = false) String rate,
                            @RequestParam(name = "tag", required = false) String tag) {
        return byKind(ContentKind.INTERVIEW, "面试", model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/algo")
    public String algo(Model model, Authentication auth,
                       @RequestParam(name = "from", required = false) Integer from,
                       @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                       @RequestParam(name = "rate", required = false) String rate,
                       @RequestParam(name = "tag", required = false) String tag) {
        return byKind(ContentKind.ALGO, "算法", model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/projects")
    public String projects(Model model, Authentication auth,
                           @RequestParam(name = "from", required = false) Integer from,
                           @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                           @RequestParam(name = "rate", required = false) String rate,
                           @RequestParam(name = "tag", required = false) String tag) {
        return byKind(ContentKind.PROJECT, "项目", model, auth, from, fragment, rate, tag);
    }

    /**
     * 分类页签。登录用户的分组是他自己建的，游客没有，所以直接 404。
     * 路由和老的 /notes 这些并存：老链接还能用，新链接统一走 /c。
     */
    @GetMapping("/c/{category}")
    public String categoryPage(@PathVariable String category, Model model, Authentication auth,
                               @RequestParam(name = "from", required = false) Integer from,
                               @RequestParam(name = "fragment", defaultValue = "false") boolean fragment,
                               @RequestParam(name = "rate", required = false) String rate,
                               @RequestParam(name = "tag", required = false) String tag) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (CategoryService.UNCATEGORIZED.equals(category)) {
            return listing(ContentKind.NOTE, null, true, "未分类", model, auth, from, fragment, rate, tag);
        }
        NoteCategory cat = categories.find(viewer.userId(), category)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return listing(cat.getKind(), cat, false, cat.getName(), model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/c/{category}/{slug}")
    public String categoryItem(@PathVariable String category, @PathVariable String slug,
                               Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        String base = "/c/" + category;
        if (!CategoryService.UNCATEGORIZED.equals(category)) {
            categories.find(viewer.userId(), category)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        }
        ContentItem item = items.findByOwnerIdAndSlug(viewer.userId(), slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return detail(item.getKind(), slug, model, auth, base);
    }

    @GetMapping("/bagu/{slug}")
    public String baguItem(@PathVariable String slug, Model model, Authentication auth) {
        return detail(ContentKind.BAGU, slug, model, auth);
    }

    @GetMapping("/interview/{slug}")
    public String interviewItem(@PathVariable String slug, Model model, Authentication auth) {
        return detail(ContentKind.INTERVIEW, slug, model, auth);
    }

    @GetMapping("/algo/{slug}")
    public String algoItem(@PathVariable String slug, Model model, Authentication auth) {
        return detail(ContentKind.ALGO, slug, model, auth);
    }

    @GetMapping("/notes/{slug}")
    public String note(@PathVariable String slug, Model model, Authentication auth) {
        return detail(ContentKind.NOTE, slug, model, auth);
    }

    @GetMapping("/projects/{slug}")
    public String project(@PathVariable String slug, Model model, Authentication auth) {
        return detail(ContentKind.PROJECT, slug, model, auth);
    }

    /**
     * 老分区链接（/notes 等）：登录用户按自己那个默认分类取，
     * 这样 AI 把某篇挪到别的分类之后，不会同时挂在两个页签下。游客仍然按 kind 看推荐内容。
     */
    private String byKind(ContentKind kind, String pageTitle, Model model, Authentication auth,
                          Integer from, boolean fragment, String rate, String tag) {
        Viewer viewer = viewers.current(auth);
        NoteCategory cat = viewer.userId() == null ? null
                : categories.defaultOf(viewer.userId(), kind).orElse(null);
        if (kind == ContentKind.NOTE && cat == null && viewer.userId() != null) {
            var owned = categories.of(viewer.userId());
            if (owned.isEmpty())
                return listing(kind, null, true, "我的笔记", model, auth, from, fragment, rate, tag);
            cat = owned.get(0);
            return listing(cat.getKind(), cat, false, cat.getName(), model, auth, from, fragment, rate, tag);
        }
        return listing(kind, cat, false, pageTitle, model, auth, from, fragment, rate, tag);
    }

    @GetMapping("/library/{scope}")
    public String library(@PathVariable String scope, Model model, Authentication auth,
                          @RequestParam(required = false) Integer from,
                          @RequestParam(defaultValue = "false") boolean fragment,
                          @RequestParam(required = false) String rate, @RequestParam(required = false) String tag) {
        if (!LibraryService.VIEWS.containsKey(scope) || viewers.current(auth).userId() == null)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return listing(ContentKind.NOTE, null, false, LibraryService.VIEWS.get(scope),
                model, auth, from, fragment, rate, tag, scope);
    }

    @PostMapping("/library/labels/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @ResponseBody
    public void labels(@PathVariable long id, @RequestParam String labels, @RequestParam(required=false) String domain, Authentication auth) {
        Long owner = viewers.current(auth).userId();
        if (owner == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        library.replace(owner, id, labels, domain);
    }

    private String listing(ContentKind kind, NoteCategory category, boolean uncategorized, String pageTitle,
                           Model model, Authentication auth,
                           Integer from, boolean fragment, String rate, String tag) {
        return listing(kind, category, uncategorized, pageTitle, model, auth, from, fragment, rate, tag, null);
    }

    private String listing(ContentKind kind, NoteCategory category, boolean uncategorized, String pageTitle,
                           Model model, Authentication auth,
                           Integer from, boolean fragment, String rate, String tag, String scope) {
        Viewer viewer = viewers.current(auth);
        Set<Long> lockedIds = new LinkedHashSet<>();
        List<ContentCard> all = filtered(scope == null ? poolForListing(kind, category, uncategorized, viewer)
                : items.findLibraryCards(viewer.userId()), viewer, lockedIds);
        model.addAttribute("shelfScope", scope);
        model.addAttribute("pageTitle", pageTitle);
        model.addAttribute("categoryRoot", contextPath() + "/c/");
        String categorySlug = uncategorized ? CategoryService.UNCATEGORIZED
                : (category == null ? null : category.getSlug());
        model.addAttribute("categorySlug", categorySlug);
        model.addAttribute("writeCategoryName", category != null ? category.getName() : (uncategorized ? "未分类" : null));
        model.addAttribute("basePath", contextPath() + (scope != null ? "/library/" + scope
                : categorySlug == null ? basePath(kind) : "/c/" + categorySlug));
        model.addAttribute("treeBase", contextPath() + "/api/tree/" + kind.name().toLowerCase(java.util.Locale.ROOT)
                + (categorySlug == null ? "" : "?category=" + categorySlug));
        String part = request.getParameter("part");
        if (scope == null && "directory".equals(part)) {
            model.addAttribute("kind", kind);
            return directory(model, all, lockedIds, null, viewer);
        }
        boolean titles = "titles".equals(part);
        Set<Long> starIds = stars.starredIds(viewer.userId());

        // 目录节点只出现在左侧树里，不混进右侧正文列表；标成「当目录用」的也一样
        Set<Long> parentIds = new LinkedHashSet<>();
        for (ContentCard i : all) {
            if (i.getParentId() != null) {
                parentIds.add(i.getParentId());
            }
        }
        List<ContentCard> mainNotes = new ArrayList<>();
        Map<Long, List<ContentCard>> supplementsOf = new LinkedHashMap<>();
        for (ContentCard item : all) {
            if (parentIds.contains(item.getId()) || item.isFolder()) continue;
            Long parent = item.getSupplementOfId();
            if (parent == null || parent.equals(item.getId())) {
                mainNotes.add(item);
            } else {
                supplementsOf.computeIfAbsent(parent, k -> new ArrayList<>()).add(item);
            }
        }

        LibraryService.Index index = viewer.userId() == null ? null : library.index(viewer.userId(), all);
        if (index != null) {
            mainNotes.removeIf(item -> !index.sources().containsKey(item.getId()) || !index.matches(scope, item, starIds));
            model.addAttribute("shelfSources", index.sources());
            model.addAttribute("personalLabels", index.personal());
            model.addAttribute("shelfDomains", index.domains());
        }
        String rateFilter = pickRate(rate);
        Set<String> implicit = LibraryService.scopeLabels(scope);
        model.addAttribute("singleDomain", !implicit.isEmpty());
        // 旧的 ?tag=AI 链接等价于整个 AI 领域，避免留下无法取消的隐藏过滤条件。
        String tagFilter = tag == null || tag.isBlank() || implicit.contains(tag.trim()) ? null : tag.trim();
        List<ContentCard> rated = byRate(mainNotes, rateFilter, starIds);
        boolean withCounts = !fragment && !titles;
        Map<Long,List<String>> labels = index == null ? tags.of(idsOf(mainNotes)) : index.labels();
        model.addAttribute("itemTags", labels);
        List<ContentCard> tagged = tagFilter == null ? mainNotes : mainNotes.stream()
                .filter(i -> labels.getOrDefault(i.getId(), List.of()).contains(tagFilter)).toList();
        List<ContentCard> leaves = byRate(tagged, rateFilter, starIds);
        Map<String, Integer> counts = withCounts ? rateCounts(tagged, starIds) : Map.of();
        model.addAttribute("lockedIds", lockedIds);
        if (titles) {
            model.addAttribute("items", leaves);
            return "fragments/list :: titles";
        }
        // 双列书架按卡片分页，即使第一组很大也只渲染几屏。旧页面用组编号继续翻页。
        boolean projectShelf = kind == ContentKind.PROJECT;
        List<ItemGroup> grouped = groups(all, leaves, projectShelf);
        List<ContentCard> pageCards;
        if (from == null || "card".equals(request.getParameter("unit"))) {
            List<ContentCard> ordered = grouped.stream().flatMap(g -> g.items().stream()).toList();
            int start = from == null ? 0 : Math.clamp(from, 0, ordered.size());
            int limit = start == 0 ? FIRST_PAGE_ITEMS : BATCH_ITEMS;
            int end = start + Math.min(limit, ordered.size() - start);
            pageCards = ordered.subList(start, end);
            model.addAttribute("nextFrom", end < ordered.size() ? end : -1);
            model.addAttribute("cursorUnit", "card");
        } else {
            int start = Math.clamp(from, 0, grouped.size());
            int end = start;
            int count = 0;
            while (end < grouped.size()) {
                int size = grouped.get(end).items().size();
                if (end > start && (count >= BATCH_ITEMS || count + size > BATCH_ITEMS * 2)) break;
                count += size;
                end++;
            }
            pageCards = grouped.subList(start, end).stream().flatMap(g -> g.items().stream()).toList();
            model.addAttribute("nextFrom", end < grouped.size() ? end : -1);
        }
        model.addAttribute("pageCards", pageCards);
        if (!implicit.isEmpty()) {
            Map<Long,List<String>> visibleTags = new LinkedHashMap<>();
            for (var card : pageCards) {
                var domain = index.domains().get(card.getId());
                visibleTags.put(card.getId(), labels.getOrDefault(card.getId(), List.of()).stream()
                        .filter(t -> !implicit.contains(t) && (domain == null || !t.equals(domain.name())))
                        .toList());
            }
            model.addAttribute("itemTags", visibleTags);
        }
        List<Long> pageIds = idsOf(pageCards);
        if (projectShelf && grouped.stream().anyMatch(group -> group.id() != 0)) {
            Set<Long> visibleIds = new LinkedHashSet<>(pageIds);
            model.addAttribute("projectSections", grouped.stream()
                    .map(group -> new ItemGroup(group.id(), group.title(), group.items().stream()
                            .filter(item -> visibleIds.contains(item.getId())).toList()))
                    .filter(group -> !group.items().isEmpty()).toList());
        }
        supplementsOf.keySet().retainAll(new java.util.HashSet<>(pageIds));
        // 附件卡上写的体积要读正文长度：一次查一批，别每张卡片读一遍
        Map<Long, String> sizes = sizesOf(allIds(supplementsOf));
        Map<Long, List<AttachedNote>> cardAttachments = new LinkedHashMap<>();
        supplementsOf.forEach((parentId, list) -> {
            list.sort(Comparator.comparingInt(ContentCard::getSortOrder)
                    .thenComparing(ContentCard::getTitle, Comparator.nullsLast(String::compareTo)));
            List<AttachedNote> notes = new ArrayList<>(list.size());
            for (ContentCard s : list) {
                notes.add(new AttachedNote(s.getId(), s.getTitle(), s.getSlug(), sizes.get(s.getId())));
            }
            cardAttachments.put(parentId, notes);
        });
        model.addAttribute("cardAttachments", cardAttachments);

        model.addAttribute("rateFilter", rateFilter);
        model.addAttribute("tagFilter", tagFilter);
        model.addAttribute("canRate", viewer.userId() != null);
        if (fragment) return "fragments/list :: groupSections";

        Long lastReadId = scope == null ? positions.find(viewer.userId(), kind)
                : positions.latestIn(viewer.userId(), new LinkedHashSet<>(idsOf(leaves)));
        if (scope != null) {
            Map<String, Integer> sourceCounts = new LinkedHashMap<>();
            for (var item : leaves) {
                String href = "/c/" + index.sources().get(item.getId()).slug();
                sourceCounts.merge(href, 1, Integer::sum);
            }
            model.addAttribute("sourceCounts", sourceCounts);
        }
        ContentCard lastRead = null;
        for (ContentCard i : all) {
            if (i.getId().equals(lastReadId)) {
                lastRead = i;
                break;
            }
        }

        model.addAttribute("items", leaves);
        model.addAttribute("hasDirectory", scope == null ? !all.isEmpty() : !mainNotes.isEmpty());
        model.addAttribute("rateCounts", counts);
        var tagCounts = index == null ? tags.counts(idsOf(rated)) : index.counts(rated);
        if (!implicit.isEmpty()) tagCounts.keySet().removeAll(implicit);
        model.addAttribute("tagCounts", tagCounts);
        model.addAttribute("lastReadId", lastReadId);
        model.addAttribute("lastRead", lastRead);
        ContentCard featured = lastRead != null && !lockedIds.contains(lastRead.getId()) ? lastRead :
                leaves.stream().filter(i -> !lockedIds.contains(i.getId())).findFirst().orElse(null);
        model.addAttribute("featured", featured);
        if (featured != null && scope != null)
            model.addAttribute("featuredPath", contextPath() + "/c/" + index.sources().get(featured.getId()).slug());
        model.addAttribute("lockedIds", lockedIds);
        model.addAttribute("lockedCount", mainNotes.stream().filter(i -> lockedIds.contains(i.getId())).count());
        model.addAttribute("kind", kind);
        model.addAttribute("activeId", null);
        model.addAttribute("blank", true);
        model.addAttribute("tabActive", scope != null ? "note" : categorySlug == null ? kind.name().toLowerCase(java.util.Locale.ROOT)
                : "c:" + categorySlug);
        boolean smart = viewer.userId()!=null && library.enabled(viewer.userId());
        model.addAttribute("smartDomains",smart);
        if (smart) model.addAttribute("reviewCount", library.pendingCount(viewer.userId()));
        model.addAttribute("domainOptions",DomainRules.NAMES);
        var tabs = categories.tabs(viewer.userId(), categorySlug);
        model.addAttribute("mineTabs", tabs);
        model.addAttribute("quickNote", tabs.stream().filter(t -> "/c/note".equals(t.href())).findFirst().orElse(null));
        model.addAttribute("domainTabs", tabs.stream().filter(t -> !smart || "/c/project".equals(t.href())).filter(t -> !List.of("/c/note", "/c/bagu", "/c/algo",
                "/c/interview", "/c/uncategorized").contains(t.href()) && !t.name().equals("AI 应用开发")
                && !t.name().equals("人工智能") && !t.name().equals("编程技术")).limit(3).toList());
        model.addAttribute("mineTabsOwned", viewer.userId() != null);
        // 分片请求只回内容那一段，不套整页
        return "list";
    }

    private String detail(ContentKind kind, String slug, Model model, Authentication auth) {
        return detail(kind, slug, model, auth, basePath(kind));
    }

    /**
     * @param base 详情页所属页签的链接前缀：老分区是 /notes、/bagu 这些，
     *             分类页签是 /c/<分类 slug>。
     */
    private String detail(ContentKind kind, String slug, Model model, Authentication auth, String base) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = resolve(kind, slug, viewer);

        Set<Long> lockedIds = new LinkedHashSet<>();
        // 侧栏树跟着这条内容的作者走：看别人的推荐内容时，列的是他自己的目录
        // 这些只是「目录 + 上一条/下一条」用的，正文不用，所以查不含正文的卡片
        List<ContentCard> siblings = kind == ContentKind.PROJECT ? List.of() : filtered(item.getCategoryId() != null
                ? items.findCardsByOwnerAndCategory(item.getOwnerId(), item.getCategoryId())
                : items.findCardsByOwnerAndKind(item.getOwnerId(), kind), viewer, lockedIds);

        if ("directory".equals(request.getParameter("part"))) {
            model.addAttribute("basePath", contextPath() + base);
            model.addAttribute("treeBase", contextPath() + "/api/tree/" + kind.name().toLowerCase(java.util.Locale.ROOT)
                    + (base.startsWith("/c/") ? "?category=" + base.substring(3) : ""));
            return directory(model, siblings, lockedIds, item.getId(), viewer);
        }
        // 只记自己内容的阅读位置：别人的推荐内容记下来也没法在自己列表里标出来
        if (viewer.isSelf(item)) {
            positions.remember(viewer.userId(), kind, item.getId());
            String sheet = kind == ContentKind.NOTE ? ExamMarkdown.reader(item, mapper) : null;
            if (sheet != null) {
                String categoryPath = contextPath() + base;
                String notePath = categoryPath + "/" + item.getSlug();
                model.addAttribute("studyLink", notePath);
                if (!"source".equals(request.getParameter("view"))) {
                    model.addAttribute("item", item);
                    model.addAttribute("studySheet", sheet);
                    model.addAttribute("basePath", categoryPath);
                    return "study-sheet";
                }
            }
        }
        // 上次滚到哪儿：下次打开同一条时前端按这个比例滚回去
        model.addAttribute("resumeProgress", positions.progressOf(viewer.userId(), kind, item.getId()));
        // 这一条的收藏锚点只查一次，三处都用它（以前连着查了三遍）
        Set<String> anchors = bookmarks.anchorsOf(viewer.userId(), item.getId());
        model.addAttribute("bookmarked", anchors.contains(""));
        model.addAttribute("bookmarkIds", bookmarks.ids(viewer.userId()));
        model.addAttribute("bookmarkAnchors", anchors);
        model.addAttribute("bookmarkAnchorCsv", String.join(",", anchors));

        // 项目走单独的模板：它渲染的是作品集卡片那套结构化字段，没有目录树
        if (kind == ContentKind.PROJECT) {
            model.addAttribute("basePath", contextPath() + base);
            model.addAttribute("tabActive", "project");
            model.addAttribute("item", item);
            model.addAttribute("project", meta.view(item.getId()).orElse(null));
            // 说明区：优先按 project_meta.doc.docs 里的 slug 取（这些条目挂在别的目录下），
            // 没配 docs 的老项目再退回「parent_id 是本项目」的老办法
            List<ContentCard> projectNotes = new ArrayList<>();
            List<ContentCard> allNotes = items.findCardsByOwnerAndKind(item.getOwnerId(), ContentKind.NOTE);
            List<String> docSlugs = meta.docsOf(item.getId());
            if (!docSlugs.isEmpty()) {
                Map<String, ContentCard> bySlug = new HashMap<>();
                for (ContentCard c : allNotes) {
                    bySlug.put(c.getSlug(), c);
                }
                for (String docSlug : docSlugs) {
                    ContentCard c = bySlug.get(docSlug);
                    if (c != null) {
                        projectNotes.add(c);
                    }
                }
            } else {
                for (ContentCard child : allNotes) {
                    if (item.getId().equals(child.getParentId())) {
                        projectNotes.add(child);
                    }
                }
                projectNotes.sort(Comparator.comparingInt(ContentCard::getSortOrder)
                        .thenComparing(ContentCard::getId));
            }
            model.addAttribute("projectNotes", filtered(projectNotes, viewer, new LinkedHashSet<>()));
            model.addAttribute("canEditProject", viewer.isSelf(item));
            model.addAttribute("html", markdown.toHtml(markdown.dropTitleEcho(item.getBody(), item.getTitle())));
            model.addAttribute("starred", viewer.userId() != null && stars.isStarred(viewer.userId(), item.getId()));
            return "project";
        }

        if (kind != ContentKind.PROJECT) {
            model.addAttribute("crumbs", tree.breadcrumb(siblings, ContentCard.of(item)));
            model.addAttribute("activeId", item.getId());
        }
        model.addAttribute("lockedIds", lockedIds);
        model.addAttribute("lockedCount", lockedIds.size());
        model.addAttribute("basePath", contextPath() + base);
        model.addAttribute("treeBase", contextPath() + "/api/tree/" + kind.name().toLowerCase(java.util.Locale.ROOT)
                + (base.startsWith("/c/") ? "?category=" + base.substring(3) : ""));
        model.addAttribute("tabActive", kind.name().toLowerCase(java.util.Locale.ROOT));

        model.addAttribute("item", item);
        // 只有自己的内容能标星级、能直接改正文，也才看得到正文里自己藏起来的那些段
        // （藏起来的那部分对别人根本不输出，渲染前就得知道是谁在看）
        boolean owner = viewer.userId() != null && viewer.userId().equals(item.getOwnerId());
        // 正文第一行要是把标题又抄了一遍，渲染时不显示那一行（AI 存笔记时常这么写）
        String body = markdown.dropTitleEcho(item.getBody(), item.getTitle());
        // 一次解析同时拿到正文 HTML 和目录（以前 toHtml + toc 各解析一遍）
        MarkdownRenderer.Rendered rendered = markdown.render(body, owner);
        model.addAttribute("html", rendered.html());
        model.addAttribute("toc", rendered.toc());
        model.addAttribute("itemTags", tags.of(List.of(item.getId())).getOrDefault(item.getId(), List.of()));
        // 正文末尾的附件卡：挂到本文下面的补充笔记，点开就是那篇
        model.addAttribute("attachedNotes", attachedNotesOf(siblings, item, lockedIds));
        // 反过来，本文如果是补充笔记，标题下面给一条回「本体」的链接
        model.addAttribute("parentNote", parentNoteOf(siblings, item, lockedIds));

        // 同一分类（同一个父级）里的下一篇：正文末尾给一个直达按钮，到尾了给个明确的终点
        model.addAttribute("nextNote", nextNoteOf(siblings, item, lockedIds));
        // 上一篇只给键盘左键用，页面上不显示（正文末尾只有「下一篇」）
        model.addAttribute("prevNote", prevNoteOf(siblings, item, lockedIds));
        model.addAttribute("starred", viewer.userId() != null && stars.isStarred(viewer.userId(), item.getId()));
        // 只有自己的内容能标星级：星级是内容上的字段，不是「谁标的」，改别人的条目等于改别人的东西
        model.addAttribute("canRate", owner);
        model.addAttribute("interviewStarter", owner && InterviewOnboarding.isStarterNote(item));
        // 编辑页「返回」要回到这一页；这里给的是不带 contextPath 的路径（redirect: 和 @{} 各管各的）
        model.addAttribute("editBack", base + "/" + item.getSlug());

        // 右栏换成评论区：整篇评论 + 锚在某句话上的评论（楼中楼在 service 里组好）
        // 复制出来的副本要跟原版共用同一串评论，所以按「最初的来源条目」做 key
        long commentKey = commentKeyOf(item);
        List<CommentService.Thread> threads =
                comments.threads(commentKey, viewer.userId(), CommentService.COMMENT);
        model.addAttribute("threads", threads);
        model.addAttribute("commentCount", comments.count(commentKey, CommentService.COMMENT));
        // 注释是另一条线：正文里画短虚下划线，点开弹窗看，和右栏评论同一张表、不同 entry_kind
        List<CommentService.Thread> annotations =
                comments.threads(commentKey, viewer.userId(), CommentService.ANNOTATION);
        model.addAttribute("annotations", annotations);
        model.addAttribute("annotationCount", comments.count(commentKey, CommentService.ANNOTATION));
        model.addAttribute("canComment", viewer.userId() != null);
        model.addAttribute("commentSlug", item.getSlug());
        // 重点高亮：只取自己标的那些，别人标的看不到
        model.addAttribute("highlights", highlights.list(item.getId(),
                viewer.userId() == null ? 0L : viewer.userId()));
        return "detail";
    }

    /**
     * 同一分类（同一个父级）里的下一篇：按 sortOrder、id 的顺序取排在当前这条后面的第一条。
     * 补充笔记不参与（它跟在附录里，不是同级的正文）；锁着的条目（登录后可见）也不指过去，
     * 免得游客点进去是 403。没有下一篇就返回 null，页面显示「已经是这个分类的最后一篇」。
     */
    private AttachedNote nextNoteOf(List<ContentCard> siblings, ContentItem current, Set<Long> lockedIds) {
        List<ContentCard> peers = peersOf(siblings, current, lockedIds);
        for (ContentCard s : peers) {
            if (s.getId().equals(current.getId())) {
                continue;
            }
            boolean after = s.getSortOrder() > current.getSortOrder()
                    || (s.getSortOrder() == current.getSortOrder() && s.getId() > current.getId());
            if (after) {
                return new AttachedNote(s.getId(), s.getTitle(), s.getSlug(), null);
            }
        }
        return null;
    }

    /**
     * 同一分类里的上一篇：和 {@link #nextNoteOf} 一套规则（同父级、不含补充笔记、跳过锁着的），
     * 只是方向反了。页面上不显示它（不放「上一篇」按钮），只给键盘左键用；没有就返回 null。
     */
    private AttachedNote prevNoteOf(List<ContentCard> siblings, ContentItem current, Set<Long> lockedIds) {
        AttachedNote prev = null;
        for (ContentCard s : peersOf(siblings, current, lockedIds)) {
            if (s.getId().equals(current.getId())) {
                continue;
            }
            boolean before = s.getSortOrder() < current.getSortOrder()
                    || (s.getSortOrder() == current.getSortOrder() && s.getId() < current.getId());
            if (before) {
                // peers 按 sortOrder、id 排过序，循环走到最后一个「在它前面」的就是紧挨着的那篇
                prev = new AttachedNote(s.getId(), s.getTitle(), s.getSlug(), null);
            }
        }
        return prev;
    }

    /** 同一分类里的同级条目（不含补充笔记、跳过当前用户看不了的），按 sortOrder、id 排序。 */
    private List<ContentCard> peersOf(List<ContentCard> siblings, ContentItem current, Set<Long> lockedIds) {
        List<ContentCard> peers = new ArrayList<>();
        for (ContentCard s : siblings) {
            if (Objects.equals(s.getParentId(), current.getParentId())
                    && s.getSupplementOfId() == null
                    && !lockedIds.contains(s.getId())) {
                peers.add(s);
            }
        }
        peers.sort(Comparator.comparingInt(ContentCard::getSortOrder).thenComparing(ContentCard::getId));
        return peers;
    }

    /**
     * 挂到当前正文下面的补充笔记（supplement_of_id = 当前条目），正文末尾用「附件卡」列出来。
     * 卡片上显示的体积按正文 UTF-8 字节数折算，只用来给个量级参考。
     */
    private List<AttachedNote> attachedNotesOf(List<ContentCard> siblings, ContentItem current, Set<Long> lockedIds) {
        List<ContentCard> kids = new ArrayList<>();
        for (ContentCard s : siblings) {
            if (current.getId().equals(s.getSupplementOfId()) && !lockedIds.contains(s.getId())) {
                kids.add(s);
            }
        }
        if (kids.isEmpty()) {
            return List.of();
        }
        kids.sort(Comparator.comparingInt(ContentCard::getSortOrder)
                .thenComparing(ContentCard::getTitle, Comparator.nullsLast(String::compareTo)));
        Map<Long, String> sizes = sizesOf(idsOf(kids));
        List<AttachedNote> out = new ArrayList<>(kids.size());
        for (ContentCard k : kids) {
            out.add(new AttachedNote(k.getId(), k.getTitle(), k.getSlug(), sizes.get(k.getId())));
        }
        return out;
    }

    /** 当前这条是补充笔记时，找出它的「本体」，在标题下面给一条回链。 */
    private AttachedNote parentNoteOf(List<ContentCard> siblings, ContentItem current, Set<Long> lockedIds) {
        if (current.getSupplementOfId() == null) {
            return null;
        }
        for (ContentCard s : siblings) {
            if (s.getId().equals(current.getSupplementOfId()) && !lockedIds.contains(s.getId())) {
                return new AttachedNote(s.getId(), s.getTitle(), s.getSlug(), sizesOf(List.of(s.getId())).get(s.getId()));
            }
        }
        return null;
    }

    /**
     * 附件卡上的体积：一次查一批（正文的 UTF-8 字节数），卡片渲染时不用把正文读进内存。
     * 返回 id → 「9.1 KB」。
     */
    private Map<Long, String> sizesOf(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> sizes = new HashMap<>(ids.size() * 2);
        for (Object[] row : items.bodySizes(ids)) {
            long id = ((Number) row[0]).longValue();
            long bytes = row[1] == null ? 0L : ((Number) row[1]).longValue();
            double kb = bytes / 1024.0;
            String num = kb >= 10
                    ? String.valueOf(Math.round(kb))
                    : String.format(java.util.Locale.ROOT, "%.1f", kb);
            sizes.put(id, num + " KB");
        }
        return sizes;
    }

    /** 一批卡片（含挂在各自下面的补充笔记）的全部 id。 */
    private static List<Long> allIds(Map<Long, List<ContentCard>> byId) {
        List<Long> ids = new ArrayList<>();
        byId.values().forEach(list -> {
            for (ContentCard c : list) {
                ids.add(c.getId());
            }
        });
        return ids;
    }

    /** 滚动进度：离开页面时前端发一次，下次打开同一条按它滚回去。 */
    @PostMapping("/position/{slug}")
    @ResponseBody
    public String savePosition(@PathVariable String slug,
                               @RequestParam(defaultValue = "0") double progress,
                               Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            return "";
        }
        ContentItem item = resolveAnyKind(slug, viewer);
        if (viewer.isSelf(item)) {
            positions.rememberProgress(viewer.userId(), item.getKind(), item.getId(), progress);
        }
        return "";
    }

    /**
     * 发表评论 / 注释：可以对整篇、选中的一段文字、或者整段/整个代码块；parentId 有值就是楼中楼回复。
     * entryKind=ANNOTATION 时存成注释（正文里画短虚下划线、点开是弹窗），这种必须带引文。
     */
    @PostMapping("/comment/{slug}")
    public String addComment(@PathVariable String slug,
                             @RequestParam(required = false) String entryKind,
                             @RequestParam(required = false) String quote,
                             @RequestParam(required = false) String anchorKind,
                             @RequestParam(required = false) Integer blockIndex,
                             @RequestParam(required = false) String prefix,
                             @RequestParam(required = false) String suffix,
                             @RequestParam(required = false) Long parentId,
                             @RequestParam String body,
                             Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            return "redirect:" + contextPath() + "/login";
        }
        ContentItem item = resolveAnyKind(slug, viewer);
        String text = body == null ? "" : body.trim();
        if (text.isEmpty()) {
            return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug() + "#comments";
        }
        boolean annotation = CommentService.ANNOTATION.equalsIgnoreCase(entryKind == null ? "" : entryKind.trim());
        // 评论和注释按不同的上限截断：长的解释走注释，评论只收短句
        int limit = annotation ? MAX_ANNOTATION : MAX_COMMENT;
        if (text.length() > limit) {
            text = text.substring(0, limit);
        }
        String anchor = (quote == null || quote.isBlank()) ? null : quote.trim();
        // 注释没有引文就没有落点，收下也画不出下划线
        if (annotation && (anchor == null || anchor.isEmpty())) {
            return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug();
        }
        // 10 秒内只收一条：连点、刷屏都卡在这里，不落库
        if (!commentLimiter.tryAcquire(viewer.userId())) {
            return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug() + "#comments";
        }
        String clean = commentFilter.mask(text);
        long id = comments.add(commentKeyOf(item), viewer.userId(),
                annotation ? CommentService.ANNOTATION : CommentService.COMMENT,
                anchorKind, anchor, trim40(prefix), trim40(suffix), blockIndex, parentId, clean);
        return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug() + "#c" + id;
    }

    /** 锚点前后文只留四十个字，够消歧了，也别把整篇塞进库。 */
    private static String trim40(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.length() <= 40 ? t : t.substring(t.length() - 40);
    }

    /** 引文后面的前四十个字。 */
    private static String head40(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.length() <= 40 ? t : t.substring(0, 40);
    }

    /** 删评论：自己的、或者管理员；软删，楼里其他人的回复保留。 */
    @PostMapping("/comment/{slug}/{id}/delete")
    public String deleteComment(@PathVariable String slug, @PathVariable Long id, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            return "redirect:" + contextPath() + "/login";
        }
        ContentItem item = resolveAnyKind(slug, viewer);
        comments.remove(id, viewer.userId(), viewer.admin());
        return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug() + "#comments";
    }

    /** 改一条注释 / 评论的内容：自己的，管理员都能改。改完回到那条锚点。 */
    @PostMapping("/comment/{slug}/{id}/edit")
    public String editComment(@PathVariable String slug, @PathVariable Long id,
                              @RequestParam String body, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            return "redirect:" + contextPath() + "/login";
        }
        ContentItem item = resolveAnyKind(slug, viewer);
        String text = body == null ? "" : body.trim();
        if (!text.isEmpty()) {
            if (text.length() > MAX_ANNOTATION) {
                text = text.substring(0, MAX_ANNOTATION);
            }
            comments.update(item.getId(), id, viewer.userId(), viewer.admin(), commentFilter.mask(text));
        }
        return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug() + "#c" + id;
    }

    /**
     * 标一处重点高亮：选中文字 → 挑个颜色 → 存下来。
     * 返回新记录的 id，前端当场画上，不刷新页面。
     */
    @PostMapping("/highlight/{slug}")
    @ResponseBody
    public String addHighlight(@PathVariable String slug,
                               @RequestParam(required = false) String quote,
                               @RequestParam(required = false) String anchorKind,
                               @RequestParam(required = false) Integer blockIndex,
                               @RequestParam(required = false) String prefix,
                               @RequestParam(required = false) String suffix,
                               @RequestParam(required = false) String color,
                               Authentication auth) {
        Viewer viewer = viewers.current(auth);
        String text = quote == null ? "" : quote.trim();
        if (viewer.userId() == null || text.isEmpty()) {
            return "";
        }
        if (text.length() > MAX_HIGHLIGHT) {
            text = text.substring(0, MAX_HIGHLIGHT);
        }
        ContentItem item = resolveAnyKind(slug, viewer);
        long id = highlights.add(item.getId(), viewer.userId(), anchorKind, text,
                trim40(prefix), head40(suffix), blockIndex, color);
        return String.valueOf(id);
    }

    /** 取消一处高亮：只能取消自己标的。 */
    @PostMapping("/highlight/{slug}/{id}/delete")
    @ResponseBody
    public String removeHighlight(@PathVariable String slug, @PathVariable Long id, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        if (viewer.userId() == null) {
            return "";
        }
        highlights.remove(id, viewer.userId());
        return "";
    }

    /** 手动书签：自己插的旗，想标几处标几处；anchor 为空是整篇，非空是某个标题块。 */
    @PostMapping("/bookmark/{slug}")
    public String toggleBookmark(@PathVariable String slug,
                                 @RequestParam(required = false) String anchor,
                                 Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = resolveAnyKind(slug, viewer);
        bookmarks.toggle(viewer.userId(), item.getId(), anchor);
        String target = basePath(item.getKind()) + "/" + item.getSlug();
        if (anchor != null && !anchor.isBlank()) {
            // 标题 id 是按标题文字生成的，可能是中文；原样塞进 Location 会被 Tomcat 丢掉整个头
            target = target + "#" + URLEncoder.encode(anchor, StandardCharsets.UTF_8).replace("+", "%20");
        }
        return "redirect:" + target;
    }

    /** 我的书签：列出所有标过的位置，直接跳到正文里的那一块。 */
    @GetMapping("/bookmarks")
    public String bookmarks(Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        List<BookmarkService.Spot> spots = bookmarks.spots(viewer.userId());
        List<Long> marked = new ArrayList<>(spots.size());
        for (BookmarkService.Spot spot : spots) {
            marked.add(spot.itemId());
        }
        Map<Long, ContentCard> byId = new LinkedHashMap<>();
        if (!marked.isEmpty()) {
            for (ContentCard card : items.findCardsByIds(marked)) {
                byId.put(card.getId(), card);
            }
        }
        List<ContentCard> all = new ArrayList<>();
        List<String> anchors = new ArrayList<>();
        for (BookmarkService.Spot spot : spots) {
            ContentCard item = byId.get(spot.itemId());
            if (item == null || !visibility.canRead(item, viewer)) {
                continue;
            }
            all.add(item);
            anchors.add(spot.anchor());
        }
        model.addAttribute("items", all);
        model.addAttribute("anchors", anchors);
        model.addAttribute("basePathOf", basePathOf());
        model.addAttribute("tabActive", "memo");
        return "bookmarks";
    }

    /** 收藏夹：加入 / 移出。标记落在用户自己名下。 */
    @PostMapping(value = "/star/{slug}", params = "starred")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setStar(@PathVariable String slug, @RequestParam boolean starred, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = resolveAnyKind(slug, viewer);
        stars.set(viewer.userId(), item.getId(), starred);
    }

    @PostMapping(value = "/star/{slug}", params = "!starred")
    public String toggleStar(@PathVariable String slug, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        ContentItem item = resolveAnyKind(slug, viewer);
        stars.toggle(viewer.userId(), item.getId());
        // 这里不能自己拼 contextPath：redirect: 的目标 Spring 会自动加上前缀，
        // 手动再加一次会变成 /app/app/bagu/xxx 直接 404
        return "redirect:" + basePath(item.getKind()) + "/" + item.getSlug();
    }

    /**
     * 星级：点第 n 颗设成 n 星，点当前那一颗清回 0 星（增、改、删都是这一个口子）。
     * 页面上的星星用 fetch 提交，回 204 就够；从别处直接 POST 过来则跳回详情页。
     */
    @PostMapping("/rate/{slug}")
    public void rate(@PathVariable String slug,
                     @RequestParam(name = "rating", defaultValue = "0") int rating,
                     Authentication auth, HttpServletRequest request, HttpServletResponse response) throws IOException {
        Viewer viewer = viewers.current(auth);
        ContentItem item = resolveAnyKind(slug, viewer);
        if (viewer.userId() == null || !viewer.userId().equals(item.getOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        ratings.set(item.getId(), rating);
        if ("fetch".equalsIgnoreCase(request.getHeader("X-Requested-With"))) {
            response.setStatus(HttpServletResponse.SC_NO_CONTENT);
            return;
        }
        response.sendRedirect(request.getContextPath() + basePath(item.getKind()) + "/" + item.getSlug());
    }

    /** 列表里这批条目的 id，标签是一次查一批，不要每张卡片查一次。 */
    private static List<Long> idsOf(List<ContentCard> items) {
        List<Long> ids = new ArrayList<>(items.size());
        for (ContentCard i : items) {
            ids.add(i.getId());
        }
        return ids;
    }

    /** 星级标签的筛选项：star = 只看收藏，3/2/1 = 这一档及以上，0 = 只看没标的；别的值当没选。 */
    private static String pickRate(String rate) {
        if (rate == null) {
            return null;
        }
        return switch (rate) {
            case "star", "3", "2", "1", "0" -> rate;
            default -> null;
        };
    }

    /** 每个标签上显示的条数，按筛选前的全部卡片数：筛完还要知道别的档有多少。 */
    private static Map<String, Integer> rateCounts(List<ContentCard> leaves, Set<Long> starIds) {
        int starred = 0;
        int r3 = 0;
        int r2 = 0;
        int r1 = 0;
        int none = 0;
        for (ContentCard i : leaves) {
            if (starIds.contains(i.getId())) {
                starred++;
            }
            if (i.getRating() >= 3) {
                r3++;
            }
            if (i.getRating() >= 2) {
                r2++;
            }
            if (i.getRating() >= 1) {
                r1++;
            }
            if (i.getRating() == 0) {
                none++;
            }
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("all", leaves.size());
        counts.put("star", starred);
        counts.put("3", r3);
        counts.put("2", r2);
        counts.put("1", r1);
        counts.put("0", none);
        return counts;
    }

    private static List<ContentCard> byRate(List<ContentCard> leaves, String filter, Set<Long> starIds) {
        if (filter == null) {
            return leaves;
        }
        List<ContentCard> kept = new ArrayList<>();
        for (ContentCard i : leaves) {
            boolean hit = switch (filter) {
                case "star" -> starIds.contains(i.getId());
                case "3" -> i.getRating() >= 3;
                case "2" -> i.getRating() >= 2;
                case "1" -> i.getRating() >= 1;
                case "0" -> i.getRating() == 0;
                default -> true;
            };
            if (hit) {
                kept.add(i);
            }
        }
        return kept;
    }

    /** 备忘录列表：把标记过的条目按类型分组列出来。 */
    @GetMapping("/memo")
    public String memo(Model model, Authentication auth) {
        Viewer viewer = viewers.current(auth);
        List<Long> ids = stars.starredItemIds(viewer.userId());
        List<ContentCard> starred = ids.isEmpty()
                ? new ArrayList<>()
                : new ArrayList<>(items.findCardsByIds(ids));
        starred.removeIf(i -> !visibility.canRead(i, viewer));
        starred.sort(Comparator.comparingInt(ContentCard::getSortOrder)
                .thenComparing(ContentCard::getTitle, Comparator.nullsLast(String::compareTo)));

        Map<String, List<ContentCard>> grouped = new LinkedHashMap<>();
        // 固定顺序：笔记 -> 八股 -> 算法 -> 项目 -> 面试，避免按枚举名字母序排成「算法/八股/笔记/项目」
        for (ContentKind k : new ContentKind[]{ContentKind.NOTE, ContentKind.BAGU,
                ContentKind.ALGO, ContentKind.PROJECT, ContentKind.INTERVIEW}) {
            for (ContentCard item : starred) {
                if (item.getKind() == k) {
                    grouped.computeIfAbsent(kindLabel(k), key -> new ArrayList<>()).add(item);
                }
            }
        }
        model.addAttribute("grouped", grouped);
        model.addAttribute("total", starred.size());
        model.addAttribute("basePathOf", basePathOf());
        model.addAttribute("tabActive", "memo");
        return "memo";
    }

    /** 模板里的链接前缀：必须带 contextPath（/app），否则点开就是 nginx 的 404。 */
    private java.util.function.Function<ContentKind, String> basePathOf() {
        String ctx = contextPath();
        return kind -> ctx + basePath(kind);
    }

    /** 分组顺序兼容已有的分页游标。 */
    public record ItemGroup(long id, String title, List<ContentCard> items) {}

    /** 附件卡携带笔记 ID，供列表删除时校验已确认的补充笔记。 */
    public record AttachedNote(Long id, String title, String slug, String size) {
    }

    /** 树超过这么多节点就改成「顶层 + 当前路径」，其余展开时再取。 */
    private static final int TREE_LAZY_OVER = 60;

    /** 双列书架先给八行，接近列表底部时再取较大的批次。 */
    private static final int FIRST_PAGE_ITEMS = 16;
    private static final int BATCH_ITEMS = 40;

    /** 小分区照旧整棵渲染；几百条内容的分区只给顶层和当前这条的路径。 */
    private List<NoteTreeService.Node> visibleTree(List<ContentCard> all, Set<Long> lockedIds, Long activeId) {
        List<NoteTreeService.Node> built = tree.build(all, lockedIds);
        return countNodes(built) > TREE_LAZY_OVER ? tree.pruned(built, activeId) : built;
    }

    private static int countNodes(List<NoteTreeService.Node> nodes) {
        int n = 0;
        for (NoteTreeService.Node node : nodes) {
            n += 1 + countNodes(node.children());
        }
        return n;
    }

    private String directory(Model model, List<ContentCard> cards, Set<Long> locked, Long active, Viewer viewer) {
        // 访客阅读公开文章时，目录属于作者；不能从访客的空书架懒加载。
        model.addAttribute("nodes", active != null && viewer.userId() == null
                ? tree.build(cards, locked) : visibleTree(cards, locked, active));
        model.addAttribute("activeId", active);
        model.addAttribute("starIds", stars.starredIds(viewer.userId()));
        model.addAttribute("bookmarkIds", bookmarks.ids(viewer.userId()));
        model.addAttribute("lastReadId", model.getAttribute("kind") instanceof ContentKind k ? positions.find(viewer.userId(), k) : null);
        return "fragments/tree :: nodes";
    }

    /** 展开某个分类时补它下面的条目（列表页的树只给了顶层）。走 /api 前缀，避免和 /{kind}/{slug} 抢路由。 */
    @GetMapping("/api/tree/{kind}")
    public String treeChildren(@PathVariable String kind,
                               @RequestParam(name = "parent") String parentSlug,
                               @RequestParam(name = "category", required = false) String categorySlug,
                               Model model, Authentication auth) {
        ContentKind k;
        try {
            k = ContentKind.valueOf(kind.toUpperCase(java.util.Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        Viewer viewer = viewers.current(auth);
        Set<Long> lockedIds = new LinkedHashSet<>();
        NoteCategory cat = viewer.userId() == null || categorySlug == null || categorySlug.isBlank()
                ? null : categories.find(viewer.userId(), categorySlug).orElse(null);
        boolean uncategorized = viewer.userId() != null && CategoryService.UNCATEGORIZED.equals(categorySlug);
        List<ContentCard> all = filtered(poolForListing(k, cat, uncategorized, viewer), viewer, lockedIds);

        Set<Long> parentIds = new LinkedHashSet<>();
        for (ContentCard i : all) {
            if (i.getParentId() != null) {
                parentIds.add(i.getParentId());
            }
        }
        List<ContentCard> leaves = new ArrayList<>();
        for (ContentCard i : all) {
            if (!parentIds.contains(i.getId())) {
                leaves.add(i);
            }
        }

        ContentCard root = null;
        for (ContentCard i : all) {
            if (parentSlug.equals(i.getSlug())) {
                root = i;
                break;
            }
        }
        if (root == null) {
            model.addAttribute("nodes", List.of());
        } else {
            List<ContentCard> kids = new ArrayList<>();
            for (ContentCard i : leaves) {
                if (root.getId().equals(i.getParentId())) {
                    kids.add(i);
                }
            }
            model.addAttribute("nodes", tree.build(kids, lockedIds));
        }
        model.addAttribute("activeId", null);
        model.addAttribute("basePath", contextPath() + (categorySlug == null || categorySlug.isBlank()
                ? basePath(k) : "/c/" + categorySlug));
        model.addAttribute("treeBase", contextPath() + "/api/tree/" + kind.toLowerCase(java.util.Locale.ROOT)
                + (categorySlug == null || categorySlug.isBlank() ? "" : "?category=" + categorySlug));
        model.addAttribute("starIds", stars.starredIds(viewer.userId()));
        model.addAttribute("bookmarkIds", bookmarks.ids(viewer.userId()));
        return "fragments/tree :: nodes";
    }

    /** 按父节点把列表拆成小节，小节顺序跟左侧树一致（sortOrder + 标题）。 */
    private List<ItemGroup> groups(List<ContentCard> all, List<ContentCard> leaves, boolean groupByRoot) {
        Map<Long, ContentCard> byId = new LinkedHashMap<>();
        for (ContentCard item : all) {
            byId.put(item.getId(), item);
        }

        Map<Long, List<ContentCard>> buckets = new LinkedHashMap<>();
        for (ContentCard leaf : leaves) {
            Long pid = leaf.getParentId();
            Long key = (pid != null && byId.containsKey(pid)) ? pid : 0L;
            if (groupByRoot && key != 0L) {
                Set<Long> ancestors = new LinkedHashSet<>();
                while (ancestors.add(key)) {
                    Long ancestor = byId.get(key).getParentId();
                    if (ancestor == null || !byId.containsKey(ancestor)) break;
                    key = ancestor;
                }
            }
            buckets.computeIfAbsent(key, k -> new ArrayList<>()).add(leaf);
        }
        // 目录即使还空着也占一个分组，新建完立刻能在列表上看到它
        for (ContentCard item : all) {
            if (item.isFolder()) {
                buckets.computeIfAbsent(item.getId(), k -> new ArrayList<>());
            }
        }

        List<ItemGroup> result = new ArrayList<>();
        buckets.keySet().stream()
                .filter(id -> id != 0L)
                .sorted(Comparator.comparingInt((Long id) -> byId.get(id).getSortOrder())
                        .thenComparing(id -> byId.get(id).getTitle(), Comparator.nullsLast(String::compareTo)))
                .forEach(id -> {
                    List<ContentCard> list = buckets.get(id);
                    result.add(new ItemGroup(id, byId.get(id).getTitle(), list));
                });
        if (buckets.containsKey(0L)) {
            result.add(new ItemGroup(0L, "未分组", buckets.get(0L)));
        }
        return result;
    }

    /** 我的笔记只列当前用户的条目，包括分页、搜索和目录。 */
    private List<ContentCard> poolForListing(ContentKind kind, NoteCategory category, boolean uncategorized,
                                             Viewer viewer) {
        Long ownerId = viewer.userId();
        if (ownerId == null) return List.of();
        if (uncategorized) return items.findCardsByOwnerUncategorized(ownerId);
        if (category != null) return items.findCardsByOwnerAndCategory(ownerId, category.getId());
        return items.findCardsByOwnerAndKind(ownerId, kind);
    }

    /** 能看的留下，只能看标题的收进 lockedIds。 */
    private List<ContentCard> filtered(List<ContentCard> pool, Viewer viewer, Set<Long> lockedIds) {
        List<ContentCard> kept = new ArrayList<>();
        for (ContentCard item : pool) {
            if (visibility.canRead(item, viewer)) {
                kept.add(item);
            } else if (visibility.isLocked(item, viewer)) {
                kept.add(item);
                lockedIds.add(item.getId());
            }
        }
        return kept;
    }

    /** 先找自己的，找不到再在推荐栏里按 slug 找一条能看的。 */
    private ContentItem resolve(ContentKind kind, String slug, Viewer viewer) {
        if (viewer.userId() != null) {
            Optional<ContentItem> mine = items.findByOwnerIdAndSlug(viewer.userId(), slug)
                    .filter(i -> i.getKind() == kind);
            if (mine.isPresent()) {
                return mine.get();
            }
        }
        List<ContentItem> candidates = items.findBySlugAndRecommendedTrueOrderByIdAsc(slug).stream()
                .filter(i -> i.getKind() == kind)
                .toList();
        Optional<ContentItem> readable = candidates.stream()
                .filter(i -> visibility.canRead(i, viewer))
                .findFirst();
        if (readable.isPresent()) {
            return readable.get();
        }
        // 内容存在但看不了：分清楚「没登录」和「登录了但没权限」，文案不一样
        if (!candidates.isEmpty()) {
            throw forbidden(viewer.authenticated() ? REASON_PERMISSION : REASON_LOGIN);
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }


    /** 副本沿 copied_from_id 往上找到最初那条，评论按它归并，所有人看到的是同一串。 */
    private long commentKeyOf(ContentItem item) {
        long key = item.getId();
        Long from = item.getCopiedFromId();
        int guard = 0;
        while (from != null && guard++ < 8) {
            key = from;
            ContentItem src = items.findById(from).orElse(null);
            from = src == null ? null : src.getCopiedFromId();
        }
        return key;
    }

    /** 403 的两种原因：没登录 / 登录了但这条不归你看。原因挂在 request 上，错误页据此换文案。 */
    public static final String REASON_LOGIN = "login";
    public static final String REASON_PERMISSION = "permission";

    private static ResponseStatusException forbidden(String reason) {
        var attrs = RequestContextHolder.getRequestAttributes();
        if (attrs != null) {
            attrs.setAttribute("errorReason", reason, RequestAttributes.SCOPE_REQUEST);
        }
        return new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    /** 同上，但不管类型（/star/{slug} 的路径里没有 kind）。 */
    private ContentItem resolveAnyKind(String slug, Viewer viewer) {
        if (viewer.userId() != null) {
            Optional<ContentItem> mine = items.findByOwnerIdAndSlug(viewer.userId(), slug);
            if (mine.isPresent()) {
                return mine.get();
            }
        }
        return items.findBySlugAndRecommendedTrueOrderByIdAsc(slug).stream()
                .filter(i -> visibility.canRead(i, viewer))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    /**
     * 应用挂在 /app 下（server.servlet.context-path），模板里的链接是字符串拼的，
     * 不像 @{} 那样自动补前缀，所以要显式带上。
     */
    private static String contextPath() {
        var attrs = RequestContextHolder.getRequestAttributes();
        if (attrs instanceof ServletRequestAttributes servletAttrs) {
            return servletAttrs.getRequest().getContextPath();
        }
        return "";
    }

    private static String kindLabel(ContentKind kind) {
        switch (kind) {
            case BAGU:
                return "八股";
            case INTERVIEW:
                return "面试";
            case ALGO:
                return "算法";
            case PROJECT:
                return "项目";
            default:
                return "闪念";
        }
    }

    /** 各 kind 的详情/树链接前缀，模板里用它拼 URL。 */
    private static String basePath(ContentKind kind) {
        switch (kind) {
            case BAGU:
                return "/bagu";
            case INTERVIEW:
                return "/interview";
            case ALGO:
                return "/algo";
            case PROJECT:
                return "/projects";
            default:
                return "/notes";
        }
    }
}
