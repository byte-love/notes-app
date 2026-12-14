package cn.bytelove.notes.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpSession;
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

    public static void main(String[] args) throws Exception {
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
