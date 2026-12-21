package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.util.Arrays;
import static java.nio.charset.StandardCharsets.UTF_8;

public class SpeechCheck {
    public static void main(String[] args) throws Exception {
        var tts = new QwenSpeech(new ObjectMapper(), "", "", "");
        assert !tts.configured();
        for (String id : new String[]{"Chelsie","Bunny","Bella","Vivian"}) {
            assert !tts.valid(id,"测试");
        }
        for (String id : new String[]{"Stella","Nini","Momo","Maia","Ethan"}) {
            assert tts.valid(id, "测试");
            assert !tts.valid(id, " ");
            assert !tts.valid(id, "字".repeat(201));
        }
        assert !tts.valid("unsupported", "测试");
        assert !tts.valid("Paopao","测试");
        String mock = "cosyvoice-v3.5-plus-vd-mock-placeholder";
        var mixed = new QwenSpeech(new ObjectMapper(), "mock", "fixture",
                "Paopao="+mock+",Unknown="+mock+",Boji=wrong");
        assert mixed.originalVoices().equals("Paopao");
        assert mixed.valid("Paopao","测试") && !mixed.valid("Paopao","字".repeat(201));
        assert !mixed.valid(mock,"测试") && !mixed.valid("Unknown","测试") && !mixed.valid("Boji","测试");
        assert mixed.request("Paopao","测试").uri().getPath().equals("/api/v1/services/audio/tts/SpeechSynthesizer");
        assert mixed.request("Maia","测试").uri().getPath().equals("/api/v1/services/aigc/multimodal-generation/generation");
        String pieces = """
            event:result
            data:{"output":{"audio":{"data":"AQI="}}}

            data: {"output":{"audio":{"data":"AwQ="}}}
            """;
        String done = """
            data:{"output":{"finish_reason":"stop","audio":{"data":"","url":"ignored"}}}
            """;
        assert Arrays.equals(tts.decode(new ByteArrayInputStream((pieces+done).getBytes(UTF_8))),
                new byte[]{1,2,3,4});
        for (String bad : new String[]{pieces, done, "data:{\"code\":\"Invalid\"}\n"}) {
            try {
                tts.decode(new ByteArrayInputStream(bad.getBytes(UTF_8)));
                throw new AssertionError();
            } catch (IOException expected) {}
        }
        System.out.println("PASS speech voice list, PCM data, no signed URL, incomplete stream");
    }
}
