package cn.bytelove.notes.web;

import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.repo.AppUserRepository;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import static cn.bytelove.notes.service.NoteExport.literal;

@RestController
public class NoteExportController {
    private final ViewerService viewers;
    private final ContentItemRepository items;
    private final AppUserRepository users;
    private final CommentService comments;
    private final ProjectMetaService projects;
    private final MarkdownRenderer markdown;
    private final NoteImages images;
    private final LegacyImageController legacy;
    private final QuestionFigures figures;
    private final ObjectMapper mapper;
    private final String renderer;
    private final Semaphore slot = new Semaphore(1);

    public NoteExportController(ViewerService viewers, ContentItemRepository items, AppUserRepository users,
            CommentService comments, ProjectMetaService projects, MarkdownRenderer markdown, NoteImages images,
            LegacyImageController legacy, QuestionFigures figures, ObjectMapper mapper,
            @Value("${notes.pdf-renderer:}") String renderer) {
        this.viewers = viewers;
        this.items = items;
        this.users = users;
        this.comments = comments;
        this.projects = projects;
        this.markdown = markdown;
        this.images = images;
        this.legacy = legacy;
        this.figures = figures;
        this.mapper = mapper;
        this.renderer = renderer;
    }

    @PostMapping("/admin/{id}/export")
    public ResponseEntity<?> export(@PathVariable long id, Authentication auth, @RequestParam String format,
            @RequestParam(defaultValue="true") boolean pictures, @RequestParam(defaultValue="false") boolean author,
            @RequestParam(defaultValue="false") boolean annotations, @RequestParam(defaultValue="false") boolean hidden,
            @RequestParam(defaultValue="false") boolean supplement) {
        var owner = viewers.current(auth).userId();
        if (owner == null || !Set.of("pdf","md").contains(format)) return error(400,"请登录后选择导出格式。");
        var item = items.findById(id).filter(n -> owner.equals(n.getOwnerId()) && !n.isFolder()).orElse(null);
        if (item == null) return error(404,"找不到自己的这篇笔记。");
        if (!slot.tryAcquire()) return error(429,"正在生成另一份文件，请稍后重试。");
        try {
            String title = item.getTitle().strip();
            String date = item.getUpdatedAt().atZone(ZoneId.of("Asia/Shanghai")).toLocalDate().toString();
            String byline = (author ? users.findById(owner).map(u -> u.getDisplayName()+"　·　").orElse("") : "")
                    + "更新于 " + date;
            String source = markdown.dropTitleEcho(Objects.toString(item.getBody(),""), title);
            if (item.getKind() == ContentKind.PROJECT) {
                var project = projects.view(id);
                if (project.isPresent()) {
                    var p = project.get();
                    if (p.title()!=null && !p.title().isBlank()) title = p.title();
                    source = projectText(p, annotations) + "\n\n" + source;
                }
            }
            var sheet = new HashMap<String,UUID>();
            if (pictures && item.currentStudySheet()!=null) {
                var questions = mapper.readTree(item.currentStudySheet()).path("questions");
                for (int i=0; i<questions.size(); i++) {
                    var q = questions.get(i);
                    String revision = q.path("figure").asText("");
                    if (revision.isBlank()) continue;
                    String path = "figure-" + i + ".jpg";
                    sheet.put(path, UUID.fromString(revision));
                    String caption = "第 " + q.path("number").asText() + " 题配图";
                    source += "\n\n**" + caption + "**\n\n![" + caption + "](" + path + ")";
                }
            }
            if (supplement) {
                var extra = items.findFirstBySupplementOfIdOrderBySortOrderAscIdAsc(id)
                        .filter(s -> owner.equals(s.getOwnerId()));
                if (extra.isPresent()) source += "\n\n## 补充卡片 · " + literal(extra.get().getTitle())
                        + "\n\n" + extra.get().getBody();
            }
            if (annotations) source += annotations(id,owner);
            if (hidden && source.contains("\u0001H")) {
                return error(422,"这篇笔记的旧版本中有未还原的隐藏文字，请核对原文或取消勾选「隐藏文字」。");
            }
            if (!hidden) source = MarkdownRenderer.withoutHidden(source);
            NoteExport file = new NoteExport(title,byline,source, pictures ? path ->
                    sheet.containsKey(path) ? figures.read(id,Integer.parseInt(path.substring(7,path.length()-4)),
                            sheet.get(path),owner) : image(path,owner,auth) : null);
            String filename = title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^[. ]+|[. ]+$","");
            if (filename.isBlank()) filename = "笔记";
            filename = filename.substring(0,filename.offsetByCodePoints(0,Math.min(65,filename.codePointCount(0,filename.length()))));
            byte[] data;
            MediaType type;
            if (format.equals("pdf")) {
                data = pdf(file,title,byline);
                type = MediaType.APPLICATION_PDF;
                filename += ".pdf";
            } else if (file.illustrated()) {
                var out = new ByteArrayOutputStream();
                file.archive(out,filename+".md",file.markdown());
                data = out.toByteArray();
                type = MediaType.parseMediaType("application/zip");
                filename += ".zip";
            } else {
                data = file.markdown();
                type = MediaType.parseMediaType("text/markdown;charset=UTF-8");
                filename += ".md";
            }
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(type)
                    .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment()
                            .filename(filename,StandardCharsets.UTF_8).build().toString()).body(data);
        } catch (ResponseStatusException ex) {
            return error(ex.getStatusCode().value(),Objects.toString(ex.getReason(),"部分配图不可用，请检查后重试。"));
        } catch (IOException ex) {
            return error(503,"文件生成失败，请稍后重试。");
        } finally {
            slot.release();
        }
    }

    private ResponseEntity<?> error(int code, String message) {
        return ResponseEntity.status(code).cacheControl(CacheControl.noStore()).body(Map.of("message",message));
    }

    // Only the reader's allowlisted resources, never arbitrary URLs or filesystem paths.
    private byte[] image(String path, long owner, Authentication auth) throws IOException {
        String local = path.replaceFirst("^/app/", "/");
        if (local.startsWith("/media/notes/")) {
            var image = images.read(local.substring("/media/notes/".length()),owner);
            if (image != null) return image.data().getContentAsByteArray();
        } else if (local.matches("/media/(redis|mysql|java-ch7)/[0-9]{2}(-clean)?\\.(png|gif|webp)")) {
            String[] parts = local.split("/");
            var image = legacy.read(parts[2],parts[3],auth).getBody();
            if (image != null) return image.getContentAsByteArray();
        } else if (local.equals("/img/projects/four-nodes.svg")
                || local.matches("/img/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\\.(png|jpe?g|gif|webp)")) {
            var image = new ClassPathResource("static"+local);
            if (image.exists()) return image.getContentAsByteArray();
        }
        throw NoteExport.missing();
    }

    private String annotations(long note, long owner) {
        var out = new StringBuilder();
        for (var thread : comments.threads(note,owner,CommentService.ANNOTATION)) {
            for (var comment : thread.comments()) {
                if (!comment.mine()) continue;
                out.append("\n\n- ").append(literal(thread.quote())).append("　")
                        .append(literal(comment.body()));
            }
        }
        return out.isEmpty() ? "" : "\n\n## 我的注解" + out;
    }

    private static String projectText(ProjectView p, boolean notes) {
        var out = new StringJoiner("\n\n");
        if (p.subtitle()!=null) out.add(p.subtitle());
        if (p.diagram()!=null) out.add("![架构图]("+p.diagram()+")");
        if (p.role()!=null) out.add("**角色**　"+p.role());
        if (p.period()!=null) out.add("**周期**　"+p.period());
        if (!p.stack().isEmpty()) out.add("**技术栈**　"+String.join(" · ",p.stack()));
        if (p.repo()!=null) out.add(p.repo());
        if (p.problem()!=null) out.add("## 背景").add(p.problem());
        if (!p.actions().isEmpty()) out.add("## 我做了什么");
        for (var action : p.actions()) {
            out.add("- "+action.text());
            if (notes && action.hasNote()) out.add("> "+action.note());
        }
        if (!p.results().isEmpty()) out.add("## 结果");
        for (var result : p.results()) out.add("- "+result.text());
        for (var shot : p.shots()) out.add("!["+Objects.toString(shot.caption(),"")+"]("+shot.src()+")");
        return out.toString();
    }

    private byte[] pdf(NoteExport file, String title, String byline) throws IOException {
        if (renderer.isBlank()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"暂时无法生成 PDF，可先下载 Markdown。");
        var output = Files.createTempFile("note-export-", ".pdf");
        Process process = null;
        try {
            var command = new ProcessBuilder("/usr/bin/timeout","-k","2","48",renderer);
            command.environment().clear();
            process = command.redirectOutput(output.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
            file.archive(process.getOutputStream(),"document.json",
                    mapper.writeValueAsBytes(Map.of("title",title,"byline",byline,"body",file.html())));
            if (!process.waitFor(52,TimeUnit.SECONDS) || process.exitValue()!=0 || Files.size(output)<100)
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"PDF 排版失败，请检查图片或先导出 Markdown。");
            return Files.readAllBytes(output);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IOException(ex);
        } finally {
            if (process!=null && process.isAlive()) process.destroyForcibly();
            Files.deleteIfExists(output);
        }
    }
}
