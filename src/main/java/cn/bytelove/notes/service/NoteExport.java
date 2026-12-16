package cn.bytelove.notes.service;

import org.commonmark.ext.gfm.strikethrough.StrikethroughExtension;
import org.commonmark.ext.gfm.tables.TablesExtension;
import org.commonmark.node.*;
import org.commonmark.parser.IncludeSourceSpans;
import org.commonmark.parser.Parser;
import org.commonmark.renderer.html.HtmlRenderer;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** An export holds one owner's snapshot, never rendered UI or another reader's comments. */
public final class NoteExport {
    private static final Parser PARSER = Parser.builder()
            .extensions(List.of(TablesExtension.create(), StrikethroughExtension.create()))
            .includeSourceSpans(IncludeSourceSpans.BLOCKS_AND_INLINES).build();
    private static final HtmlRenderer HTML = HtmlRenderer.builder()
            .extensions(List.of(TablesExtension.create(), StrikethroughExtension.create()))
            .escapeHtml(true).sanitizeUrls(true).build();

    public interface Resolver { byte[] read(String path) throws IOException; }
    private record Edit(int from, int to, String text) {}
    private final Map<String, byte[]> assets = new LinkedHashMap<>();
    private final Map<String, String> names = new LinkedHashMap<>();
    private final String body;
    private final String title;
    private final String byline;
    private int bytes;

    public NoteExport(String title, String byline, String markdown, Resolver resolver) throws IOException {
        this(title, byline, markdown, resolver, null);
    }

    public NoteExport(String title, String byline, String markdown, Resolver resolver, List<String> missingImages) throws IOException {
        this.title = title;
        this.byline = byline;
        String source = markdown.replace("\r\n","\n").replace('\r','\n');
        if (source.length() > 450000) throw limit();
        var root = PARSER.parse(source);
        var edits = new ArrayList<Edit>();
        var starts = new ArrayList<Integer>();
        starts.add(0);
        for (int i=0;i<source.length();i++) if (source.charAt(i)=='\n') starts.add(i+1);
        // Source ranges preserve the original Markdown, including code that looks like an image.
        var images = new ArrayList<Image>();
        root.accept(new AbstractVisitor() {
            @Override public void visit(Image node) { images.add(node); }
        });
        for (Image image : images) {
            var spans = image.getSourceSpans();
            if (spans.isEmpty()) throw missing();
            var first = spans.getFirst();
            var last = spans.getLast();
            String path = image.getDestination();
            String alt = alt(image).replaceAll("[\\[\\]\\\\\\r\\n<>]", " ").strip();
            String replacement = alt.isEmpty() ? "（图片已略）" : "（图 · " + alt + "）";
            if (resolver != null) {
                String name = names.get(path);
                if (name == null) {
                    try {
                        if (assets.size() >= 150) throw limit();
                        byte[] data = resolver.read(path);
                        if (data == null || data.length < 12) throw missing();
                        if (bytes + data.length > 32 * 1024 * 1024) throw limit();
                        String ext = path.substring(path.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
                        if (!ext.matches("png|jpe?g|webp|gif|svg")) throw missing();
                        bytes += data.length;
                        name = "images/%03d.%s".formatted(assets.size()+1, ext);
                        assets.put(name, data);
                        names.put(path, name);
                    } catch (IOException | ResponseStatusException e) {
                        if (missingImages == null) throw e;
                        missingImages.add(path);
                    }
                }
                replacement = name == null ? "（配图未能导出 · " + alt + "）" : "![" + alt + "](" + name + ")";
            }
            edits.add(new Edit(starts.get(first.getLineIndex())+first.getColumnIndex(),
                    starts.get(last.getLineIndex())+last.getColumnIndex()+last.getLength(), replacement));
        }
        StringBuilder result = new StringBuilder(source);
        for (Edit edit : edits.reversed()) result.replace(edit.from,edit.to,edit.text);
        body = result.toString();
    }

    private static String alt(Node node) {
        if (node instanceof Text t) return t.getLiteral();
        if (node instanceof Code c) return c.getLiteral();
        StringBuilder s = new StringBuilder();
        for (Node n=node.getFirstChild();n!=null;n=n.getNext()) s.append(alt(n));
        return s.toString();
    }

    public static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "有图片缺失、无权读取或来自外部网站。请检查原图，或取消勾选「包含图片」后重试。");
    }

    private static ResponseStatusException limit() {
        return new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "笔记或图片过大，请减少配图后再试。");
    }

    public static String literal(String text) {
        return text.replace("\\", "\\\\").replaceAll("([\\[\\]*_#<>!`])", "\\\\$1");
    }

    public boolean illustrated() { return !assets.isEmpty(); }
    public Map<String,byte[]> assets() { return Collections.unmodifiableMap(assets); }
    public Map<String,String> imagePaths() { return Collections.unmodifiableMap(names); }
    public String html() { return HTML.render(PARSER.parse(body)); }

    public byte[] markdown() {
        return ("# " + literal(title) + "\n\n" + literal(byline) + "\n\n" + body.stripTrailing() + "\n")
                .getBytes(StandardCharsets.UTF_8);
    }

    public void archive(OutputStream out, String filename, byte[] document) throws IOException {
        try (var zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            zip.setLevel(1);
            zip.putNextEntry(new ZipEntry(filename));
            zip.write(document);
            for (var entry : assets.entrySet()) {
                zip.putNextEntry(new ZipEntry(entry.getKey()));
                zip.write(entry.getValue());
            }
        }
    }
}
