import cn.bytelove.notes.service.*;
import java.nio.file.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.web.server.ResponseStatusException;

class Check {
    public static void main(String[] args) throws Exception {
        var renderer = new MarkdownRenderer(new GlossaryService(null,null) {
            @Override public long version() { return 0; }
            @Override public int size() { return 0; }
        });
        String secret = "Redis %%测试私密标记%%\n\n%%第二处%%";
        String owner = renderer.render(secret, true).html();
        String other = renderer.render(secret, false).html();
        assert owner.contains("class=\"hid\"") && owner.contains("第二处") && !owner.contains("H0") : owner;
        assert !other.contains("测试私密标记") && !other.contains("H0") : other;
        assert other.contains("Redis") && owner.contains("Redis");
        var plain = new NoteExport("示例","日期",MarkdownRenderer.withoutHidden(secret),null);
        assert !plain.html().contains("测试私密标记") && !plain.illustrated();
        assert !new String(plain.markdown()).contains("第二处");
        assert new String(new NoteExport("示例","日期",secret,null).markdown()).contains("%%第二处%%");
        String literalHtml = new NoteExport("示例","日期","<script>不执行</script>",null).html();
        assert !literalHtml.contains("<script>");
        String body = """
                ## 先看一个例子

                把常用的知识点整理成独立笔记，图片跟着正文一起保存。%%不应该导出的文字%%

                ![示例配图](/app/img/guide/attach-card.png)

                ## 选择格式

                | 文件 | 适合场景 |
                | --- | --- |
                | PDF | 打印、发给同事 |
                | Markdown | 离线编辑、保留源码 |

                ## 代码与公式

                ```java
                public int square(int n) {
                    return n * n; // 保留缩进
                }
                ```

                勾股定理 $a^2 + b^2 = c^2$ 。[查看链接](https://example.org)

                ## 离线阅读

                > 打开文件前，先解压整个文件夹。

                """ + "长段落示例。整理技术笔记时，先列出操作步骤，再记录遇到的问题和最终结论。\n\n".repeat(22)
                + "## 结尾\n\n最后一段正常显示。\n";
        var file = new NoteExport("导出示例 · 笔记分享与备份","更新于 2026-12-16",
                MarkdownRenderer.withoutHidden(body), path -> Files.readAllBytes(Path.of("src/main/resources/static" + path.substring(4))));
        String md = new String(file.markdown());
        assert md.contains("![示例配图](images/001.png)") && !md.contains("不应该导出") : md;
        assert md.contains("    return n * n;");
        assert file.html().contains("<table>") && file.html().contains("images/001.png") : file.html();
        file.archive(Files.newOutputStream(Path.of("target/export-input.zip")),"document.json",
                new ObjectMapper().writeValueAsBytes(Map.of("body",file.html(),"title","导出示例 · 笔记分享与备份","byline","更新于 2026-12-16")));
        file.archive(Files.newOutputStream(Path.of("target/export-test.zip")),"笔记.md",file.markdown());
        String input = "![一](a.png) 和 ![二](a.png)\n\n![三][image]\n\n[image]: b.png\n\n```\n![代码](c.png) %%原始内容%%\n```";
        var multi = new NoteExport("笔记","日期",MarkdownRenderer.withoutHidden(input), path -> new byte[16]);
        String result = new String(multi.markdown());
        assert result.contains("![一](images/001.png) 和 ![二](images/001.png)") : result;
        assert result.contains("![三](images/002.png)") && result.contains("![代码](c.png) %%原始内容%%") : result;
        assert !new NoteExport("笔记","日期",input,null).illustrated();
        try {
            new NoteExport("笔记","日期","![缺失](bad.png)", path -> null);
            throw new AssertionError();
        } catch (ResponseStatusException e) { assert e.getStatusCode().value()==422; }
        System.out.println("PASS Markdown privacy, images, duplicates, references, code, table, missing image");
    }
}
