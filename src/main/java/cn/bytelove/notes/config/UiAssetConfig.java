package cn.bytelove.notes.config;

import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.ResourceResolverChain;
import org.springframework.web.servlet.resource.ResourceUrlEncodingFilter;
import org.springframework.web.servlet.resource.VersionResourceResolver;

/** 模板里的 /ui/ 链接按文件内容生成版本，翻页时可以直接复用浏览器缓存。 */
@Configuration
public class UiAssetConfig implements WebMvcConfigurer {
    @Bean
    public ResourceUrlEncodingFilter resourceUrlEncodingFilter() {
        return new ResourceUrlEncodingFilter();
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        for (String dir : new String[]{"css", "js"}) {
            registry.addResourceHandler("/ui/" + dir + "/**")
                    .addResourceLocations("classpath:/static/" + dir + "/")
                    .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                    .resourceChain(true)
                    .addResolver(new FingerprintedAssets().addContentVersionStrategy("/**"));
        }
    }

    // 原始文件名只用于生成链接。只给通过内容校验的文件发长期缓存头，错误也可以立即重试。
    private static class FingerprintedAssets extends VersionResourceResolver {
        private static final Pattern FILE = Pattern.compile("[\\w.-]+-[a-f0-9]{32}\\.(?:css|js)");

        @Override
        protected Resource resolveResourceInternal(HttpServletRequest request, String path,
                List<? extends Resource> locations, ResourceResolverChain chain) {
            return FILE.matcher(path).matches() ? super.resolveResourceInternal(request, path, locations, chain) : null;
        }
    }
}
