package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.util.Arrays;
import static java.nio.charset.StandardCharsets.UTF_8;

public class SpeechCheck {
    public static void main(String[] args) throws Exception {
        var tts = new QwenSpeech(new ObjectMapper(), "", "");
        assert !tts.configured();
        for (String id : new String[]{"Chelsie","Bunny","Bella","Vivian"}) {
            assert !QwenSpeech.valid(id,"测试");
        }
        for (String id : new String[]{"Stella","Nini","Momo","Maia","Ethan"}) {
            assert QwenSpeech.valid(id, "测试");
            assert !QwenSpeech.valid(id, " ");
            assert !QwenSpeech.valid(id, "字".repeat(201));
        }
        assert !QwenSpeech.valid("unsupported", "测试");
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
