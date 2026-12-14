package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpSession;
import cn.bytelove.notes.repo.ContentItemRepository;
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
        var project = new ContentItemRepository.DrillChoice() {
            public String getSlug() { return "project"; }
            public String getTitle() { return "无原题的项目"; }
            public String getKind() { return "PROJECT"; }
        };
        var items = (ContentItemRepository) Proxy.newProxyInstance(ContentItemRepository.class.getClassLoader(),
                new Class[]{ContentItemRepository.class}, (proxy, method, args) -> {
                    check(args[0].equals(7L));
                    return switch (method.getName()) {
                        case "findDrillChoices" -> List.of(project);
                        case "findPracticeCandidates" -> List.of();
                        default -> throw new AssertionError(method);
                    };
                });
        var controller = new QuestController(null, null, items, viewers, null, mapper);
        for (String tab : List.of("self", "ai", "drill")) {
            var model = new ExtendedModelMap();
            check(controller.index(null, tab, null, 0, model, null).equals("quest"));
            check(model.get("drillTab").equals(tab.equals("drill")));
            check(model.get("aiTab").equals(tab.equals("ai")));
            check(((List<?>) model.get("reviewNotes")).size() == (tab.equals("drill") ? 1 : 0));
        }
        var chosen = new ExtendedModelMap();
        controller.index(null, "drill", "project", 0, chosen, null);
        check(chosen.get("selectedTitle").equals(project.getTitle()));
        try {
            controller.index(null, "drill", "missing", 0, new ExtendedModelMap(), null);
            throw new AssertionError();
        } catch (ResponseStatusException expected) { check(expected.getStatusCode().value() == 404); }
        System.out.println("PASS learning center modes, no-paper project, owner scope and unknown selection");
    }

    public static void main(String[] args) throws Exception {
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
