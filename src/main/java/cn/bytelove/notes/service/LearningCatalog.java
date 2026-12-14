package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.repo.ContentItemRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

/** Both the picker and server-side scope resolution use the same owner-filtered tree. */
@Service
public class LearningCatalog {
    private final JdbcTemplate jdbc;
    private final ContentItemRepository items;
    private final ProjectMetaService projects;
    private final ObjectMapper mapper;

    public LearningCatalog(JdbcTemplate jdbc, ContentItemRepository items, ProjectMetaService projects, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.items = items;
        this.projects = projects;
        this.mapper = mapper;
    }

    record Revision(long owner, long id, String note, String project) {}
    record Row(long id, String slug, String title, String kind, Long parent, boolean folder,
               String category, String categoryName, boolean hasSheet, String opening, Revision revision) {}
    public record Group(String key, String name) {}
    public record Choice(long id, String slug, String title, String badge, List<Group> path) {
        public boolean within(String key) { return path.stream().anyMatch(g -> g.key().equals(key)); }
    }
    // Cache question counts only. A changed project explanation invalidates its count too.
    private final Map<Revision,Integer> counts = Collections.synchronizedMap(new LinkedHashMap<>(256,.75f,true) {
        @Override protected boolean removeEldestEntry(Map.Entry<Revision,Integer> entry) { return size() > 4096; }
    });

    public NoteReview review(long owner, ContentItem item) {
        if (!Objects.equals(item.getOwnerId(), owner) || item.isFolder()) return null;
        var review = NoteReview.fromNote(owner, item, mapper);
        if (review != null || item.getKind() != ContentKind.PROJECT) return review;
        return projects.findDoc(item.getId()).flatMap(ProjectView::parse)
                .map(project -> NoteReview.projectQuestions(owner, item, project)).orElse(null);
    }

    public List<Choice> list(long owner, boolean drill) {
        var rows = jdbc.query("""
                select i.id, i.slug, i.title, i.kind, i.parent_id, i.is_folder, c.id, c.name,
                       i.study_sheet is not null, left(i.body,180), i.xmin::text, m.xmin::text
                from content_item i
                left join note_category c on c.id=i.category_id and c.owner_id=i.owner_id
                left join project_meta m on m.item_id=i.id
                where i.owner_id=? and i.deleted_at is null
                order by i.updated_at desc, i.id desc
                """, (r,n) -> new Row(r.getLong(1), r.getString(2), r.getString(3), r.getString(4),
                r.getObject(5,Long.class), r.getBoolean(6), "c"+r.getLong(7),
                Objects.toString(r.getString(8),"未分类"), r.getBoolean(9), r.getString(10),
                new Revision(owner, r.getLong(1), r.getString(11), r.getString(12))), owner);
        var tree = rows.stream().collect(Collectors.toMap(Row::id, r -> r));
        var parents = rows.stream().map(Row::parent).filter(Objects::nonNull).collect(Collectors.toSet());
        var eligible = rows.stream().filter(r -> !r.folder())
                .filter(r -> !(parents.contains(r.id()) && (r.kind().equals("BAGU") || r.kind().equals("ALGO"))
                        && !r.hasSheet() && r.opening().length() < 80))
                .filter(r -> r.hasSheet() || r.revision().project() != null || NoteReview.usable(r.opening()))
                .toList();
        Map<Long,Integer> sizes = new HashMap<>();
        if (!drill) {
            var missing = new ArrayList<Long>();
            for (var row : eligible) {
                Integer size = counts.get(row.revision());
                if (size == null) missing.add(row.id());
                else sizes.put(row.id(), size);
            }
            for (int from=0; from<missing.size(); from+=200) {
                var ids = missing.subList(from, Math.min(from+200, missing.size()));
                for (var item : items.findByOwnerIdAndIdIn(owner, ids)) {
                    var review = review(owner,item);
                    int size = review == null ? 0 : review.questions().size();
                    sizes.put(item.getId(), size);
                    counts.put(tree.get(item.getId()).revision(),size);
                }
            }
        }
        var choices = new ArrayList<Choice>();
        for (var r : eligible) {
            int size = sizes.getOrDefault(r.id(),0);
            if (!drill && size == 0) continue;
            String badge = drill ? (r.kind().equals("PROJECT") ? "项目" : "笔记") : size+" 题";
            choices.add(new Choice(r.id(), r.slug(), r.title(), badge, path(r,tree)));
        }
        return choices;
    }

    static List<Group> path(Row row, Map<Long,Row> tree) {
        var result = new ArrayList<Group>();
        var seen = new HashSet<Long>();
        seen.add(row.id());
        var parent = row.parent();
        while (parent != null && seen.add(parent) && result.size() < 32) {
            var ancestor = tree.get(parent);
            if (ancestor == null || !row.category().equals(ancestor.category())) break;
            result.add(new Group("f"+parent, ancestor.title()));
            parent = ancestor.parent();
        }
        result.add(new Group(row.category(),row.categoryName()));
        Collections.reverse(result);
        return List.copyOf(result);
    }

    public List<String> search(long owner, String query) {
        String term = query.strip();
        if (term.isEmpty() || term.length()>80) return List.of();
        return jdbc.queryForList("""
                select i.slug from content_item i left join project_meta m on m.item_id=i.id
                where i.owner_id=? and i.deleted_at is null and not i.is_folder
                  and strpos(lower(concat_ws(' ',i.title,i.summary,i.body,i.study_sheet::text,m.doc::text)),lower(?))>0
                """, String.class, owner, term);
    }

    public static final int SAMPLE = 8;

    public List<NoteDrill.Source> sources(long owner, String scope, String focus, long seed, AgentNoteContext context) {
        var pool = list(owner,true).stream().filter(c -> c.within(scope)).collect(Collectors.toCollection(ArrayList::new));
        if (pool.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "范围已失效，请重新选择。");
        Collections.shuffle(pool, new Random(seed));
        if (!focus.isBlank()) {
            var hits = new HashSet<>(search(owner,focus));
            pool.sort(Comparator.comparing(c -> !hits.contains(c.slug())));
        }
        var sample = pool.stream().limit(SAMPLE).toList();
        var selected = items.findByOwnerIdAndIdIn(owner, sample.stream().map(Choice::id).toList())
                .stream().collect(Collectors.toMap(ContentItem::getId, i -> i));
        int budget = Math.min(7000, 14400 / sample.size());
        var sources = new ArrayList<NoteDrill.Source>();
        for (var choice : sample) {
            var item = selected.get(choice.id());
            if (item == null || item.isFolder()) throw new ResponseStatusException(HttpStatus.GONE, "目录已变化，请重新出题。");
            var source = NoteDrill.source(item, context.material(item), focus, budget);
            if (!source.text().isBlank()) sources.add(source);
        }
        return List.copyOf(sources);
    }
}
