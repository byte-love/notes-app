package cn.bytelove.notes.service;

import jakarta.annotation.PreDestroy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** 图片解析可能超过网站单次请求的时限。任务只供发起者查询，完成结果短暂保留供重连。 */
@Service
public class PhotoJobs {
    private record Job(long owner, long created, Future<Map<String, Object>> result) {}

    private final Map<String, Job> jobs = new HashMap<>();
    private final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();

    public synchronized String start(long owner, Callable<Map<String, Object>> work) {
        long now = System.currentTimeMillis();
        jobs.values().removeIf(job -> {
            if (now - job.created < Duration.ofMinutes(15).toMillis()) return false;
            job.result.cancel(true);
            return true;
        });
        if (jobs.values().stream().filter(j -> !j.result.isDone()).count() >= 8
                || jobs.values().stream().anyMatch(j -> j.owner == owner && !j.result.isDone())) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "还有图片正在解析，请稍后再试");
        }
        String id = UUID.randomUUID().toString();
        jobs.put(id, new Job(owner, now, workers.submit(work)));
        return id;
    }

    public synchronized Map<String, Object> poll(long owner, String id) throws Exception {
        Job job = owned(owner, id);
        if (!job.result.isDone()) return Map.of("pending", true);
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
