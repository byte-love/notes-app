package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.HashMap;
import java.util.Set;

/** Return only PCM16 to the authenticated caller. Never forward signed audio URLs. */
@Service
public class QwenSpeech {
    private static final Set<String> VOICES = Set.of(
            "Stella", "Nini", "Momo", "Maia", "Ethan");
    private static final Set<String> ORIGINALS = Set.of(
            "Paopao", "Xiaoman", "Nuomi", "Boji", "Haiyan", "Xiaoju");
    private final Map<String,String> designs;
    private final ObjectMapper mapper;
    private final String key;
    private final URI endpoint;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public QwenSpeech(ObjectMapper mapper, @Value("${notes.voice.workspace:}") String workspace,
                      @Value("${notes.voice.key:}") String key,
                      @Value("${notes.voice.originals:}") String originals) {
        var configured = new HashMap<String,String>();
        for (String entry : originals.split(",")) {
            String[] pair = entry.strip().split("=",2);
            if (pair.length == 2 && ORIGINALS.contains(pair[0])
                    && pair[1].matches("cosyvoice-v3[.]5-plus-vd-[a-zA-Z0-9]{1,32}-[a-zA-Z0-9]{1,64}"))
                configured.put(pair[0],pair[1]);
        }
        designs = Map.copyOf(configured);
        this.mapper = mapper;
        this.key = key.strip();
        endpoint = workspace.matches("[a-z0-9][a-z0-9-]{2,62}")
                ? URI.create("https://" + workspace + ".cn-beijing.maas.aliyuncs.com/api/v1/services/")
                : null;
    }

    public boolean configured() { return endpoint != null && !key.isBlank(); }
    public String originalVoices() {
        return configured() ? String.join(",",designs.keySet()) : "";
    }
    public boolean valid(String voice, String text) {
        return voice != null && (VOICES.contains(voice) || designs.containsKey(voice)) && text != null && !text.isBlank()
                && text.codePointCount(0,text.length()) <= 200;
    }

    public byte[] synthesize(String voice, String text) throws IOException, InterruptedException {
        if (!configured() || !valid(voice,text)) throw new IllegalArgumentException();
        var request = request(voice,text);
        var response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (var input = response.body()) {
            if (response.statusCode()!=200) throw new IOException("Speech unavailable");
            return timedDecode(input);
        }
    }

    HttpRequest request(String voice, String text) throws IOException {
        // The browser can only select an alias. Both endpoints stream mono PCM16 at 24 kHz.
        boolean custom = designs.containsKey(voice);
        var payload = custom
                ? Map.of("model","cosyvoice-v3.5-plus", "input",Map.of(
                    "text",text, "voice",designs.get(voice), "format","pcm", "sample_rate",24000))
                : Map.of("model","qwen3-tts-flash", "input",Map.of(
                    "text",text, "voice",voice, "language_type","Chinese"));
        var uri = endpoint.resolve(custom ? "audio/tts/SpeechSynthesizer" : "aigc/multimodal-generation/generation");
        return HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(25))
                .header("Authorization", "Bearer " + key).header("Content-Type","application/json")
                .header("X-DashScope-SSE","enable")
                .POST(HttpRequest.BodyPublishers.ofByteArray(mapper.writeValueAsBytes(payload))).build();
    }

    private byte[] timedDecode(InputStream input) throws IOException {
        Thread deadline = Thread.startVirtualThread(() -> {
            try { Thread.sleep(30000); input.close(); }
            catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            catch (IOException ignored) { }
        });
        try { return decode(input); }
        finally { deadline.interrupt(); }
    }

    byte[] decode(InputStream input) throws IOException {
        var reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
        var audio = new ByteArrayOutputStream();
        String line;
        while ((line=reader.readLine()) != null) {
            if (!line.startsWith("data:")) continue;
            var event = mapper.readTree(line.substring(5));
            if (event == null || event.hasNonNull("code")) throw new IOException("Invalid speech event");
            var output = event.path("output");
            String chunk = output.path("audio").path("data").asText("");
            if (!chunk.isEmpty()) audio.writeBytes(Base64.getDecoder().decode(chunk));
            if (audio.size()>48000*100) throw new IOException("Speech too long");
            if ("stop".equals(output.path("finish_reason").asText())) {
                if (audio.size()==0 || audio.size()%2!=0) break;
                return audio.toByteArray();
            }
        }
        throw new IOException("Incomplete speech");
    }
}
