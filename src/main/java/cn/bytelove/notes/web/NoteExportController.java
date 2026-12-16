package cn.bytelove.notes.web;

import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.*;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

@RestController
public class NoteExportController {
    private final ViewerService viewers;
    private final ContentItemRepository items;
    private final ExportDocuments documents;

    public NoteExportController(ViewerService viewers, ContentItemRepository items, ExportDocuments documents) {
        this.viewers = viewers;
        this.items = items;
        this.documents = documents;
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
        if (!documents.slot.tryAcquire()) return error(429,"正在生成另一份文件，请稍后重试。");
        try {
            var doc = documents.prepare(item,pictures,author,annotations,hidden,supplement,viewers.current(auth),null);
            String title = doc.title();
            var file = doc.file();
            String filename = title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^[. ]+|[. ]+$","");
            if (filename.isBlank()) filename = "笔记";
            filename = filename.substring(0,filename.offsetByCodePoints(0,Math.min(65,filename.codePointCount(0,filename.length()))));
            byte[] data;
            MediaType type;
            if (format.equals("pdf")) {
                data = documents.pdf(file,title,doc.byline());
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
            documents.slot.release();
        }
    }

    private ResponseEntity<?> error(int code, String message) {
        return ResponseEntity.status(code).cacheControl(CacheControl.noStore()).body(Map.of("message",message));
    }

}
