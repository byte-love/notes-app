package cn.bytelove.notes.web;

import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.web.NoteArchiveService.*;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

@RestController
@RequestMapping("/admin/note-archives")
public class NoteArchiveController {
    private static final Logger log = LoggerFactory.getLogger(NoteArchiveController.class);
    private final ViewerService viewers;
    private final NoteArchiveService archives;
    private final Map<Long,Job> jobs = new ConcurrentHashMap<>();
    private final Semaphore worker = new Semaphore(1);

    public NoteArchiveController(ViewerService viewers, NoteArchiveService archives) {
        this.viewers=viewers;
        this.archives=archives;
    }

    static class Job {
        final UUID id = UUID.randomUUID();
        final boolean backup;
        volatile Instant expiry = Instant.now().plusSeconds(3600);
        volatile Thread thread;
        volatile int done, total, warnings;
        volatile long bytes;
        volatile String state = "working";
        volatile String message = "";
        volatile Path path;

        Job(boolean backup, int total) { this.backup=backup; this.total=total; }

        void discard() {
            if (thread!=null && thread.isAlive()) thread.interrupt();
            delete(path);
        }

        Map<String,Object> status() {
            return Map.of("id",id,"state",state,"done",done,"total",total,
                    "warnings",warnings,"bytes",bytes,"message",message);
        }
    }

    private static void delete(Path file) {
        if (file==null) return;
        try { Files.deleteIfExists(file); }
        catch (IOException e) { log.warn("Temporary archive cleanup failed"); }
    }

    private long owner(Authentication auth) {
        var id = viewers.current(auth).userId();
        if (id==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return id;
    }

    private Job job(long owner, UUID id) {
        var j=jobs.get(owner);
        if (j==null || !j.id.equals(id) || j.expiry.isBefore(Instant.now()))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return j;
    }

    @GetMapping
    ResponseEntity<?> list(Authentication auth) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(archives.catalog(owner(auth))
                .stream().filter(e -> !e.folder()).toList());
    }

    private ResponseEntity<?> error(int code,String message) {
        return ResponseEntity.status(code).cacheControl(CacheControl.noStore()).body(Map.of("message",message));
    }

    @PostMapping
    ResponseEntity<?> start(Authentication auth, @RequestBody Options o) {
        boolean started=false;
        try {
            long owner=owner(auth);
            if (o.scope()==null || !List.of("all","category","selected","backup").contains(o.scope())
                    || !("md".equals(o.format()) || "pdf".equals(o.format())))
                return error(400,"请选择导出范围和格式。");
            if (o.encrypted() != (o.password()!=null && o.password().length>0) ||
                    (o.encrypted() && (!o.backup() || o.password().length<10 || o.password().length>128)))
                return error(400,"备份密码需为 10 至 128 个字符。");
            var entries=NoteArchiveService.select(archives.catalog(owner),o);
            var j=new Job(o.backup(),entries.size());
            if (!worker.tryAcquire()) return error(429,"正在打包另一份文件，请稍后重试。");
            try {
                var old=jobs.put(owner,j);
                if (old!=null) old.discard();
                j.thread=Thread.ofVirtual().unstarted(()->run(owner,j,o,entries));
                j.thread.start();
                started=true;
                return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(j.status());
            } finally {
                if (!started) { jobs.remove(owner,j); worker.release(); }
            }
        } catch (IllegalArgumentException ex) {
            return error(400,"笔记列表有变化，请重新选择。");
        } finally {
            if (!started) o.clear();
        }
    }

    private void run(long owner, Job j, Options o, List<Entry> entries) {
        try {
            j.path=Files.createTempFile("note-archive-",".zip");
            j.warnings=o.backup() ? archives.backup(owner,o,j.path,n->j.done=n)
                    : archives.write(owner,o,entries,j.path,n->j.done=n);
            j.bytes=Files.size(j.path);
            j.total=j.done;
            j.expiry=Instant.now().plusSeconds(600);
            j.state="ready";
        } catch (Exception e) {
            if (jobs.get(owner)==j) {
                log.warn("Note archive stopped at {} ({})",j.done,e.getClass().getSimpleName());
                j.message=o.pdf() ? "PDF 生成失败，请减少篇数或改用 Markdown。"
                        : "打包未完成，请稍后重试或分批导出。";
                j.expiry=Instant.now().plusSeconds(600);
                j.state="failed";
            }
        } finally {
            o.clear();
            j.thread=null;
            if (jobs.get(owner)!=j || !"ready".equals(j.state)) delete(j.path);
            worker.release();
        }
    }

    @GetMapping("/{id}")
    ResponseEntity<?> progress(Authentication auth,@PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(job(owner(auth),id).status());
    }

    @GetMapping("/{id}/download")
    void download(Authentication auth,@PathVariable UUID id,HttpServletResponse response) throws IOException {
        var j=job(owner(auth),id);
        if (!"ready".equals(j.state)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        String name=(j.backup?"完整笔记备份":"批量导出")+"-"+LocalDate.now(ZoneId.of("Asia/Shanghai"))+".zip";
        try (var in=Files.newInputStream(j.path)) {
            response.setContentType("application/zip");
            response.setHeader(HttpHeaders.CACHE_CONTROL,"private, no-store");
            response.setHeader(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment()
                    .filename(name,StandardCharsets.UTF_8).build().toString());
            response.setContentLengthLong(j.bytes);
            in.transferTo(response.getOutputStream());
        }
    }

    @PostMapping("/{id}/discard")
    ResponseEntity<?> discard(Authentication auth,@PathVariable UUID id) {
        long owner=owner(auth);
        var j=job(owner,id);
        if (jobs.remove(owner,j)) j.discard();
        return ResponseEntity.noContent().build();
    }

    @Scheduled(fixedDelay=30000)
    public void expire() {
        jobs.forEach((owner,j)->{
            if (j.expiry.isBefore(Instant.now()) && jobs.remove(owner,j)) j.discard();
        });
    }

    @PreDestroy
    void shutdown() {
        jobs.forEach((owner,j)->{ if (jobs.remove(owner,j)) j.discard(); });
    }
}
