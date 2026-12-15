package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

public class NoteCheckTest {
    static final ObjectMapper JSON = new ObjectMapper();
    static final NoteCheck.Source target = new NoteCheck.Source("n1", "旧笔记", "2026-01-01",
            "/notes/one",false,"背景\n备份保留三天。");
    static final NoteCheck.Source other = new NoteCheck.Source("n2","当前规则","2026-02-01",
            "/notes/two",false,"现在备份保留七天。");
    static final String result = """
        {"findings":[{"status":"outdated","topic":"备份","original":2,"other":3,
        "reason":"周期已经改为七天。","suggestion":"保留七天。","quote":"伪造","path":"伪造"}]}
        """;
    static NoteCheck.Report check(String input) throws Exception {
        return NoteCheck.compare(target,List.of(other),"备份",(prompt,data) -> JSON.readTree(input));
    }
    static void reject(String invalid) throws Exception {
        try { check(invalid); throw new AssertionError(invalid); }
        catch (ResponseStatusException ex) { if (ex.getStatusCode().value()!=502) throw ex; }
    }
    public static void main(String[] args) throws Exception {
        var f = check(result).findings().getFirst();
        if (!f.original().quote().equals("备份保留三天。") || !f.other().path().equals(other.path())
                || !f.other().quote().equals(other.text())) throw new AssertionError("unverified evidence");
        for (var status: List.of("conflict","uncertain")) {
            var item = check(result.replace("outdated",status)).findings().getFirst();
            if (!item.suggestion().isEmpty()) throw new AssertionError("unproven suggestion");
        }
        if (!check("{\"findings\":[]}").findings().isEmpty()) throw new AssertionError("empty");
        reject(result.replace("outdated","correct"));
        reject(result.replace(":3",":400"));
        reject(result.replace(":3",":1"));
        reject(result.replace(":2",":3"));
        reject("{}");
        if (!NoteCheck.terms("试卷题目 SHA-256").containsAll(List.of("sha-256","试卷","题目")))
            throw new AssertionError("terms");
        System.out.println("PASS note check: evidence mapping, unsupported changes, bad IDs, status, empty, search terms");
    }
}
