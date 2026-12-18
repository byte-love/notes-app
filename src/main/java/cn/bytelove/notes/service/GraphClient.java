package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Request-scoped bridge. No public callback endpoint or remotely supplied user identity. */
@Component
public final class GraphClient {
    private static final Logger log = LoggerFactory.getLogger(GraphClient.class);
    private final ObjectMapper mapper;
    private final String secret;
    private final int port;
    private final HttpClient client = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY)
            .connectTimeout(Duration.ofSeconds(2)).build();

    public GraphClient(ObjectMapper mapper, @Value("${notes.graph.secret:}") String secret,
                       @Value("${notes.graph.port:0}") int port) {
        this.mapper = mapper;
        this.secret = secret;
        this.port = port;
        if (port > 0 && secret.length() >= 32) log.info("Local graph enabled for text chat on port {}", port);
    }

    @FunctionalInterface
    public interface Tools {
        List<Map<String, Object>> execute(JsonNode calls) throws Exception;
        default void routed(String expert) {}
        default Map<String,Object> selection() { return Map.of(); }
        default Map<String,Object> currentImages() { return Map.of(); }
        default long knowledgeOwner() { return 0; }
        default List<String> priorNotes() { return List.of(); }
        default void locateNotes(JsonNode anchors) {}
        default List<String> verifyNotes(JsonNode ids) { return List.of(); }
        default Map<Long,String> registerNotes(JsonNode ids) { return Map.of(); }
    }

    private String proof(String text) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(text.getBytes(UTF_8)));
    }

    private static final class Inbox implements WebSocket.Listener {
        private final StringBuilder fragment = new StringBuilder();
        private final LinkedBlockingQueue<String> frames = new LinkedBlockingQueue<>(3);

        @Override public void onOpen(WebSocket socket) { socket.request(1); }
        @Override public CompletionStage<?> onText(WebSocket socket, CharSequence data, boolean last) {
            if (fragment.length() + data.length() > 8 * 1024 * 1024) {
                socket.abort();
                frames.offer("");
            } else {
                fragment.append(data);
                if (last) {
                    frames.offer(fragment.toString());
                    fragment.setLength(0);
                } else socket.request(1);
            }
            return null;
        }
        @Override public CompletionStage<?> onClose(WebSocket socket, int code, String reason) {
            frames.offer("");
            return null;
        }
        @Override public void onError(WebSocket socket, Throwable error) { frames.offer(""); }

        String read(WebSocket socket, int seconds) throws Exception {
            String frame = frames.poll(seconds, TimeUnit.SECONDS);
            if (frame == null || frame.isEmpty()) throw new IOException("Graph stream ended early");
            socket.request(1);
            return frame;
        }
    }

    private WebSocket connect(Inbox inbox) throws Exception {
        String nonce = UUID.randomUUID().toString().replace("-", "");
        var socket = client.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(2))
                .header("X-Turn", nonce).header("X-Proof", proof("java:" + nonce))
                .buildAsync(URI.create("ws://127.0.0.1:" + port + "/chat"), inbox).get(4, TimeUnit.SECONDS);
        try {
            JsonNode hello = mapper.readTree(inbox.read(socket, 3));
            if (!"ready".equals(hello.path("type").asText()) || !MessageDigest.isEqual(
                    proof("graph:" + nonce).getBytes(UTF_8), hello.path("proof").asText().getBytes(UTF_8)))
                throw new IOException("Unexpected graph handshake");
            return socket;
        } catch (Exception e) {
            socket.abort();
            throw e;
        }
    }

    private static void recordRound(JsonNode event, Consumer<JsonNode> usage) {
        // Bill the separate check first so the main turn remains the conversation's context reading.
        for (JsonNode batch : event.path("previousBatches")) {
            if (batch.path("usage").isObject()) usage.accept(batch);
        }
        JsonNode check = event.path("verification");
        if (check.path("usage").isObject()) usage.accept(check);
        usage.accept(event);
    }

    /** Null means Java may take over. Never replay a billed call or a tool after dispatch. */
    public String answer(String key, String model, List<Map<String,Object>> messages,
                         List<Map<String,Object>> definitions, int limit, Tools tools,
                         ChatStream.Progress progress, Consumer<JsonNode> usage) throws Exception {
        if (port <= 0 || secret.length() < 32) return null;
        Inbox inbox = new Inbox();
        WebSocket ws;
        try {
            ws = connect(inbox);
        } catch (IOException | ExecutionException | TimeoutException unavailable) {
            log.warn("Graph unavailable before dispatch, using Java assistant");
            return null;
        }
        try {
            long owner = tools.knowledgeOwner();
            ws.sendText(mapper.writeValueAsString(Map.of("key", key, "model", model, "messages", messages, "owner", owner,
                    "tools", definitions, "selection", tools.selection(), "currentImages", tools.currentImages(),
                    "priorNotes", owner > 0 ? tools.priorNotes() : List.of(),
                    "stream", progress != null, "limit", limit)), true).get(10, TimeUnit.SECONDS);
            StringBuilder visible = new StringBuilder();
            String last = "";
            int rounds = 0;
            boolean awaitingTool = false;
            boolean summarized = false;
            boolean hasText = false;
            boolean blankRound = false;
            boolean verified = false, registered = false;
            while (true) {
                JsonNode event = mapper.readTree(inbox.read(ws, 130));
                String value = event.path("value").asText();
                switch (event.path("type").asText()) {
                    case "verify_notes", "register_notes" -> {
                        // Private preflight, never a model-callable tool.
                        boolean check = event.path("type").asText().equals("verify_notes");
                        JsonNode ids = event.path("ids");
                        if (owner <= 0 || rounds != 0 || verified == check || registered
                                || !ids.isArray() || ids.size() > 10) throw new IOException("Invalid retrieval");
                        Object result;
                        if (check) {
                            verified = true;
                            usage.accept(event);
                            result = tools.verifyNotes(ids);
                        } else {
                            registered = true;
                            var refs = tools.registerNotes(ids);
                            log.info("Graph RAG routes={} passages={} sources={}", event.path("routes").asInt(),
                                    event.path("passages").asInt(), refs.size());
                            result = refs;
                        }
                        ws.sendText(mapper.writeValueAsString(result), true).get(10, TimeUnit.SECONDS);
                    }
                    case "route" -> {
                        if (rounds != 0 || verified) throw new IOException("Late graph route");
                        tools.routed(value);
                        if (event.path("usage").isObject()) usage.accept(event);
                    }
                    case "status" -> { if (progress != null) progress.emit("status", value); }
                    case "delta" -> {
                        hasText |= !value.isBlank();
                        visible.append(value);
                        if (progress != null) progress.emit("delta", value);
                    }
                    case "round" -> {
                        if (++rounds > limit || awaitingTool || summarized) throw new IOException("Unexpected model round");
                        awaitingTool = true;
                        recordRound(event, usage);
                        last = event.path("text").asText();
                        blankRound = progress == null ? last.isBlank() : !hasText;
                        hasText = false;
                    }
                    case "summary" -> {
                        if (summarized || !(awaitingTool ? blankRound : rounds == limit))
                            throw new IOException("Unexpected summary");
                        summarized = true;
                        awaitingTool = false;
                        recordRound(event, usage);
                        last = event.path("text").asText();
                    }
                    case "tools" -> {
                        JsonNode calls = event.path("calls");
                        if (!awaitingTool || !calls.isArray() || calls.isEmpty()) throw new IOException("Unexpected tools");
                        awaitingTool = false;
                        var result = tools.execute(calls);
                        ws.sendText(mapper.writeValueAsString(result), true).get(10, TimeUnit.SECONDS);
                        if (progress != null && !visible.isEmpty()) {
                            visible.append("\n\n");
                            progress.emit("delta", "\n\n");
                        }
                    }
                    case "done" -> {
                        if (rounds == 0 || (!awaitingTool && !summarized)) throw new IOException("Missing result");
                        if (event.path("anchors").isObject()) tools.locateNotes(event.get("anchors"));
                        String reply = progress == null ? last : visible.toString().stripTrailing();
                        log.info("Graph chat complete, rounds={} summary={} blank={}", rounds, summarized, reply.isBlank());
                        return reply;
                    }
                    case "error" -> {
                        int status = event.path("status").asInt();
                        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                                status > 0 ? "模型服务返回 " + status : "回复中断，请重新生成。");
                    }
                    default -> throw new IOException("Invalid graph event");
                }
            }
        } finally {
            ws.abort();
        }
    }
}
