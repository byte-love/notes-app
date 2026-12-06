package cn.bytelove.notes.service;

import jakarta.annotation.PreDestroy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** 图片解析可能超过网站单次请求的时限。任务只供发起者查询，完成结果短暂保留供重连。 */
@Service
public class PhotoJobs {
    private record Job(long owner, long created, Future<Map<String, Object>> result, Snapshot snapshot) {}

    private final Map<String, Job> jobs = new HashMap<>();
    private final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();

    @FunctionalInterface
    public interface Work {
        Map<String,Object> run(ChatStream.Progress progress) throws Exception;
    }

    private static final class Snapshot {
        private final StringBuilder text = new StringBuilder();
        private String status = "正在识别图片…";
        synchronized void update(String type, String value) {
            if ("delta".equals(type)) text.append(value);
            else if ("status".equals(type)) status = value;
        }
        synchronized Map<String,Object> pending() {
            return Map.of("pending", true, "partial", text.toString(), "status", status);
        }
    }

    public synchronized String start(long owner, String requestId, Work work) {
        long now = System.currentTimeMillis();
        jobs.values().removeIf(job -> {
            if (now - job.created < Duration.ofMinutes(15).toMillis()) return false;
            job.result.cancel(true);
            return true;
        });
        String id;
        try { id = requestId == null ? UUID.randomUUID().toString() : UUID.fromString(requestId).toString(); }
        catch (IllegalArgumentException badId) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片任务编号无效");
        }
        Job same = jobs.get(id);
        if (same != null) {
            if (same.owner != owner) throw new ResponseStatusException(HttpStatus.CONFLICT, "图片任务编号无效");
            return id;
        }
        if (jobs.values().stream().filter(j -> !j.result.isDone()).count() >= 8
                || jobs.values().stream().anyMatch(j -> j.owner == owner && !j.result.isDone())) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "还有图片正在解析，请稍后再试");
        }
        var snapshot = new Snapshot();
        jobs.put(id, new Job(owner, now, workers.submit(() -> work.run(snapshot::update)), snapshot));
        return id;
    }

    public synchronized Map<String, Object> poll(long owner, String id) throws Exception {
        Job job = owned(owner, id);
        if (!job.result.isDone()) return job.snapshot.pending();
        try {
            return job.result.get();
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Exception cause) throw cause;
            throw new IllegalStateException("读取图片任务失败", e);
        }
    }

    public synchronized void cancel(long owner, String id) {
        owned(owner, id).result.cancel(true);
        jobs.remove(id);
    }

    private Job owned(long owner, String id) {
        Job job = jobs.get(id);
        if (job == null || job.owner != owner) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "图片任务已结束，请重新发送");
        }
        return job;
    }

    @PreDestroy
    void shutdown() {
        workers.shutdownNow();
    }
}
