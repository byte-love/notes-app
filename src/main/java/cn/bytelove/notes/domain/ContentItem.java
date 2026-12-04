package cn.bytelove.notes.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;

/**
 * 笔记和项目共用一张表：两者字段结构相同，只有 kind 不同，分成两张表只会多一份重复代码。
 * 每个用户有自己的空间，slug 只在本人范围内唯一。
 */
@Entity
@Table(name = "content_item")
@SQLRestriction("deleted_at is null")
public class ContentItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private ContentKind kind;

    @Column(nullable = false, length = 128)
    private String slug;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(length = 500)
    private String summary;

    @Column(nullable = false)
    private String body;

    @JsonIgnore
    @Column(name = "study_sheet", columnDefinition = "text")
    private String studySheet;

    @JsonIgnore
    @Column(name = "study_sheet_source_hash", length = 64)
    private String studySheetSourceHash;

    /** 作者改过原文后直接显示新原文，避免阅读稿继续展示旧题或旧答案。 */
    public String currentStudySheet() {
        if (studySheet == null || studySheetSourceHash == null) {
            return null;
        }
        return sourceHash().equals(studySheetSourceHash) ? studySheet : null;
    }

    public void attachStudySheet(String sheet) {
        studySheet = sheet;
        studySheetSourceHash = sourceHash();
    }

    private String sourceHash() {
        try {
            byte[] source = (title + "\n" + body).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(source));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Visibility visibility;

    /** 属于哪个分类（页签）。老数据在迁移里按 kind 回填；删除分类时置空，落到「未分类」。 */
    @Column(name = "category_id")
    private Long categoryId;

    @Column(name = "parent_id")
    private Long parentId;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder = 0;

    /** 星级：0 = 没标，1-3。改星级是标注不是改内容，所以走 SQL 直写，不碰 updated_at。 */
    @Column(nullable = false)
    private int rating = 0;

    /** 是否放进推荐栏：只有推荐的内容才对本人以外的人可见。 */
    @Column(nullable = false)
    private boolean recommended = false;

    /** 从哪一条复制来的，用于「加入我的空间」的溯源。 */
    @Column(name = "copied_from_id")
    private Long copiedFromId;

    /** 只当目录用（分类 / 文件夹）：不进列表的卡片，可以在它下面继续新建条目。 */
    @Column(name = "is_folder", nullable = false)
    private boolean folder = false;

    /**
     * 补充笔记指向「本体」的那一条（例如八股正文下面挂的详解）。
     * 只表示内容关系，不影响层级：补充笔记的 parent_id 跟本体相同，二者在目录里是同级。
     */
    @Column(name = "supplement_of_id")
    private Long supplementOfId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** 软删除时间：非空表示进了回收站，所有查询由 @SQLRestriction 自动过滤掉。 */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected ContentItem() {
    }

    public ContentItem(Long ownerId, ContentKind kind, String slug, String title, String summary,
                       String body, Visibility visibility) {
        this.ownerId = ownerId;
        this.kind = kind;
        this.slug = slug;
        this.title = title;
        this.summary = summary;
        this.body = body;
        this.visibility = visibility;
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getOwnerId() {
        return ownerId;
    }

    public void setOwnerId(Long ownerId) {
        this.ownerId = ownerId;
    }

    public ContentKind getKind() {
        return kind;
    }

    public void setKind(ContentKind kind) {
        this.kind = kind;
    }

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSummary() {
        return summary;
    }

    public void setSummary(String summary) {
        this.summary = summary;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public Visibility getVisibility() {
        return visibility;
    }

    public void setVisibility(Visibility visibility) {
        this.visibility = visibility;
    }

    public Long getCategoryId() {
        return categoryId;
    }

    public void setCategoryId(Long categoryId) {
        this.categoryId = categoryId;
    }

    public Long getParentId() {
        return parentId;
    }

    public void setParentId(Long parentId) {
        this.parentId = parentId;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }

    public boolean isRecommended() {
        return recommended;
    }

    public void setRecommended(boolean recommended) {
        this.recommended = recommended;
    }

    public boolean isFolder() {
        return folder;
    }

    public void setFolder(boolean folder) {
        this.folder = folder;
    }

    public int getRating() {
        return rating;
    }

    public void setRating(int rating) {
        this.rating = rating;
    }

    public Long getCopiedFromId() {
        return copiedFromId;
    }

    public void setCopiedFromId(Long copiedFromId) {
        this.copiedFromId = copiedFromId;
    }

    public Long getSupplementOfId() {
        return supplementOfId;
    }

    public void setSupplementOfId(Long supplementOfId) {
        this.supplementOfId = supplementOfId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
