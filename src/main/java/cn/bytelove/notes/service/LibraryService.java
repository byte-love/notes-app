package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentCard;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** 只对本人的书架做聚合。领域、快捷入口均不改变原分类、排序或笔记地址。 */
@Service
public class LibraryService {
    private final JdbcTemplate jdbc;
    private final TagService tags;
    private static final Pattern AI_TITLE = Pattern.compile(
            "(?i)人工智能|大模型|智能体|langchain|langgraph|deepseek|(?<![a-z])(AI|RAG|LLM|GPT)(?![a-z])");
    public static final Map<String,String> VIEWS = Map.of(
            "all", "全部笔记", "ai", "人工智能", "code", "编程技术", "prep", "面试准备", "stars", "我的收藏",
            "math","数学", "other","综合", "review","待核对");

    // 仅在单领域页省略已由导航表达的同义词，不改变标签存储、检索和跨领域列表。
    public static Set<String> scopeLabels(String scope) {
        return switch (scope == null ? "" : scope) {
            case "ai" -> Set.of("AI", "人工智能");
            case "code", "math", "other" -> Set.of(VIEWS.get(scope));
            default -> Set.of();
        };
    }

    public LibraryService(JdbcTemplate jdbc, TagService tags) {
        this.jdbc = jdbc;
        this.tags = tags;
    }

    public record Source(String slug, String name) {}
    public record Domain(String name, String manual, String reason, boolean pending) {}
    public record Index(Map<Long,Source> sources, Map<Long,List<String>> labels,
                        Map<Long,List<String>> personal, Map<Long,Domain> domains) {
        public boolean matches(String view, ContentCard item, Set<Long> stars) {
            if (view == null) return true;
            List<String> ts = labels.getOrDefault(item.getId(), List.of());
            var domain = domains.get(item.getId());
            if ("review".equals(view)) return domain != null && domain.pending;
            if (domain != null && !Set.of("all","prep","stars").contains(view))
                return view.equals(DomainRules.area(domain.name));
            return switch (view) {
                case "all" -> true;
                case "stars" -> stars.contains(item.getId());
                case "ai" -> ts.contains("AI") || ts.contains("人工智能");
                case "prep" -> ts.contains("面试") || ts.contains("面试准备");
                case "code" -> ts.contains("编程技术") || ts.contains("八股") || ts.contains("算法");
                default -> false;
            };
        }

        public Map<String,Integer> counts(List<ContentCard> cards) {
            Map<String,Integer> counts = new TreeMap<>();
            for (var card : cards)
                for (String tag : labels.getOrDefault(card.getId(), List.of())) counts.merge(tag, 1, Integer::sum);
            Map<String,Integer> sorted = new LinkedHashMap<>();
            counts.entrySet().stream().sorted(Map.Entry.<String,Integer>comparingByValue().reversed())
                    .forEach(e -> sorted.put(e.getKey(), e.getValue()));
            return sorted;
        }
    }

    public Index index(long owner, List<ContentCard> cards) {
        Map<Long,Source> sources = new HashMap<>();
        Map<Long,Domain> domains = new HashMap<>();
        Map<Long,List<String>> personal = new HashMap<>();
        if (cards.isEmpty()) return new Index(sources, Map.of(), personal, domains);
        var ids = cards.stream().map(ContentCard::getId).toList();
        jdbc.query("""
            select i.id, c.slug, c.name, l.label,d.manual,d.reviewed,d.suggested,d.evidence,
                   d.needs_review,d.source_time=i.updated_at as fresh from content_item i
            left join library_domain d on d.owner_id=i.owner_id and d.item_id=i.id
            left join note_category c on c.id=i.category_id and c.owner_id=i.owner_id
            left join note_personal_label l on l.item_id=i.id and l.owner_id=i.owner_id
            where i.owner_id=? and i.deleted_at is null and i.id=any(?) order by l.label
            """, rs -> {
                long id = rs.getLong(1);
                sources.put(id, rs.getString(2) == null ? new Source(CategoryService.UNCATEGORIZED, "未分类")
                        : new Source(rs.getString(2), rs.getString(3)));
                boolean fresh = rs.getBoolean("fresh");
                String manual = rs.getString("manual");
                String reviewed = fresh ? rs.getString("reviewed") : null;
                String name = manual != null ? manual : reviewed != null ? reviewed : fresh ? rs.getString("suggested") : null;
                if (name != null) {
                    boolean pending = manual == null && reviewed == null && rs.getBoolean("needs_review");
                    String reason = manual != null ? "你已指定此领域，编辑原笔记不会覆盖。" :
                            reviewed != null ? "已由 DeepSeek 核对标题和摘录。" : rs.getString("evidence");
                    domains.put(id,new Domain(name,manual,reason,pending));
                }
                if (rs.getString(4) != null)
                    personal.computeIfAbsent(id, k -> new ArrayList<>()).add(rs.getString(4));
            }, owner, ids.toArray(Long[]::new));
        Map<Long,List<String>> automatic = tags.of(ids);
        Map<Long,List<String>> labels = new HashMap<>();
        for (var item : cards) {
            Long id = item.getId();
            Source source = sources.get(id);
            if (source == null) continue;
            var own = personal.getOrDefault(id,List.of());
            Domain domain = domains.get(id);
            var terms = new LinkedHashSet<>(labelsFor(item.getKind().name(), source.name(), item.getTitle(),
                    own, automatic.getOrDefault(id,List.of())));
            if (domain != null) {
                if (!own.contains("AI") && !"ai".equals(DomainRules.area(domain.name))) terms.remove("AI");
                if ("ai".equals(DomainRules.area(domain.name))) terms.add("AI");
                terms.add(domain.name);
            }
            labels.put(id, List.copyOf(terms));
        }
        return new Index(sources, labels, personal, domains);
    }

    static List<String> labelsFor(String kind, String category, String title,
                                  List<String> personal, List<String> automatic) {
        Set<String> out = new LinkedHashSet<>(personal);
        String text = Objects.toString(title, "");
        if ("BAGU".equals(kind)) out.add("八股");
        if ("ALGO".equals(kind)) out.add("算法");
        if ("INTERVIEW".equals(kind) || "BAGU".equals(kind) || "PROJECT".equals(kind)
                || text.contains("面试") || out.contains("八股")) out.add("面试");
        if (AI_TITLE.matcher(category).find() || AI_TITLE.matcher(text).find()) out.add("AI");
        out.addAll(automatic);
        return List.copyOf(out);
    }

    public int pendingCount(long owner) {
        return jdbc.queryForObject("""
                select count(*) from library_domain d join content_item i on i.id=d.item_id and i.owner_id=d.owner_id
                where d.owner_id=? and d.manual is null and d.reviewed is null and d.needs_review
                  and i.deleted_at is null and i.updated_at=d.source_time and not i.is_folder
                  and (i.supplement_of_id is null or i.supplement_of_id=i.id)
                  and not exists(select from content_item ch where ch.owner_id=i.owner_id and ch.parent_id=i.id and ch.deleted_at is null)
                """,Integer.class,owner);
    }

    public boolean enabled(long owner) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from library_domain_user where owner_id=?)",Boolean.class,owner));
    }

    @Transactional
    public void replace(long owner, long id, String input, String domain) {
        if (domain != null && !domain.isEmpty() && !DomainRules.NAMES.contains(domain))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        Set<String> values = new LinkedHashSet<>();
        for (String part : input.split("[,，、\n]")) {
            String label = part.strip();
            if (label.isEmpty()) continue;
            if (label.length() > 24 || label.chars().anyMatch(Character::isISOControl))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            values.add(label);
        }
        if (values.size() > 10) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (jdbc.queryForList("select id from content_item where id=? and owner_id=? and deleted_at is null "
                + "and not is_folder for update", Long.class, id, owner).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (domain != null) {
            if (domain.isEmpty()) {
                jdbc.update("update library_domain set manual=null where item_id=? and owner_id=?", id,owner);
            } else {
                jdbc.update("""
                    insert into library_domain (item_id,owner_id,manual) values (?,?,?)
                    on conflict (owner_id,item_id) do update set manual=excluded.manual
                    """,id,owner,domain);
            }
        }
        jdbc.update("delete from note_personal_label where item_id=? and owner_id=?", id, owner);
        for (String label : values)
            jdbc.update("insert into note_personal_label (item_id,owner_id,label) values (?,?,?)", id, owner, label);
    }
}
