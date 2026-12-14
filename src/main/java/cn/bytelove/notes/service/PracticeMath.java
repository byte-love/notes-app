package cn.bytelove.notes.service;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 让 Markdown 保留公式中的反斜线、下标和换行，交给阅读器统一排版。 */
public final class PracticeMath {
    static final Pattern FORMULA = Pattern.compile(
            "\\$\\$[\\s\\S]+?\\$\\$|\\\\\\[[\\s\\S]+?\\\\\\]|\\\\\\([\\s\\S]+?\\\\\\)|(?<!\\\\)\\$(?!\\s)[^\\n$]+?\\$");
    private static final Pattern TOKEN = Pattern.compile("(`+)[\\s\\S]*?\\1|(?:" + FORMULA.pattern() + ")");
    private static final Pattern TICKS = Pattern.compile("`+");
    private static final Pattern ISLAND = Pattern.compile("<code>〈公式〉([^<]*)</code>");

    public static String render(String source, MarkdownRenderer markdown) {
        String protectedSource = TOKEN.matcher(source).replaceAll(match -> {
            String value = match.group();
            if (match.group(1) != null) return Matcher.quoteReplacement(value);
            int fenceSize = 1;
            Matcher ticks = TICKS.matcher(value);
            while (ticks.find()) {
                fenceSize = Math.max(fenceSize, ticks.group().length() + 1);
            }
            String fence = "`".repeat(fenceSize);
            return Matcher.quoteReplacement(fence + "〈公式〉" + value + fence);
        });
        // code 的内容已经由 CommonMark 做了 HTML 转义。
        return ISLAND.matcher(markdown.toHtml(protectedSource))
                .replaceAll("<span class=\"exam-text quest-formula\">$1</span>");
    }

    private PracticeMath() {}
}
