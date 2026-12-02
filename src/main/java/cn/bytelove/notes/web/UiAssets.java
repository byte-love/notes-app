package cn.bytelove.notes.web;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.resource.ResourceUrlProvider;

/** 仅解析模板明确引用的静态资源，普通页面链接和每张卡片上的表单无需查静态文件。 */
@Component("uiAssets")
public class UiAssets {
    private final ResourceUrlProvider urls;
    private final HttpServletRequest request;

    public UiAssets(ResourceUrlProvider urls, HttpServletRequest request) {
        this.urls = urls;
        this.request = request;
    }

    public String url(String file) {
        String path = urls.getForLookupPath("/ui/" + file);
        if (path == null) throw new IllegalArgumentException("找不到界面资源：" + file);
        return request.getContextPath() + path;
    }
}
