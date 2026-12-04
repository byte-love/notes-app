package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.TreeMap;

/** Assemble one streamed completion, including indexed function argument fragments. */
public final class ChatStream {
    private ChatStream() {}
    private static final class Function {
        final StringBuilder id = new StringBuilder(), name = new StringBuilder(), arguments = new StringBuilder();
    }

    @FunctionalInterface
    public interface Progress {
        void emit(String type, String text) throws IOException;
    }

    public static JsonNode read(InputStream input, ObjectMapper mapper, Progress progress) throws IOException {
        var message = mapper.createObjectNode().put("role", "assistant");
        var response = mapper.createObjectNode();
        var content = new StringBuilder();
        var reasoning = new StringBuilder();
        var functions = new TreeMap<Integer, Function>();
        String finish = null;
        boolean done = false;
        try (var reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.startsWith("data:")) continue;
                String payload = line.substring(5).strip();
                if (payload.equals("[DONE]")) { done = true; break; }
                var event = mapper.readTree(payload);
                if (event == null || event.hasNonNull("error")) throw new IOException("Incomplete upstream response");
                if (event.hasNonNull("usage")) response.set("usage", event.get("usage"));
                var choice = event.path("choices").path(0);
                if (choice.hasNonNull("finish_reason")) finish = choice.get("finish_reason").asText();
                var delta = choice.path("delta");
                String thought = delta.path("reasoning_content").asText("");
                if (!thought.isEmpty()) {
                    if (reasoning.isEmpty()) progress.emit("status", "正在思考…");
                    reasoning.append(thought);
                }
                String part = delta.path("content").asText("");
                if (!part.isEmpty()) {
                    content.append(part);
                    progress.emit("delta", part);
                }
                for (var tool : delta.path("tool_calls")) {
                    int index = tool.path("index").asInt(-1);
                    if (index < 0) throw new IOException("Invalid tool index");
                    var fn = functions.computeIfAbsent(index, ignored -> new Function());
                    fn.id.append(tool.path("id").asText(""));
                    fn.name.append(tool.path("function").path("name").asText(""));
                    fn.arguments.append(tool.path("function").path("arguments").asText(""));
                }
            }
        }
        if (!done || finish == null) throw new EOFException("Incomplete completion");
        if (!functions.isEmpty() && !"tool_calls".equals(finish)) throw new IOException("Incomplete tool call");
        message.put("content", content.toString());
        if (!reasoning.isEmpty()) message.put("reasoning_content", reasoning.toString());
        if (!functions.isEmpty()) {
            var calls = message.putArray("tool_calls");
            for (var fn : functions.values()) {
                if (fn.id.isEmpty() || fn.name.isEmpty()) throw new IOException("Incomplete tool call");
                ObjectNode call = calls.addObject().put("id", fn.id.toString()).put("type", "function");
                call.putObject("function").put("name", fn.name.toString()).put("arguments", fn.arguments.toString());
            }
        }
        response.putArray("choices").addObject().put("finish_reason", finish).set("message", message);
        return response;
    }
}
