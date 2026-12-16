package cn.bytelove.notes.web;

import cn.bytelove.notes.web.VoiceController.Recording;
import org.springframework.web.server.ResponseStatusException;

public class PacketCheck {
    public static void main(String[] args) {
        var r=new Recording();
        VoiceController.checkPacket(r,0,12800);
        for (int[] test : new int[][]{{1,12800},{0,0},{0,801},{0,32002}}) {
            expectRejected(r,test[0],test[1]);
        }
        r.samples=60*16000-1;
        VoiceController.checkPacket(r,0,2);
        expectRejected(r,0,4);
        System.out.println("PASS audio sequence, size and recording limit");
    }
    static void expectRejected(Recording r,int seq,int bytes) {
        try {
            VoiceController.checkPacket(r,seq,bytes);
            throw new AssertionError();
        } catch (ResponseStatusException expected) {}
    }
}
