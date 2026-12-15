package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import java.sql.ResultSet;
import java.lang.reflect.Proxy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.RowCallbackHandler;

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
    static class Notes extends JdbcTemplate {
        int revision = 10;
        boolean blank;
        ResultSet row(long id) {
            return (ResultSet)Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{ResultSet.class},
                    (proxy,method,args) -> switch ((String)args[0]) {
                        case "id" -> id;
                        case "slug" -> "slug" + id;
                        case "title" -> "试卷系统";
                        case "kind" -> "NOTE";
                        case "day" -> "2026-12-14";
                        case "body" -> blank ? "" : id==1 ? "试卷题面更新后不再单独校验了。" : "试卷题面更新后必须单独校验。";
                        case "rev" -> id==1 ? "1" : String.valueOf(revision);
                        case "meta","project" -> null;
                        default -> throw new AssertionError(args[0]);
                    });
        }
        void scope(String sql, Object[] params) {
            if (!sql.contains("i.owner_id=?") || !params[1].equals(42L) ||
                    !sql.contains("i.deleted_at is null") || !sql.contains("not i.is_folder"))
                throw new AssertionError("incorrect scope");
        }
        @Override public <T> List<T> query(String sql, RowMapper<T> fn,Object... params) {
            scope(sql,params);
            try { return List.of(fn.mapRow(row(1),0)); }
            catch (java.sql.SQLException e) { throw new AssertionError(e); }
        }
        @Override public void query(String sql, RowCallbackHandler fn,Object... params) {
            scope(sql,params);
            if (!sql.contains("i.slug<>?")) throw new AssertionError("self");
            try { fn.processRow(row(2)); }
            catch (java.sql.SQLException e) { throw new AssertionError(e); }
        }
    }

    static void savedFlow() throws Exception {
        var db = new Notes();
        var service = new NoteCheck(db);
        NoteDrill.Model never = (prompt,data) -> { throw new AssertionError("unexpected model call"); };
        var preview = (NoteCheck.Preview) service.run(42,"slug1",
                new NoteCheck.Input(null,false,null,null,0),never);
        var check = new NoteCheck.Input(null,false,preview.target().key(),List.of(preview.choices().getFirst().key()),0);
        int[] calls = {0};
        var empty = JSON.readTree("{\"findings\":[]}");
        service.run(42,"slug1",check,(prompt,data)->{ calls[0]++; return empty; });
        if (calls[0]!=1) throw new AssertionError("duplicate model invocation");
        for (var model : List.<NoteDrill.Model>of((prompt,data)->{db.revision++;return empty;},never)) {
            try { service.run(42,"slug1",check,model); throw new AssertionError("stale"); }
            catch (ResponseStatusException e) { if(e.getStatusCode().value()!=409) throw e; }
        }
        db.blank = true;
        var blank = (NoteCheck.Preview) service.run(42,"slug1",
                new NoteCheck.Input(null,false,null,null,0),never);
        if (!blank.choices().isEmpty()) throw new AssertionError("unexpected blank note hint");
        try {
            service.run(42,"slug1",new NoteCheck.Input(null,false,null,null,null),never);
            throw new AssertionError("missing manual empty note explanation");
        } catch (ResponseStatusException ex) { if (ex.getStatusCode().value()!=400) throw ex; }
        System.out.println("PASS empty saved note is quiet, manual check explains missing text");
        System.out.println("PASS owner filter, no AI during discovery, one comparison, stale before and after check");
    }

    public static void main(String[] args) throws Exception {
        savedFlow();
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
        var revised = new NoteCheck.Source("n3","试卷改版","2026-03-01","/notes/three",false,
                "试卷阅读和自主练习共用一份题目，已取消标题和正文的 SHA-256 校验。");
        var matching = new NoteCheck.Source("n4","开发记录","2026-01-01","/notes/four",false,
                "普通内容。".repeat(800)+"试卷阅读和自主练习对标题和正文计算 SHA-256，拒用失效题面。");
        var unrelated = new NoteCheck.Source("n5","安装包校验","2026-02-01","/notes/five",false,
                "安装包出包后必须核对 SHA-256 是否变化。");
        var ranker = new NoteCheck.Ranker(revised,"",true);
        if (ranker.rank(unrelated).score() >= 10 || ranker.rank(matching).score() < 10 ||
                !ranker.rank(matching).source().text().contains("失效题面")) throw new AssertionError("saved ranking");
        var vague = new NoteCheck.Source("n6","怎么保证测试结果可靠","2026-03-01","/notes/six",false,
                "怎么保证测试结果可靠，验收时要重新计算。");
        var question = new NoteCheck.Source("n7","怎么保证批改结果可靠（验收）","2026-03-02","/notes/seven",false,
                "试卷阅读和自主练习共用题目，不再计算题面哈希。");
        if (new NoteCheck.Ranker(question,"",true).rank(vague).score() >= 10)
            throw new AssertionError("generic question title without matching body");
        var auto = NoteCheck.compare(target,List.of(other),"",(rules,data)->{
            if (!rules.contains("刚保存")) throw new AssertionError("wrong comparison direction");
            return JSON.readTree(result.replace("outdated","uncertain"));
        },true);
        if (!auto.findings().isEmpty()) throw new AssertionError("unproven conflict");
        var repeated = JSON.readTree(result);
        var entries = (com.fasterxml.jackson.databind.node.ArrayNode) repeated.get("findings");
        entries.add(entries.get(0));
        var once = NoteCheck.compare(target,List.of(other),"",(rules,data)->{
            if (rules.contains("target") || !data.toString().contains("关联旧笔记")) throw new AssertionError("source labels");
            return repeated;
        }, true);
        if (once.findings().size()!=1) throw new AssertionError("repeated old passage");
        System.out.println("PASS saved ranking, passage position, direction, uncertain evidence");
        System.out.println("PASS note check: evidence mapping, unsupported changes, bad IDs, status, empty, search terms");
    }
}
