package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.repo.ContentItemRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SupplementService {
    private final ContentItemRepository items;
    private final TagService tags;
    private final TrashService trash;

    public SupplementService(ContentItemRepository items, TagService tags, TrashService trash) {
        this.items = items;
        this.tags = tags;
        this.trash = trash;
    }

    /**
     * 「补充笔记」：编辑页里当场写一段（通常是 AI 整理好的），保存时建成挂在本文下面的一篇，
     * 正文末尾就会多一张卡片。已经挂着的那篇就地更新；这次留空就把原来那篇挪进回收站。
     */
    public void save(ContentItem item, String rawTitle, String rawBody) {
        String body = rawBody == null ? "" : rawBody.trim();
        ContentItem attached = items.findFirstBySupplementOfIdOrderBySortOrderAscIdAsc(item.getId()).orElse(null);
        if (body.isEmpty()) {
            if (attached != null) {
                attached.setSupplementOfId(null);
                items.save(attached);
                trash.softDelete(attached.getId(), attached.getOwnerId());
            }
            return;
        }
        String title = supplementTitleOf(rawTitle, body, item);
        if (attached == null) {
            // 类型、可见性、排序都跟着本体走：卡片只在同类型之间渲染，权限也不该比本体更宽
            ContentItem note = new ContentItem(item.getOwnerId(), item.getKind(),
                    uniqueSupplementSlug(item.getOwnerId(), item.getSlug() + "-detail"),
                    title, null, body, item.getVisibility());
            note.setParentId(item.getParentId());
            note.setCategoryId(item.getCategoryId());
            note.setSortOrder(item.getSortOrder());
            note.setRecommended(item.isRecommended());
            note.setSupplementOfId(item.getId());
            ContentItem saved = items.save(note);
            tags.retag(saved.getId(), saved.getTitle(), saved.getBody());
            return;
        }
        attached.setKind(item.getKind());
        attached.setTitle(title);
        attached.setBody(body);
        attached.setVisibility(item.getVisibility());
        attached.setRecommended(item.isRecommended());
        ContentItem saved = items.save(attached);
        tags.retag(saved.getId(), saved.getTitle(), saved.getBody());
    }

    /** 标题留空就用正文第一行（去掉 Markdown 的井号、星号），第一行也没字就叫「补充笔记」。 */
    private static String supplementTitleOf(String raw, String body, ContentItem parent) {
        if (raw != null && !raw.isBlank()) {
            return raw.trim();
        }
        for (String line : body.split("\\R")) {
            String text = line.replaceFirst("^\\s*#{1,6}\\s*", "")
                    .replaceAll("[*_`>#\\-]+", " ").trim();
            if (!text.isEmpty()) {
                return text.length() > 40 ? text.substring(0, 40) : text;
            }
        }
        return parent.getTitle() + " · 补充";
    }

    /** 补充笔记的地址：本体 slug 后面接 -detail，重名了往后挂数字。 */
    private String uniqueSupplementSlug(Long ownerId, String base) {
        String slug = base.length() > 60 ? base.substring(0, 60) : base;
        if (!items.existsByOwnerIdAndSlug(ownerId, slug)) {
            return slug;
        }
        for (int i = 2; i < 1000; i++) {
            String candidate = slug + "-" + i;
            if (!items.existsByOwnerIdAndSlug(ownerId, candidate)) {
                return candidate;
            }
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT, "同名的补充笔记太多了");
    }
}
