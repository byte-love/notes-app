package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.service.RecommendService.Card;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class PlazaCatalog {
    private final JdbcTemplate jdbc;

    public PlazaCatalog(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public enum Area {
        EDUCATION("education", "学科教育", "数学", "语文", "英语", "物理", "化学", "生物", "政治", "历史", "地理"),
        TECHNOLOGY("technology", "计算机与技术", "前端", "后端", "测试", "运维", "AI", "小程序", "算法", "项目实践", "综合技术"),
        LAW("law", "法律", "劳动法", "合同案例", "民商法", "刑法", "行政法"),
        SKILLS("skills", "职业技能", "产品设计", "数据分析", "运营", "办公技能"),
        OTHER("other", "其他", "通用笔记");

        private final String key;
        private final String label;
        private final List<String> subjects;

        Area(String key, String label, String... subjects) {
            this.key = key;
            this.label = label;
            this.subjects = List.of(subjects);
        }

        public String key() { return key; }
        public String label() { return label; }
        public List<String> subjects() { return subjects; }

        public static Area parse(String key) {
            for (Area area : values()) {
                if (area.key.equals(key)) return area;
            }
            return null;
        }
    }

    public record Topic(Area area, String subject, String format) {}
    public record Entry(Card card, Topic topic) {}
    public record Section(Area area, String subject, List<Entry> entries) {}
    public record Listing(List<Area> areas, Area selected, List<String> subjects, String selectedSubject,
                          List<Section> sections, int count) {}

    public Listing browse(Map<ContentKind, List<Card>> cards, Area requested, String subjectFilter, String query) {
        Map<Long, Topic> topics = new HashMap<>();
        jdbc.query("""
                select topic.content_id, topic.area, topic.subject, topic.material_type
                from plaza_topic topic join content_item item on item.id = topic.content_id
                where item.recommended and item.visibility = 'PUBLIC' and item.deleted_at is null
                """, rs -> {
            topics.put(rs.getLong("content_id"),
                    new Topic(Area.parse(rs.getString("area")), rs.getString("subject"), rs.getString("material_type")));
        });
        var grouped = new EnumMap<Area, Map<String, List<Entry>>>(Area.class);
        for (ContentKind kind : List.of(ContentKind.BAGU, ContentKind.ALGO, ContentKind.PROJECT, ContentKind.INTERVIEW, ContentKind.NOTE)) {
            for (Card card : cards.getOrDefault(kind, List.of())) {
                Topic fallback = switch (kind) {
                    case NOTE -> new Topic(Area.OTHER, "通用笔记", "");
                    case ALGO -> new Topic(Area.TECHNOLOGY, "算法", "");
                    case PROJECT -> new Topic(Area.TECHNOLOGY, "项目实践", "");
                    default -> new Topic(Area.TECHNOLOGY, "综合技术", kind.getLabel());
                };
                Topic topic = topics.getOrDefault(card.item().getId(), fallback);
                grouped.computeIfAbsent(topic.area(), key -> new LinkedHashMap<>())
                        .computeIfAbsent(topic.subject(), key -> new ArrayList<>())
                        .add(new Entry(card, topic));
            }
        }

        List<Area> areas = List.copyOf(grouped.keySet());
        Area selected = requested != null && grouped.containsKey(requested) ? requested : null;
        List<String> subjects = selected == null ? List.of() : subjectsIn(selected, grouped.get(selected));
        String selectedSubject = subjectFilter != null && subjects.contains(subjectFilter) ? subjectFilter : null;
        String[] terms = query.toLowerCase(Locale.ROOT).split("(?U)\\s+");
        List<Section> sections = new ArrayList<>();
        int count = 0;
        for (var area : grouped.entrySet()) {
            if (selected != null && selected != area.getKey()) continue;
            for (String subject : subjectsIn(area.getKey(), area.getValue())) {
                if (selectedSubject != null && !selectedSubject.equals(subject)) continue;
                List<Entry> entries = area.getValue().get(subject).stream()
                        .filter(entry -> matches(entry, terms)).toList();
                if (entries.isEmpty()) continue;
                sections.add(new Section(area.getKey(), subject, entries));
                count += entries.size();
            }
        }
        return new Listing(areas, selected, subjects, selectedSubject, sections, count);
    }

    private static List<String> subjectsIn(Area area, Map<String, List<Entry>> subjects) {
        var ordered = new java.util.LinkedHashSet<>(area.subjects());
        ordered.addAll(subjects.keySet());
        ordered.retainAll(subjects.keySet());
        return List.copyOf(ordered);
    }

    public static Topic classifiedTopic(String areaKey, String subject, String format) {
        Area area = Area.parse(areaKey);
        return area != null && area.subjects().contains(subject) ? new Topic(area, subject, format) : null;
    }

    public static String classificationPrompt() {
        return java.util.Arrays.stream(Area.values())
                .map(area -> area.label() + "（" + area.key() + "）：" + String.join("、", area.subjects()))
                .collect(java.util.stream.Collectors.joining("\n"));
    }

    public void assignTopic(long contentId, Topic topic) {
        if (topic == null) return;
        jdbc.update("""
                insert into plaza_topic (content_id, area, subject, material_type) values (?, ?, ?, ?)
                on conflict (content_id) do nothing
                """, contentId, topic.area().key(), topic.subject(), topic.format());
    }

    public Topic topicFor(long id) {
        return jdbc.query("select area, subject, material_type from plaza_topic where content_id = ?",
                rs -> rs.next() ? new Topic(Area.parse(rs.getString("area")), rs.getString("subject"),
                        rs.getString("material_type")) : null, id);
    }

    private static boolean matches(Entry entry, String[] terms) {
        var item = entry.card().item();
        Topic topic = entry.topic();
        String text = String.join(" ", item.getTitle(), item.getSummary() == null ? "" : item.getSummary(),
                topic.area().label(), topic.subject(), topic.format(), String.join(" ", entry.card().previewTitles()))
                .toLowerCase(Locale.ROOT);
        for (String term : terms) {
            if (!text.contains(term)) return false;
        }
        return true;
    }
}
