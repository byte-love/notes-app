package cn.bytelove.notes.web;

import cn.bytelove.notes.service.NoteExport;
import cn.bytelove.notes.service.NoteZip;
import cn.bytelove.notes.web.NoteArchiveService.Entry;
import cn.bytelove.notes.web.NoteArchiveService.Options;
import net.lingala.zip4j.ZipFile;

import java.io.*;
import java.nio.file.*;
import java.util.*;

public class ArchiveCheck {
    public static void main(String[] args) throws Exception {
        var source=List.of(new Entry(1,"同名",2,"分类",false,null),
                new Entry(2,"同名",3,"其他",false,null),
                new Entry(3,"补充",2,"分类",false,1L),
                new Entry(4,"目录",2,"分类",true,null));
        assert NoteArchiveService.select(source,options("backup",null)).size()==4;
        assert NoteArchiveService.select(source,options("all",null)).size()==2;
        assert NoteArchiveService.select(source,options("category",null)).equals(source.subList(0,1));
        assert NoteArchiveService.select(source,options("selected",Set.of(2L,3L))).equals(source.subList(1,3));
        for (long invalid : new long[]{4,99}) {
            try {
                NoteArchiveService.select(source,options("selected",Set.of(1L,invalid)));
                throw new AssertionError("unexpected note");
            } catch (IllegalArgumentException expected) {}
        }
        var missing=new ArrayList<String>();
        var doc=new NoteExport("中文","测试","![好图](good.png)\n\n![缺图](bad.jpg)",p->{
            if (p.equals("bad.jpg")) throw NoteExport.missing();
            return new byte[25];
        },missing);
        assert doc.assets().size()==1 && missing.equals(List.of("bad.jpg"));
        assert new String(doc.markdown()).contains("images/001.png");
        Path path=Files.createTempFile("test-notes-", ".zip");
        try {
            try (var zip=new NoteZip(path,null)) {
                assert !zip.segment("../标题\\a\n",1).matches(".*[./\\\\\\n].*");
                assert !zip.segment("同名",1).equals(zip.segment("同名",2));
                zip.put("测试.md",doc.markdown());
                zip.finish();
            }
            try (var zip=new java.util.zip.ZipFile(path.toFile())) {
                assert zip.size()==2 && zip.getEntry("SHA256SUMS")!=null;
                assert Arrays.equals(zip.getInputStream(zip.getEntry("测试.md")).readAllBytes(),doc.markdown());
            }
            var password=UUID.randomUUID().toString().toCharArray();
            try (var zip=new NoteZip(path,password)) {
                assert zip.segment("秘密标题",12).equals("12");
                zip.put("12/笔记.md",doc.markdown());
                zip.finish();
            }
            try (var zip=new ZipFile(path.toFile(),"incorrect".toCharArray())) {
                assert zip.isEncrypted() && zip.getFileHeaders().stream().allMatch(h->h.isEncrypted());
                try {
                    zip.getInputStream(zip.getFileHeader("12/笔记.md")).readAllBytes();
                    throw new AssertionError("wrong password");
                } catch (IOException expected) {}
            }
            try (var zip=new ZipFile(path.toFile(),password)) {
                assert Arrays.equals(zip.getInputStream(zip.getFileHeader("12/笔记.md")).readAllBytes(),doc.markdown());
            }
        } finally { Files.deleteIfExists(path); }
        System.out.println("Archive selection, files, warnings, AES and passwords OK");
    }

    static Options options(String scope,Set<Long> ids) {
        return new Options(scope,2L,ids,"md",true,false,false,false,null);
    }
}
