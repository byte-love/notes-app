package cn.bytelove.notes.web;

import cn.bytelove.notes.service.FunAsr;
import cn.bytelove.notes.service.QwenSpeech;
import cn.bytelove.notes.service.ViewerService;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;

@RestController
@RequestMapping("/api/agent/voice")
public class VoiceController {
    static final int RATE = 16000, MAX_SECONDS = 60, MAX_PACKET = 32000;
    private final Map<Long,Recording> active = new ConcurrentHashMap<>();
    private final Semaphore slots = new Semaphore(4);
    private final JdbcTemplate db;
    private final FunAsr asr;
    private final QwenSpeech speech;
    private final Semaphore speechSlots = new Semaphore(3);
    private final Set<Long> speaking = ConcurrentHashMap.newKeySet();
    private static final int SPEECH_LIMIT = 10_000;
    private final ViewerService viewers;
    private final boolean enabled;
    private final long dailySamples;

    public VoiceController(JdbcTemplate db, FunAsr asr, ViewerService viewers, QwenSpeech speech,
            @Value("${notes.voice.enabled:false}") boolean enabled,
            @Value("${notes.voice.daily-seconds:300}") int seconds) {
        this.db=db;
        this.asr=asr;
        this.speech=speech;
        this.viewers=viewers;
        this.enabled=enabled;
        dailySamples=(long)RATE*Math.max(0,seconds);
    }

    public boolean isEnabled() { return enabled; }
    public String getOriginalVoices() { return speech.originalVoices(); }
    public int getSpeechLimit() { return SPEECH_LIMIT; }
    private static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Shanghai")); }

    static final class Recording {
        final UUID id=UUID.randomUUID();
        final LocalDate day=today();
        final Instant created=Instant.now();
        volatile Instant last=created;
        volatile FunAsr.Stream stream;
        int seq, samples;
        boolean expired() {
            var now=Instant.now();
            return last.plusSeconds(20).isBefore(now) || created.plusSeconds(95).isBefore(now);
        }
    }

    private long owner(Authentication auth) {
        Long user=viewers.current(auth).userId();
        if (user==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"请先登录。");
        if (!enabled) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"语音问答尚未开启。");
        return user;
    }

    private Recording recording(long user,UUID id) {
        var r=active.get(user);
        if (r==null || !r.id.equals(id) || r.stream==null || r.expired())
            throw new ResponseStatusException(HttpStatus.GONE,"本次录音已结束，请重试。");
        return r;
    }

    private void close(long user,Recording r) {
        if (active.remove(user,r)) {
            if (r.stream!=null) r.stream.close();
            slots.release();
        }
    }

    @Scheduled(fixedDelay=5000)
    public void cleanup() { active.forEach((user,r)->{ if (r.expired()) close(user,r); }); }

    @PreDestroy
    void shutdown() { active.forEach(this::close); }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> error(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).cacheControl(CacheControl.noStore())
                .body(Map.of("message",Objects.toString(e.getReason(),"语音服务暂不可用。")));
    }

    private ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    @GetMapping
    ResponseEntity<?> usage(Authentication auth) {
        long user=owner(auth);
        long samples=db.queryForObject("select coalesce(sum(samples),0) from voice_usage where user_id=? and day=?",
                Long.class,user,today());
        return ok(Map.of("configured",asr.configured(),"used",samples/RATE,"limit",dailySamples/RATE,
                "max",Math.min(MAX_SECONDS,Math.max(0,dailySamples-samples)/RATE)));
    }

    record SpeechRequest(String voice, String text) {}

    @PostMapping(value="/speech",consumes=MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> speech(Authentication auth, @RequestBody SpeechRequest request) {
        long user=owner(auth);
        if (!speech.valid(request.voice(),request.text()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请核对音色和朗读文字。");
        if (!speech.configured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"云端语音尚未配置。");
        if (!speaking.add(user)) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"上一段仍在合成，请稍后重试。");
        try {
            if (!speechSlots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"朗读繁忙，请稍后重试。");
            try {
                int count=request.text().codePointCount(0,request.text().length());
                if (db.update("""
                        insert into voice_usage(user_id,day,speech_chars) values (?,?,?)
                        on conflict (user_id,day) do update set speech_chars=voice_usage.speech_chars+excluded.speech_chars
                        where voice_usage.speech_chars+excluded.speech_chars<=?
                        """,user,today(),count,SPEECH_LIMIT)!=1)
                    throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                            "本次朗读将超过每天 " + SPEECH_LIMIT + " 字的云端额度，可切换到本机。");
                byte[] pcm=speech.synthesize(request.voice(),request.text());
                return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                        .contentType(MediaType.APPLICATION_OCTET_STREAM).body(pcm);
            } finally { speechSlots.release(); }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"朗读已中断。");
        } catch (java.io.IOException | IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"云端朗读暂不可用，请重试或切换到本机。");
        } finally { speaking.remove(user); }
    }

    @PostMapping("/start")
    ResponseEntity<?> start(Authentication auth) {
        long user=owner(auth);
        if (!asr.configured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"管理员尚未配置语音识别。");
        var r=new Recording();
        if (!slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"语音服务繁忙，请稍后再试。");
        if (active.putIfAbsent(user,r)!=null) {
            slots.release();
            throw new ResponseStatusException(HttpStatus.CONFLICT,"已有录音进行中，请先结束或稍后再试。");
        }
        try {
            int allowed=db.update("""
                insert into voice_usage(user_id,day,attempts) values (?,?,1)
                on conflict (user_id,day) do update set attempts=voice_usage.attempts+1
                where voice_usage.attempts<120 and voice_usage.samples<?
                """,user,r.day,dailySamples);
            if (allowed!=1 || dailySamples==0) throw limit();
            r.stream=asr.open();
            if (active.get(user)!=r) { r.stream.close(); throw unavailable(); }
            r.last=Instant.now();
            return ok(Map.of("id",r.id));
        } catch (Exception e) {
            close(user,r);
            if (e instanceof ResponseStatusException status) throw status;
            throw unavailable();
        }
    }

    static void checkPacket(Recording r,int sequence,int bytes) {
        if (r.seq!=sequence || bytes<2 || bytes>MAX_PACKET || bytes%2!=0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"音频片段无效，请重新录音。");
        if (r.samples+bytes/2>MAX_SECONDS*RATE) throw limit();
    }

    @PostMapping(value="/{id}/audio/{sequence}",consumes=MediaType.APPLICATION_OCTET_STREAM_VALUE)
    ResponseEntity<?> audio(Authentication auth,@PathVariable UUID id,@PathVariable int sequence,
                            HttpServletRequest request) {
        long user=owner(auth);
        var r=recording(user,id);
        try {
            byte[] pcm=request.getInputStream().readNBytes(MAX_PACKET+1);
            synchronized (r) {
                checkPacket(r,sequence,pcm.length);
                if (active.get(user)!=r || !r.day.equals(today())) throw limit();
                int n=pcm.length/2;
                // Count the audio sent for recognition, including recordings cancelled after upload.
                if (db.update("""
                        update voice_usage set samples=samples+? where user_id=? and day=? and samples+?<=?
                        """,n,user,r.day,n,dailySamples)!=1) throw limit();
                r.seq++;
                r.samples+=n;
                r.last=Instant.now();
                return ok(Map.of("text",r.stream.push(pcm)));
            }
        } catch (Exception e) {
            close(user,r);
            if (e instanceof ResponseStatusException status) throw status;
            throw unavailable();
        }
    }

    @PostMapping("/{id}/finish")
    ResponseEntity<?> finish(Authentication auth,@PathVariable UUID id,@RequestParam int count) {
        long user=owner(auth);
        var r=recording(user,id);
        try {
            synchronized (r) {
                if (r.seq!=count || r.samples==0)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"录音不完整，请重试。");
                String text=r.stream.finish();
                if (text.isBlank()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"没有听清，请再说一次。");
                return ok(Map.of("text",text));
            }
        } catch (Exception e) {
            if (e instanceof ResponseStatusException status) throw status;
            throw unavailable();
        } finally { close(user,r); }
    }

    @PostMapping("/{id}/cancel")
    ResponseEntity<?> cancel(Authentication auth,@PathVariable UUID id) {
        long user=owner(auth);
        var r=active.get(user);
        if (r!=null && r.id.equals(id)) close(user,r);
        return ok(Map.of("ok",true));
    }

    private static ResponseStatusException limit() {
        return new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"已达到本次或今日语音上限，可继续打字。");
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY,"语音识别服务未响应，请稍后重试或改用文字。");
    }
}
