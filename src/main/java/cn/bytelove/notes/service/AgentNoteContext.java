package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.repo.ContentItemRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

@Service
public class AgentNoteContext {
    private static final int EXCERPT_SIZE = 1200;

    private final ContentItemRepository items;
    private final ProjectMetaService projects;

    public AgentNoteContext(ContentItemRepository items, ProjectMetaService projects) {
        this.items = items;
        this.projects = projects;
    }

    public Optional<ContentItem> find(long owner, String slug) {
        if (slug == null || slug.isBlank()) return Optional.empty();
        return items.findByOwnerIdAndSlug(owner, slug.strip()).filter(item -> !item.isFolder());
    }

    public record Material(String body, String projectDetails) {}

    public Material material(ContentItem item) {
        var project = item.getKind() == ContentKind.PROJECT
                ? projects.findDoc(item.getId()).flatMap(ProjectView::parse)
                : Optional.<ProjectView>empty();
        String details = project.map(view -> {
            var text = new StringBuilder();
            append(text, "简介", view.subtitle());
            append(text, "角色", view.role());
            append(text, "技术栈", String.join("、", view.stack()));
            append(text, "背景", view.problem());
            for (var action : view.actions()) {
                append(text, "实现", action.text());
                append(text, "注解", action.note());
            }
            view.results().forEach(result -> append(text, "结果", result.text()));
            return text.toString();
        }).orElse("");
        return new Material(Objects.toString(item.getBody(), ""), details);
    }

    private static void append(StringBuilder text, String label, String value) {
        if (value != null && !value.isBlank()) text.append(label).append("：").append(value).append('\n');
    }

    public record Match(ContentItem item, String excerpt) {}

    public record Related(List<Match> matches, List<Map<String, String>> candidates) {}

    public boolean isRelated(ContentItem current, ContentItem item) {
        return current.getId().equals(item.getId())
                || current.getId().equals(item.getParentId())
                || current.getId().equals(item.getSupplementOfId())
                || item.getId().equals(current.getSupplementOfId())
                || current.getKind() == ContentKind.PROJECT && projects.docsOf(current.getId()).contains(item.getSlug());
    }

    private List<ContentItem> linkedNotes(ContentItem current) {
        List<String> slugs = current.getKind() == ContentKind.PROJECT ? projects.docsOf(current.getId()) : List.of();
        // The nonempty parameter works for both projects and notes without explicit links.
        return items.findAgentRelated(current.getOwnerId(), current.getId(),
                current.getSupplementOfId(), slugs.isEmpty() ? List.of(current.getSlug()) : slugs, PageRequest.of(0, 30));
    }

    public List<NoteDrill.Source> drillSources(ContentItem current, String focus) {
        var sources = new ArrayList<NoteDrill.Source>();
        sources.add(NoteDrill.source(current, material(current), focus, 7000));
        if (current.getKind() == ContentKind.PROJECT) {
            linkedNotes(current).stream().limit(8)
                    .map(item -> NoteDrill.source(item, material(item), focus, 950))
                    .filter(source -> !source.text().isBlank()).forEach(sources::add);
        }
        return List.copyOf(sources);
    }

    public Related related(ContentItem current, String query) {
        var linked = linkedNotes(current);
        var terms = Arrays.stream(query.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}_-]+"))
                .filter(term -> term.length() >= 2).distinct().limit(12).toList();
        var matches = new ArrayList<Match>();
        String currentExcerpt = excerpt(material(current), terms);
        if (!currentExcerpt.isEmpty()) matches.add(new Match(current, currentExcerpt));
        for (var item : linked) {
            String excerpt = excerpt(material(item), terms);
            if (excerpt.isEmpty() && terms.stream().anyMatch(item.getTitle().toLowerCase(Locale.ROOT)::contains)) {
                excerpt = clip(item.getBody(), EXCERPT_SIZE);
            }
            if (!excerpt.isEmpty()) matches.add(new Match(item, excerpt));
            if (matches.size() >= 6) break;
        }
        return new Related(matches, linked.stream()
                .map(item -> Map.of("slug", item.getSlug(), "title", item.getTitle())).toList());
    }

    private static String excerpt(Material material, List<String> terms) {
        String text = (material.projectDetails() + "\n" + material.body()).strip();
        String lower = text.toLowerCase(Locale.ROOT);
        for (String term : terms) {
            int at = lower.indexOf(term);
            if (at >= 0) {
                int start = Math.max(0, Math.min(at - EXCERPT_SIZE / 3, text.length() - EXCERPT_SIZE));
                return (start > 0 ? "…" : "") + clip(text.substring(start), EXCERPT_SIZE);
            }
        }
        return "";
    }

    public static String clip(String text, int size) {
        if (text == null) return "";
        return text.length() > size ? text.substring(0, size) + "\n（内容已截断）" : text;
    }
}
