package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentCard;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.AgentNoteContext;
import cn.bytelove.notes.service.CategoryService;
import cn.bytelove.notes.service.ContentStarService;
import cn.bytelove.notes.service.LibraryService;
import cn.bytelove.notes.service.NoteSemanticSearch;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Only the authenticated account supplies an owner. The browser and the model supply filters. */
@Service
public class AgentDirectory {
    public record Page(String scope, String rate, String tag, List<Long> ids) {
        public Page(String scope, String rate, String tag) { this(scope, rate, tag, null); }
        boolean selection() {
            return "selection:batch".equals(scope) || "selection:ordinal".equals(scope) || "selection:previous".equals(scope) || "selection:search".equals(scope);
        }
    }

    // Order follows the response the reader saw, even if tools fetched the cards in a different order.
    static List<String> displayedIds(String answer, Collection<Map<String,String>> sources) {
        var positions = new LinkedHashMap<String,Integer>();
        for (var source : sources) {
            String id = source.get("noteId");
            if (id == null) continue;
            // A preamble such as [1]–[6] must not move the sixth result into second place.
            String marker = "[" + source.get("id") + "]";
            String title = source.get("title");
            int pos = title.isBlank() ? -1 : answer.indexOf(title);
            int citation = answer.indexOf(marker);
            if (pos < 0) pos = citation;
            else if (citation >= 0) {
                int paired = answer.indexOf(marker, pos + title.length());
                if (paired >= 0) {
                    int nearby = answer.lastIndexOf(title, paired);
                    if (paired - nearby - title.length() <= 18) pos = nearby;
                }
            }
            if (pos >= 0) positions.put(id,pos);
        }
        return positions.keySet().stream().sorted(Comparator.comparingInt(positions::get)).toList();
    }

    private Shelf selection(long owner, Page page) {
        var ids = page.ids();
        if (ids == null || ids.isEmpty() || ids.size() > 500 || ids.stream().anyMatch(Objects::isNull)
                || new HashSet<>(ids).size() != ids.size()) return null;
        var owned = new HashMap<Long,ContentCard>();
        for (var c : items.findOwnedSelection(owner, ids)) owned.put(c.getId(), c);
        if (ids.size() != owned.size()) return null;
        String name = switch (page.scope()) {
            case "selection:search" -> "本次搜索结果";
            case "selection:ordinal" -> "指定的笔记";
            default -> "之前列出的笔记";
        };
        return new Shelf(name,null,false,ids.stream().map(owned::get).toList());
    }
    private final ContentItemRepository items;
    private final LibraryService library;
    private final CategoryService categories;
    private final ContentStarService stars;
    private final JdbcTemplate jdbc;

    public AgentDirectory(ContentItemRepository items, LibraryService library, CategoryService categories,
                          ContentStarService stars, JdbcTemplate jdbc) {
        this.items = items;
        this.library = library;
        this.categories = categories;
        this.stars = stars;
        this.jdbc = jdbc;
    }

    // Resolve unambiguous personal category names against this account only, never a global slug.
    public Page target(long owner, Page current, String question) {
        if (question.length() > 512 || question.matches("(?s).*(?:这里|本页|当前页|当前目录|这个目录|所有笔记|全部笔记|所有分类).*"))
            return current;
        var named = categories.of(owner).stream()
                .filter(c -> c.getName().length() >= 2 && question.contains(c.getName()))
                .filter(c -> !LibraryService.VIEWS.containsValue(c.getName()) || question.contains("分类"))
                .toList();
        if (named.size() != 1) return current;
        String key = "category:" + named.getFirst().getSlug();
        return current != null && key.equals(current.scope()) ? current : new Page(key,null,null);
    }

    private record Shelf(String name, String view, boolean projects, List<ContentCard> cards) {}

    private Shelf resolve(long owner, String key) {
        if (key == null || key.length() > 100) return null;
        if (key.startsWith("view:")) {
            String view = key.substring(5);
            String name = LibraryService.VIEWS.get(view);
            return name == null ? null : new Shelf(name, view, false, items.findLibraryCards(owner));
        }
        if (key.startsWith("kind:")) {
            for (var kind : ContentKind.values()) {
                if (kind.name().equalsIgnoreCase(key.substring(5)))
                    return new Shelf(kind.getLabel(), null, kind == ContentKind.PROJECT, items.findCardsByOwnerAndKind(owner, kind));
            }
        }
        if (!key.startsWith("category:")) return null;
        String slug = key.substring(9);
        if (CategoryService.UNCATEGORIZED.equals(slug))
            return new Shelf("未分类", null, false, items.findCardsByOwnerUncategorized(owner));
        return categories.find(owner,slug).map(c -> new Shelf(c.getName(), null, c.getKind() == ContentKind.PROJECT,
                items.findCardsByOwnerAndCategory(owner,c.getId()))).orElse(null);
    }

    @Transactional(readOnly = true)
    public Map<String,Object> lookup(long owner, Page page, String tool, JsonNode args,
                                    Map<String,Map<String,String>> sources) {
        return lookup(owner,page,tool,args,sources,null);
    }

    @Transactional(readOnly = true)
    public Map<String,Object> lookup(long owner, Page page, String tool, JsonNode args,
                                    Map<String,Map<String,String>> sources, Batch batch) {
        if (batch != null && batch.started()) return Map.of("error","本轮已取得分批资料。");
        boolean selected = page != null && page.selection();
        String key = selected ? "current" : args.path("scope").asText("current").strip();
        boolean current = "current".equals(key);
        if (current && page == null) return Map.of("error","未提供当前目录。请确认分类或领域，不能默认扩大范围。");
        if (current) key = page.scope();
        var shelf = selected ? selection(owner,page) : resolve(owner, key);
        if (selected && shelf == null) return Map.of("error","这组笔记已不可用，请刷新列表后再试。");
        if (shelf == null) return Map.of("error","目录不可用，请用 list_categories 确认自己的分类。");

        boolean expanded = !selected && "view:all".equals(key) && args.path("expanded").asBoolean(false);
        boolean filtered = !selected && !expanded && (current || page != null && key.equals(page.scope()));
        String rate = filtered ? page.rate() : null;
        String tag = filtered ? page.tag() : null;
        if (rate != null && PublicController.pickRate(rate) == null || tag != null && tag.length() > 128)
            return Map.of("error","筛选条件无效");
        String query = args.path("query").asText("").strip();
        if (query.length() > 100) return Map.of("error","搜索词过长");
        var all = shelf.cards();
        var index = library.index(owner, all);
        List<ContentCard> cards = all;
        if (!selected) {
            var marked = stars.starredIds(owner);
            var main = PublicController.mainCards(all,new LinkedHashMap<>());
            main.removeIf(c -> !Objects.equals(owner,c.getOwnerId()) || !index.sources().containsKey(c.getId())
                    || !index.matches(shelf.view(),c,marked)
                    || tag != null && !index.labels().getOrDefault(c.getId(),List.of()).contains(tag));
            var leaves = PublicController.byRate(main,rate,marked);
            cards = PublicController.groups(all,leaves,shelf.projects()).stream()
                    .flatMap(g -> g.items().stream()).toList();
        }

        if (!query.isEmpty() && !cards.isEmpty()) {
            var hits = new HashSet<>(jdbc.queryForList("""
                    select i.id from content_item i left join project_meta p on p.item_id=i.id
                    where i.owner_id=? and i.deleted_at is null and not i.is_folder and i.id=any(?)
                    and strpos(lower(concat_ws(' ',i.title,i.summary,note_body_text(i.body,i.study_sheet),p.doc::text)),lower(?))>0
                    """, Long.class,owner,ids(cards),query));
            // Only after the user agrees to broaden a failed search. Keep both parts, in order,
            // allow a short gap, and never interpret user-provided punctuation as a regex.
            if (expanded && hits.isEmpty() && query.matches("[一-鿿]{4,12}")) {
                StringJoiner pattern = new StringJoiner("|");
                for (int i=2; i<=query.length()-2; i++)
                    pattern.add(query.substring(0,i) + ".{1,8}" + query.substring(i));
                hits.addAll(jdbc.queryForList("""
                        select i.id from content_item i left join project_meta p on p.item_id=i.id
                        where i.owner_id=? and i.deleted_at is null and not i.is_folder and i.id=any(?)
                        and concat_ws(' ',i.title,i.summary,note_body_text(i.body,i.study_sheet),p.doc::text) ~ ?
                        """, Long.class,owner,ids(cards),pattern.toString()));
            }
            cards = cards.stream().filter(c -> hits.contains(c.getId()) || index.labels().getOrDefault(c.getId(), List.of())
                    .stream().anyMatch(l -> l.toLowerCase(Locale.ROOT).contains(query.toLowerCase(Locale.ROOT)))).toList();
        }
        boolean read = "read_notes".equals(tool);
        boolean titles = "list_notes".equals(tool);
        int offset = args.path("offset").asInt(0);
        int limit = titles ? 40 : 12;
        int total = cards.size();
        boolean summarize = batch != null && batch.requested && !read && !titles && offset == 0
                && (total > 12 || selected && "selection:batch".equals(key));
        if (summarize) {
            if (total > 500) return Map.of("error","逐篇概括最多选择 500 篇，请缩小范围。");
            limit = 24;
            batch.remaining = cards.stream().skip(limit).map(c -> c.getId().toString()).toList();
        }
        if (read) {
            JsonNode slugs = args.path("slugs");
            if (!slugs.isArray() || slugs.isEmpty() || slugs.size()>8)
                return Map.of("error","请选择当前目录中的 1 至 8 篇笔记。");
            Set<String> requested = new LinkedHashSet<>();
            for (var slug : slugs) requested.add(slug.asText());
            cards = cards.stream().filter(c -> requested.contains(c.getSlug())).toList();
            if (cards.size()!=requested.size()) return Map.of("error","所选笔记不在本次可读列表内。");
        } else {
            if (offset < 0 || offset > total) return Map.of("error","分页位置无效");
            cards = cards.subList(offset,Math.min(offset+limit,total));
        }
        Map<Long,String> excerpts = new HashMap<>(), images = new HashMap<>();
        if (!titles && !cards.isEmpty()) {
            int size = read ? 3200 : 480;
            jdbc.query("""
                    select i.id,left(concat_ws(E'\\n',nullif(note_body_text(i.body,i.study_sheet),''),p.doc::text),?),i.body
                    from content_item i left join project_meta p on p.item_id=i.id
                    where i.owner_id=? and i.id=any(?) and i.deleted_at is null and not i.is_folder
                    """, rs -> {
                        excerpts.put(rs.getLong(1),rs.getString(2));
                        if (batch != null) images.put(rs.getLong(1),imageRefs(rs.getString(3)));
                    },size+1,owner,ids(cards));
            if (excerpts.size()!=cards.size()) return Map.of("error","列表已变动，请重新获取。");
        }
        List<Map<String,Object>> rows = new ArrayList<>();
        for (var c : cards) {
            var row = new LinkedHashMap<String,Object>();
            row.put("title",c.getTitle());
            row.put("slug",c.getSlug());
            if (!titles) {
                String refs = images.getOrDefault(c.getId(),"");
                if (!refs.isEmpty()) row.put("_ocr",Map.of("owner_id",owner,"id",c.getId(),"body",refs));
                row.put("summary",Objects.toString(c.getSummary(),""));
                row.put("excerpt",AgentNoteContext.clip(excerpts.get(c.getId()),read ? 3200 : 480));
            }
            var path = NoteSemanticSearch.notePath(c.getSlug(), c.getKind().name());
            var source = sources.computeIfAbsent(path, k -> Map.of("id",String.valueOf(sources.size()+1),
                    "title",c.getTitle(),"path",k,"noteId",c.getId().toString()));
            row.put("source", Map.of("id",source.get("id")));
            rows.add(row);
        }
        var result = new LinkedHashMap<String,Object>();
        result.put("scope",key);
        result.put("name",shelf.name());
        if (tag!=null) result.put("tag",tag);
        if (rate!=null) result.put("rate",rate);
        result.put("total",total);
        if (summarize) result.put("batch",true);
        else if (!read && offset+rows.size()<total) result.put("nextOffset",offset+rows.size());
        result.put("results",rows);
        return result;
    }

    // A snapshot lives in one chat only. A continuation is an untrusted selection,
    // checked again by findOwnedSelection including deletions, even for the last page.
    static final class Batch {
        private final boolean requested;
        private List<String> remaining;
        Batch(Page page, String question) {
            requested = page != null && "selection:batch".equals(page.scope())
                    || question.matches("(?s).*(?:逐篇|分批|每[条篇]|各自|分别|全部概括|都讲了什么|总结.{0,10}(?:整个|所有|全部|目录|分类|搜索结果)).*")
                    && !question.matches("(?s).*(?:第|前|后|只看|只要|只读)\\s*[0-9一二三四五六七八九十]+.*");
        }
        boolean started() { return remaining != null; }
        void finish(Map<String,Object> out) {
            if (started() && !remaining.isEmpty()) out.put("directoryNext",remaining);
        }
    }

    private static final java.util.regex.Pattern IMAGE = java.util.regex.Pattern.compile(
            "!\\[[^\\]\\n]*\\]\\(/app/media/((?:redis|mysql|java-ch7)/[0-9]{2}(?:-clean)?\\.(?:png|gif|webp))\\)");

    static String imageRefs(String body) {
        if (body == null || !body.contains("/app/media/")) return "";
        return IMAGE.matcher(body).results().map(m -> m.group(1)).distinct().limit(150)
                .map(path -> "![](/app/media/" + path + ")").collect(java.util.stream.Collectors.joining("\n"));
    }

    private static Long[] ids(List<ContentCard> cards) {
        return cards.stream().map(ContentCard::getId).toArray(Long[]::new);
    }
}
