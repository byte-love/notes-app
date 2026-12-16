package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

public class AsrCheck {
    public static void main(String[] args) throws Exception {
        var mapper=new ObjectMapper();
        boolean live=args[0].equals("live");
        var asr=new FunAsr(mapper,live?System.getenv("NOTES_VOICE_WORKSPACE"):"ws-example",
                live?System.getenv("NOTES_VOICE_KEY"):"sk-local-fixture");
        byte[] pcm=live ? Files.readAllBytes(Path.of(args[1])) : new byte[25600];
        try (var stream=live?asr.open():asr.connect(URI.create("ws://127.0.0.1:"+args[0]))) {
            for (int i=0;i<pcm.length;i+=3200) {
                stream.push(Arrays.copyOfRange(pcm,i,Math.min(i+3200,pcm.length)));
                Thread.sleep(100);
            }
            String result=stream.finish();
            if (live) System.out.println("ASR: "+result);
            else if (!result.equals("第一句。第二句。")) throw new AssertionError(result);
            else System.out.println("PASS ASR handshake, interim replacement, heartbeat, final sentences");
        }
    }
}
