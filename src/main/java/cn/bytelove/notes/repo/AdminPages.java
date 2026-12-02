package cn.bytelove.notes.repo;

import cn.bytelove.notes.domain.ContentCard;
import cn.bytelove.notes.domain.ContentKind;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class AdminPages {
    private final EntityManager em;

    public AdminPages(EntityManager em) { this.em = em; }

    public List<ContentCard> rows(Long owner, ContentKind kind, Instant since, String needle, int offset, int limit) {
        return query(ContentItemRepository.CARD_COLUMNS, ContentCard.class, owner, kind, since, needle,
                " order by i.sortOrder, i.title, i.id").setFirstResult(offset).setMaxResults(limit).getResultList();
    }

    public long count(Long owner, ContentKind kind, Instant since, String needle) {
        return query("select count(i) from ContentItem i ", Long.class, owner, kind, since, needle, "").getSingleResult();
    }

    private <T> TypedQuery<T> query(String select, Class<T> type, Long owner, ContentKind kind,
                                    Instant since, String needle, String order) {
        StringBuilder sql = new StringBuilder(select).append(" where 1=1");
        if (owner != null) sql.append(" and i.ownerId = :owner");
        if (kind != null) sql.append(" and i.kind = :kind");
        if (since != null) sql.append(" and i.updatedAt >= :since");
        if (needle != null) sql.append(" and (locate(:needle, lower(i.title)) > 0 or locate(:needle, lower(i.slug)) > 0)");
        TypedQuery<T> q = em.createQuery(sql + order, type);
        if (owner != null) q.setParameter("owner", owner);
        if (kind != null) q.setParameter("kind", kind);
        if (since != null) q.setParameter("since", since);
        if (needle != null) q.setParameter("needle", needle);
        return q;
    }
}
