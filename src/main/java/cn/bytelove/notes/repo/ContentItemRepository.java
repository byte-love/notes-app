package cn.bytelove.notes.repo;

import cn.bytelove.notes.domain.ContentCard;
import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.domain.Pageable;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ContentItemRepository
        extends JpaRepository<ContentItem, Long>, JpaSpecificationExecutor<ContentItem> {

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from ContentItem i where i.id = :id and i.ownerId = :owner")
    Optional<ContentItem> lockOwnedNote(@Param("id") long id, @Param("owner") Long owner);

    /**
     * 列表 / 目录 / 广场用的查询：直接查出 {@link ContentCard}，不含正文。
     * <p>
     * body 是表里最大的列（每篇几 KB 到几十 KB），摆几十张卡片用不到它；
     * 几条卡片查询都用这一个 select，别各写各的。要正文的地方查 {@link ContentItem}。
     */
    String CARD_COLUMNS = "select new cn.bytelove.notes.domain.ContentCard("
            + "i.id, i.ownerId, i.kind, i.slug, i.title, i.summary, i.visibility, i.parentId, "
            + "i.sortOrder, i.rating, i.recommended, i.copiedFromId, i.folder, i.supplementOfId, "
            + "i.createdAt, i.updatedAt) from ContentItem i ";

    /** 自己某个分区的全部条目（列表页的内容池）。 */
    @Query(CARD_COLUMNS + "where i.ownerId = :ownerId and i.kind = :kind order by i.updatedAt desc, i.id")
    List<ContentCard> findCardsByOwnerAndKind(@Param("ownerId") Long ownerId, @Param("kind") ContentKind kind);

    /** 自己某个分类下的全部条目（分类页签的内容池）。 */
    @Query(CARD_COLUMNS + "where i.ownerId = :ownerId and i.categoryId = :categoryId order by i.updatedAt desc, i.id")
    List<ContentCard> findCardsByOwnerAndCategory(@Param("ownerId") Long ownerId,
                                                  @Param("categoryId") Long categoryId);

    /** 没有归到任何分类的条目（删掉分类以后剩下的那些）。 */
    @Query(CARD_COLUMNS + "where i.ownerId = :ownerId and i.categoryId is null order by i.updatedAt desc, i.id")
    List<ContentCard> findCardsByOwnerUncategorized(@Param("ownerId") Long ownerId);

    /** 广场：推荐内容的完整集合，按目录顺序（分组页和卡片条数都按这个算）。 */
    @Query(CARD_COLUMNS + "where i.kind = :kind and i.recommended = true and i.supplementOfId is null "
            + "order by i.sortOrder asc, i.id asc")
    List<ContentCard> findRecommendedCardsInOrder(@Param("kind") ContentKind kind);

    @Query(CARD_COLUMNS + "where i.id in :ids")
    List<ContentCard> findCardsByIds(@Param("ids") Collection<Long> ids);

    @Query(CARD_COLUMNS + "where i.ownerId = :ownerId order by i.kind asc, i.sortOrder asc")
    List<ContentCard> findCardsByOwner(@Param("ownerId") Long ownerId);

    @Query(CARD_COLUMNS + "where i.recommended = true and i.supplementOfId is null order by i.sortOrder, i.id")
    List<ContentCard> findExploreCards();

    interface BodyPreview {
        Long getId();
        String getOpening();
    }

    @Query(value = "select id, substring(note_body_text(body, study_sheet), 1, 1800) as opening " +
            "from content_item where id in (:ids) and deleted_at is null", nativeQuery = true)
    List<BodyPreview> findBodyPreviews(@Param("ids") java.util.Collection<Long> ids);

    interface ExploreSlot {
        Long getId();
        Long getParentId();
        String getSlug();
        ContentKind getKind();
        cn.bytelove.notes.domain.Visibility getVisibility();
    }

    @Query("select i.id as id, i.parentId as parentId, i.slug as slug, i.kind as kind, i.visibility as visibility"
            + " from ContentItem i where i.recommended=true and i.supplementOfId is null")
    List<ExploreSlot> findExploreSlots();
    /**
     * 卡片附件上显示的体积：正文的 UTF-8 字节数。走原生查询是因为 JPQL 的 length() 数字符，
     * 中文按字符算会小三分之二，卡片上的「9.1 KB」就变成「3.1 KB」了。
     */
    @Query(value = "select id, octet_length(note_body_text(body, study_sheet)) from content_item where id in (:ids)", nativeQuery = true)
    List<Object[]> bodySizes(@Param("ids") Collection<Long> ids);

    /** 某个用户自己的某一类内容（含正文）。 */
    List<ContentItem> findByOwnerIdAndKindOrderByUpdatedAtDesc(Long ownerId, ContentKind kind);

    List<ContentItem> findByKindAndRecommendedTrueOrderBySortOrderAscIdAsc(ContentKind kind);

    List<ContentItem> findByOwnerIdAndKindOrderBySortOrderAsc(Long ownerId, ContentKind kind);

    List<ContentItem> findByOwnerIdOrderByKindAscSortOrderAsc(Long ownerId);

    @Query("""
            select i from ContentItem i
            where i.ownerId = :ownerId and i.folder = false
              and (i.studySheet is not null or locate('答案', i.body) > 0)
            order by i.updatedAt desc, i.id desc
            """)
    List<ContentItem> findPracticeCandidates(@Param("ownerId") Long ownerId);

    // 考考我不要求预设题目。只取选择器所需的字段，项目正文可以单独存在 project_meta。
    interface DrillChoice {
        String getSlug();
        String getTitle();
        String getKind();
    }

    @Query(value = """
            select i.slug, i.title, i.kind from content_item i
            where i.owner_id = :ownerId and i.deleted_at is null and not i.is_folder
              and (i.study_sheet is not null or trim(i.body) <> ''
                   or (i.kind = 'PROJECT' and exists (select 1 from project_meta p where p.item_id = i.id)))
            order by i.updated_at desc, i.id desc
            """, nativeQuery = true)
    List<DrillChoice> findDrillChoices(@Param("ownerId") long ownerId);

    Optional<ContentItem> findByOwnerIdAndSlug(Long ownerId, String slug);

    @Query("""
            select i from ContentItem i
            where i.ownerId = :ownerId and i.folder = false and i.id <> :currentId
              and (i.slug in :slugs or i.parentId = :currentId
                   or i.supplementOfId = :currentId or i.id = :supplementOfId)
            order by i.sortOrder, i.id
            """)
    List<ContentItem> findAgentRelated(@Param("ownerId") long ownerId, @Param("currentId") long currentId,
                                      @Param("supplementOfId") Long supplementOfId,
                                      @Param("slugs") Collection<String> slugs, Pageable page);

    /** 挂在某一条下面的补充笔记（有多篇时取排最前面的那条）。 */
    Optional<ContentItem> findFirstBySupplementOfIdOrderBySortOrderAscIdAsc(Long supplementOfId);

    /** slug 只在本人范围内唯一，跨用户可能重名，所以要按 id 取第一条能看的。 */
    List<ContentItem> findBySlugAndRecommendedTrueOrderByIdAsc(String slug);

    /**
     * slug 是否被占用。**回收站里的行也算占用**：唯一索引 {@code uq_content_owner_slug} 只看
     * {@code (owner_id, slug)}，不看 {@code deleted_at}，而实体上的 {@code @SQLRestriction} 只过滤活行——
     * 用派生查询就会「查不出来但插不进去」，表现是「加入我的空间 → 移除 → 再加入」直接 500。
     * 所以这里走原生查询，把已删除的行一起算上。
     */
    @Query(value = "select exists(select 1 from content_item where owner_id = :ownerId and slug = :slug)",
            nativeQuery = true)
    boolean existsByOwnerIdAndSlug(@Param("ownerId") Long ownerId, @Param("slug") String slug);

    long countByOwnerId(Long ownerId);

    long countByOwnerIdAndKind(Long ownerId, ContentKind kind);

    Optional<ContentItem> findFirstByOwnerIdAndCopiedFromIdOrderByIdAsc(Long ownerId, Long copiedFromId);

    long countByOwnerIdAndCopiedFromId(Long ownerId, Long copiedFromId);

    @Query("select i.copiedFromId from ContentItem i where i.ownerId = ?1 "
            + "and i.copiedFromId is not null and i.deletedAt is null")
    List<Long> findCopiedFromIds(Long ownerId);
}
