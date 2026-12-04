package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.AppUser;
import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.repo.AppUserRepository;
import cn.bytelove.notes.repo.ContentItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InterviewOnboarding {
    public static final String TITLE = "Session 和 Token 有什么区别？";
    public static final String SUMMARY = "比较会话状态的保存方式与令牌的验证方式。";
    public static final String BODY = """
            Session 和自包含的签名 Token，都可以让用户在登录之后继续访问受保护的页面。

            ### 面试回答要点

            - 使用 Session 时，会话状态主要保存在 `服务端`，客户端携带会话标识。
            - 检查签名 Token 的内容有没有被篡改，需要 `验证签名`。实际认证还要检查有效期等条件。

            删除会话记录可以直接使对应会话失效。签名令牌可以由多台服务验证，提前撤销通常需要额外机制。
            """;

    private final AppUserRepository users;
    private final ContentItemRepository items;
    private final CategoryService categories;

    public InterviewOnboarding(AppUserRepository users, ContentItemRepository items, CategoryService categories) {
        this.users = users;
        this.items = items;
        this.categories = categories;
    }

    @Transactional
    public String registerAndSave(AppUser user) {
        return saveNote(users.save(user).getId());
    }

    @Transactional
    public String saveFor(Long userId) {
        // Serialize repeated or concurrent saves of the sample for this account.
        users.findByIdForUpdate(userId).orElseThrow();
        return saveNote(userId);
    }

    public static boolean isStarterNote(ContentItem item) {
        return item.getKind() == ContentKind.BAGU && !item.isFolder()
                && item.getSlug().matches(slugBase(item.getOwnerId()) + "(?:-[0-9]+)?");
    }

    private static String slugBase(Long userId) {
        return "interview-start-session-token-u" + userId;
    }

    private String saveNote(Long userId) {
        String base = slugBase(userId);
        for (int suffix = 1; ; suffix++) {
            String slug = suffix == 1 ? base : base + "-" + suffix;
            var existing = items.findByOwnerIdAndSlug(userId, slug);
            if (existing.filter(item -> !item.isFolder() && item.getKind() == ContentKind.BAGU
                    && item.getVisibility() == Visibility.PRIVATE && !item.isRecommended()).isPresent()) {
                return slug;
            }
            if (!items.existsByOwnerIdAndSlug(userId, slug)) {
                ContentItem note = new ContentItem(userId, ContentKind.BAGU, slug, TITLE, SUMMARY, BODY, Visibility.PRIVATE);
                categories.attachDefault(note);
                return items.save(note).getSlug();
            }
        }
    }
}
