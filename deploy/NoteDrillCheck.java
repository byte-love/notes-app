package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpSession;
import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.web.QuestController;
import org.springframework.ui.ExtendedModelMap;
import org.springframework.web.server.ResponseStatusException;
import java.lang.reflect.Proxy;
import java.util.*;
import static cn.bytelove.notes.service.NoteDrill.*;

public class NoteDrillCheck {
    static final Map<String,Object> attrs = new HashMap<>();
    static final HttpSession session = (HttpSession) Proxy.newProxyInstance(HttpSession.class.getClassLoader(),
            new Class[]{HttpSession.class}, (s,m,a) -> switch (m.getName()) {
                case "getAttribute" -> attrs.get(a[0]);
                case "setAttribute" -> attrs.put((String)a[0],a[1]);
                default -> throw new UnsupportedOperationException();
            });
    static final ObjectMapper mapper = new ObjectMapper();
    static final Source source = new Source("示例", "/notes/one", "对话页采用 SSE 推送，表格采用 WebSocket。");
    static void check(boolean ok) { if (!ok) throw new AssertionError(); }

    static void learningCenter() {
        var viewers = new ViewerService(null) {
            @Override public VisibilityService.Viewer current(org.springframework.security.core.Authentication auth) {
                return new VisibilityService.Viewer(7L, false, true);
            }
        };
        var project = new LearningCatalog.Choice(1, "project", "无原题的项目", "项目",
                List.of(new LearningCatalog.Group("c1","项目"), new LearningCatalog.Group("f2","实习")));
        var catalog = new LearningCatalog(null, null, null, mapper) {
            @Override public List<Choice> list(long owner, boolean drill) {
                check(owner == 7L);
                return drill ? List.of(project) : List.of();
            }
        };
        var controller = new QuestController(null, null, null, viewers, null, catalog);
        for (String tab : List.of("self", "ai", "drill")) {
            var model = new ExtendedModelMap();
            check(controller.index(null, tab, null, null, 0, model, null).equals("quest"));
            check(model.get("drillTab").equals(tab.equals("drill")));
            check(model.get("aiTab").equals(tab.equals("ai")));
            check(((List<?>) model.get("reviewNotes")).size() == (tab.equals("drill") ? 1 : 0));
        }
        var chosen = new ExtendedModelMap();
        controller.index(null, "drill", "project", null, 0, chosen, null);
        check(chosen.get("selectedTitle").equals(project.title()));
        try {
            controller.index(null, "drill", null, "f999", 0, new ExtendedModelMap(), null);
            throw new AssertionError();
        } catch (ResponseStatusException expected) { check(expected.getStatusCode().value() == 404); }
        for (String group : List.of("f2","c1")) {
            var scope = new ExtendedModelMap();
            controller.index(null, "drill", null, group, 0, scope, null);
            check(scope.get("sampleSize").equals(1));
        }
        var question = new ContentItem(7L, ContentKind.BAGU, "a", "什么是链？", "","依次执行的步骤", Visibility.MEMBER);
        var fixed = NoteReview.fromNote(7,question,mapper);
        check(fixed.questions().getFirst().stem().equals(question.getTitle()));
        check(fixed.questions().getFirst().answer().equals(question.getBody()));
        for (String stub : List.of("待补","第十章","2、3、4题答案在讲义阶段二、第六章")) {
            question.setBody(stub);
            check(NoteReview.fromNote(7,question,mapper)==null);
        }
        var algo = new ContentItem(7L, ContentKind.ALGO, "algo", "两数之和", "",
                "给定一个整数数组，找两个数。\n\n## 我的思路\n使用哈希表。", Visibility.MEMBER);
        var q = NoteReview.fromNote(7,algo,mapper).questions().getFirst();
        check(!q.stem().contains("哈希") && q.answer().contains("哈希"));
        check(NoteReview.projectQuestions(7,question,ProjectView.parse("""
            {"action":{"zh":["推送：发送结果","缺说明：没有可核对的依据"]},"notes":{"zh":{"0":"选择 SSE 的原因"}}}
            """).orElseThrow()).questions().size()==1);
        System.out.println("PASS learning center modes, no-paper project, owner scope and unknown selection");
    }

    static void directory() throws Exception {
        var docs = List.of(source, new Source("另一篇", "/notes/two", "分支按条件顺序选择。"));
        long[] seed = new long[1];
        var start = step(session, 7, "scope/f2", new Input(null,0,"",null), (focus,random) -> {
            seed[0] = random;
            return docs;
        }, (prompt,data) -> mapper.createObjectNode().put("question","如何路由？"));
        check(start.materials().equals(List.of("示例","另一篇")));
        var input = new Input(start.id(),1,null,"顺序判断");
        var reply = mapper.createObjectNode().put("status","correct").put("sourceId",2)
                .put("feedback","正确").put("next","推送呢？");
        var result = step(session, 7, "scope/f2", input, (focus,random) -> {
            check(seed[0] == random);
            return docs;
        }, (p,d)->reply);
        check(result.turns().getFirst().evidence().path().equals("/notes/two"));
        try {
            step(session, 7, "scope/f2", input, (focus,random)->List.of(source), (p,d)->reply);
            throw new AssertionError();
        } catch (ResponseStatusException expected) { check(expected.getStatusCode().value()==410); }
        System.out.println("PASS stable scope sample, multi-note evidence and invalidation");
    }

    public static void main(String[] args) throws Exception {
        directory();
        learningCenter();
        var sources = List.of(source);
        var start = step(session, 1, "one", new Input(null,0,"",null), f -> sources,
                (p,d) -> mapper.createObjectNode().put("question","对话页怎么推送？"));
        var answer = new Input(start.id(),1,null,"WebSocket");
        Model unused = (p,d) -> { throw new AssertionError(); };
        for (int i=0; i<3; i++) {
            var docs = i == 2 ? List.<Source>of() : sources;
            try {
                step(session,i == 0 ? 2 : 1,i == 1 ? "other" : "one",answer,f -> docs,unused);
                throw new AssertionError();
            } catch (ResponseStatusException expected) { check(expected.getStatusCode().value()==410); }
        }
        var reply = mapper.createObjectNode().put("status","mistake").put("feedback","两个渠道说反了")
                .put("sourceId",999).put("next","表格呢？");
        check(assess("问题","回答",reply,sources).status().equals("unknown"));
        reply.put("sourceId",1);
        var attempts = new java.util.concurrent.atomic.AtomicInteger();
        var first = step(session,1,"one",answer,f -> sources,(p,d)->
                attempts.incrementAndGet() == 1 ? reply.deepCopy().put("next",start.question()) : reply);
        check(attempts.get() == 2);
        check(first.turns().getFirst().evidence().quote().equals(source.text()));
        check(step(session,1,"one",answer,f -> sources,unused).equals(first));
        var second = step(session,1,"one",new Input(start.id(),2,null,"不清楚"),f->sources,
                (p,d)->reply.put("status","partial").put("next","说说两者分工？"));
        check(second.turns().getLast().status().equals("partial"));
        check(assess("问题","答复",reply.deepCopy().put("status","unknown"),sources).evidence()==null);
        var last = step(session,1,"one",new Input(start.id(),3,null,"对话用 SSE，表格用 WebSocket"),
                f->sources,(p,d)->reply.removeAll().put("status","correct")
                  .put("sourceId",1).put("feedback","回答正确"));
        check(last.question().isEmpty() && last.turns().size()==3);
        System.out.println("PASS owner, slug, changed source, unverified quote, evidence, unknown, repeat question, retry and three rounds");
    }
}
