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
        EDUCATION("education", "学科教育"),
        TECHNOLOGY("technology", "计算机与技术"),
        LAW("law", "法律"),
        SKILLS("skills", "职业技能"),
        OTHER("other", "其他");

        private final String key;
        private final String label;

        Area(String key, String label) {
            this.key = key;
            this.label = label;
        }

        public String key() { return key; }
        public String label() { return label; }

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
    public record Listing(List<Area> areas, Area selected, List<Section> sections, int count) {}

    public Listing browse(Map<ContentKind, List<Card>> cards, Area requested, String query) {
        Map<Long, Topic> topics = new HashMap<>();
        jdbc.query("select content_id, area, subject, material_type from plaza_topic", rs -> {
            topics.put(rs.getLong("content_id"),
                    new Topic(Area.parse(rs.getString("area")), rs.getString("subject"), rs.getString("material_type")));
        });
        var grouped = new EnumMap<Area, Map<String, List<Entry>>>(Area.class);
        for (ContentKind kind : List.of(ContentKind.BAGU, ContentKind.ALGO, ContentKind.PROJECT, ContentKind.INTERVIEW, ContentKind.NOTE)) {
            for (Card card : cards.getOrDefault(kind, List.of())) {
                Topic fallback = kind == ContentKind.NOTE
                        ? new Topic(Area.OTHER, "笔记", "笔记")
                        : new Topic(Area.TECHNOLOGY, kind.getLabel(), "");
                Topic topic = topics.getOrDefault(card.item().getId(), fallback);
                grouped.computeIfAbsent(topic.area(), key -> new LinkedHashMap<>())
                        .computeIfAbsent(topic.subject(), key -> new ArrayList<>())
                        .add(new Entry(card, topic));
            }
        }

        List<Area> areas = List.copyOf(grouped.keySet());
        Area selected = requested != null && grouped.containsKey(requested) ? requested : null;
        String[] terms = query.toLowerCase(Locale.ROOT).split("(?U)\\s+");
        List<Section> sections = new ArrayList<>();
        int count = 0;
        for (var area : grouped.entrySet()) {
            if (selected != null && selected != area.getKey()) continue;
            for (var subject : area.getValue().entrySet()) {
                List<Entry> entries = subject.getValue().stream()
                        .filter(entry -> matches(entry, terms)).toList();
                if (entries.isEmpty()) continue;
                sections.add(new Section(area.getKey(), subject.getKey(), entries));
                count += entries.size();
            }
        }
        return new Listing(areas, selected, sections, count);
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
