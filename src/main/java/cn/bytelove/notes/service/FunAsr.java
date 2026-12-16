package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/** A single outbound connection per recording. No audio files or transcript logging. */
@Service
public class FunAsr {
    private final ObjectMapper mapper;
    private final String key;
    private final URI endpoint;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public FunAsr(ObjectMapper mapper, @Value("${notes.voice.workspace:}") String workspace,
                  @Value("${notes.voice.key:}") String key) {
        this.mapper = mapper;
        this.key = key.strip();
        endpoint = workspace.matches("[a-z0-9][a-z0-9-]{2,62}")
                ? URI.create("wss://" + workspace + ".cn-beijing.maas.aliyuncs.com/api-ws/v1/inference") : null;
    }

    public boolean configured() { return endpoint != null && !key.isBlank(); }

    public Stream open() throws Exception { return connect(endpoint); }

    // Package access allows a loopback provider for tests using dummy credentials.
    Stream connect(URI uri) throws Exception {
        var stream = new Stream();
        try {
            stream.socket = client.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(6))
                    .header("Authorization","Bearer " + key)
                    .buildAsync(uri,stream).get(8,TimeUnit.SECONDS);
            stream.command("run-task", Map.of("task_group","audio","task","asr","function","recognition",
                    "model","fun-asr-realtime","parameters",Map.of("format","pcm","sample_rate",16000),
                    "input",Map.of()));
            stream.ready.get(6,TimeUnit.SECONDS);
            return stream;
        } catch (Exception failure) {
            stream.close();
            throw failure;
        }
    }

    public final class Stream implements WebSocket.Listener, AutoCloseable {
        private final String id = UUID.randomUUID().toString();
        private final StringBuilder frame = new StringBuilder();
        private final SortedMap<Integer,String> sentences = new TreeMap<>();
        private final CompletableFuture<Void> ready = new CompletableFuture<>();
        private final CompletableFuture<String> finished = new CompletableFuture<>();
        private volatile String partial = "";
        private volatile WebSocket socket;
        private volatile boolean closed;

        @Override public void onOpen(WebSocket ws) {
            if (closed) ws.abort();
            else {
                socket = ws;
                ws.request(1);
            }
        }

        private void command(String action, Map<String,Object> payload) throws Exception {
            var header = Map.of("action",action,"task_id",id,"streaming","duplex");
            socket.sendText(mapper.writeValueAsString(Map.of("header",header,"payload",payload)),true)
                    .get(3,TimeUnit.SECONDS);
        }

        public String push(byte[] pcm) throws Exception {
            if (finished.isDone() || closed) throw new IllegalStateException();
            for (int pos=0; pos<pcm.length; pos+=3200) {
                socket.sendBinary(ByteBuffer.wrap(pcm,pos,Math.min(3200,pcm.length-pos)),true)
                        .get(3,TimeUnit.SECONDS);
            }
            return partial;
        }

        public String finish() throws Exception {
            command("finish-task",Map.of("input",Map.of()));
            return finished.get(9,TimeUnit.SECONDS);
        }

        @Override public CompletionStage<?> onText(WebSocket ws, CharSequence part, boolean last) {
            try {
                if (frame.length()+part.length()>512*1024) throw new IllegalStateException();
                frame.append(part);
                if (last) {
                    var data = mapper.readTree(frame.toString());
                    frame.setLength(0);
                    var header = data.path("header");
                    if (!id.equals(header.path("task_id").asText())) throw new IllegalStateException();
                    switch (header.path("event").asText()) {
                        case "task-started" -> ready.complete(null);
                        case "result-generated" -> {
                            var s = data.path("payload").path("output").path("sentence");
                            if (s.path("heartbeat").asBoolean()) break;
                            int index = s.path("sentence_id").asInt(s.path("begin_time").asInt());
                            String text = s.path("text").asText("");
                            if (s.path("sentence_end").asBoolean()) sentences.put(index,text);
                            partial = String.join("",sentences.values()) + (sentences.containsKey(index) ? "" : text);
                        }
                        case "task-finished" -> finished.complete(String.join("",sentences.values()).strip());
                        case "task-failed" -> fail();
                        default -> { }
                    }
                }
                ws.request(1);
            } catch (Exception invalid) { fail(); }
            return null;
        }

        private void fail() {
            ready.completeExceptionally(new IllegalStateException("ASR failed"));
            finished.completeExceptionally(new IllegalStateException("ASR failed"));
        }
        @Override public void onError(WebSocket ws, Throwable error) { fail(); }
        @Override public CompletionStage<?> onClose(WebSocket ws,int code,String reason) { fail(); return null; }
        @Override public void close() {
            closed = true;
            if (socket!=null) socket.abort();
            fail();
        }
    }
}
