package cn.bytelove.notes.service;

import net.lingala.zip4j.io.outputstream.ZipOutputStream;
import net.lingala.zip4j.model.ZipParameters;
import net.lingala.zip4j.model.enums.AesKeyStrength;
import net.lingala.zip4j.model.enums.EncryptionMethod;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.HexFormat;

/** Filenames are visible in AES ZIP headers. For encrypted archives use numeric paths. */
public final class NoteZip implements AutoCloseable {
    private final ZipOutputStream stream;
    private final FileStore store;
    private final boolean encrypted;
    private final StringBuilder checks = new StringBuilder();
    private long total;

    public NoteZip(Path path, char[] password) throws IOException {
        store = Files.getFileStore(path);
        encrypted = password != null && password.length > 0;
        stream = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(path)),
                encrypted ? password : null, StandardCharsets.UTF_8);
        stream.setComment("byte-love");
    }

    public String segment(String text, long id) {
        if (encrypted) return Long.toString(id);
        String clean = text.replaceAll("[\\\\/:*?\"<>|\\p{C}#%\\[\\]()]+", "_")
                .replaceAll("\\s+","_").replaceAll("^[.]+","").replace("..","_");
        return clean.substring(0,clean.offsetByCodePoints(0,Math.min(36,clean.codePointCount(0,clean.length()))))+"-"+id;
    }

    public void put(String name, byte[] bytes) throws IOException {
        if ((total += bytes.length) > (1L<<30) || checks.length() > 8_000_000 ||
                store.getUsableSpace() < (512L<<20))
            throw new IOException("archive size limit");
        add(name, bytes);
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(bytes);
            checks.append(HexFormat.of().formatHex(hash)).append("  ").append(name).append('\n');
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private void add(String name, byte[] bytes) throws IOException {
        var params = new ZipParameters();
        params.setFileNameInZip(name);
        if (encrypted) {
            params.setEncryptFiles(true);
            params.setEncryptionMethod(EncryptionMethod.AES);
            params.setAesKeyStrength(AesKeyStrength.KEY_STRENGTH_256);
        }
        stream.putNextEntry(params);
        stream.write(bytes);
        stream.closeEntry();
    }

    public void finish() throws IOException {
        add("SHA256SUMS", checks.toString().getBytes(StandardCharsets.UTF_8));
    }

    @Override public void close() throws IOException { stream.close(); }
}
