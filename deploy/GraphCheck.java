import cn.bytelove.notes.service.GraphClient;
import cn.bytelove.notes.service.ChatStream;
import cn.bytelove.notes.service.AgentNoteContext;
import cn.bytelove.notes.service.AgentNotePlacement;
import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.service.VisibilityService.Viewer;
import cn.bytelove.notes.domain.ContentItem;
import cn.bytelove.notes.domain.ContentKind;
import cn.bytelove.notes.domain.Visibility;
import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.web.AgentController;
import org.springframework.security.core.Authentication;
import java.lang.reflect.Proxy;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.web.server.ResponseStatusException;

public class GraphCheck {
    static final ObjectMapper mapper = new ObjectMapper();
    static final List<Map<String,Object>> defs = List.of("search_notes", "read_note", "create_note").stream()
            .map(name -> Map.<String,Object>of("type","function", "function",
                    Map.of("name", name, "description", name, "parameters", Map.of("type","object")))).toList();

    static void check(boolean ok) { if (!ok) throw new AssertionError(); }

    static void run(GraphClient graph, String prompt, boolean stream, int turns) throws Exception {
        List<String> invoked = new ArrayList<>();
        List<Long> tokens = new ArrayList<>();
        StringBuilder deltas = new StringBuilder();
        ChatStream.Progress progress = (type, text) -> {
            check(!text.contains("fixture-only"));
            if (type.equals("delta")) deltas.append(text);
        };
        String model = prompt.endsWith("pro") ? "deepseek-v4-pro" : "deepseek-flash";
        try {
            var reply = graph.answer("fixture-" + prompt, model,
                    List.of(Map.of("role","system","content","system"),Map.of("role","user","content","创建笔记 "+prompt)),
                    defs, 6, calls -> {
                        List<Map<String,Object>> results = new ArrayList<>();
                        for (var c : calls) {
                            var f = c.get("function");
                            check(mapper.readTree(f.get("arguments").asText()).get("query").asText().equals("测试"));
                            invoked.add(f.get("name").asText());
                            var id = c.get("id").asText();
                            results.add(Map.of("role","tool","tool_call_id",id,"content","result-" + id));
                        }
                        return results;
                    }, stream ? progress : null, event -> tokens.add(event.path("usage").path("total_tokens").asLong()));
            if (turns == 0) { check(reply == null && invoked.isEmpty()); return; }
            if ("limit".equals(prompt)) {
                System.out.printf("limit: rounds=%d, tools=%d, blank=%s%n", tokens.size(), invoked.size(), reply.isBlank());
                check(invoked.size() == 12 && !reply.isBlank());
            }
            check(tokens.equals(Collections.nCopies(turns,15L)));
            check(reply.equals("回答" + prompt) && (!stream || reply.contentEquals(deltas)));
            if (turns == 3) check(invoked.equals(List.of("search_notes","read_note","create_note")));
            else if (!"limit".equals(prompt)) check(invoked.isEmpty());
        } catch (ResponseStatusException e) {
            check(invoked.isEmpty() && (prompt.equals("invalid") ||
                    prompt.equals("error") && e.getReason().contains("401")));
        }
    }
    static void review(GraphClient graph, boolean stream, String mode) throws Exception {
        var usage = new ArrayList<Long>();
        var visible = new StringBuilder();
        boolean skip = mode.equals("skip");
        String question = skip ? "栈的含义是什么？" : "Redis 事务会回滚吗？";
        var reply = graph.answer("fixture-" + mode, mode.endsWith("pro") ? "deepseek-v4-pro" : "deepseek-flash",
                List.of(Map.of("role","system","content","system"),Map.of("role","user","content",question)),
                defs, 6, new GraphClient.Tools() {
                    public long knowledgeOwner() { return 92L; }
                    public List<Map<String,Object>> execute(com.fasterxml.jackson.databind.JsonNode calls) {
                        throw new AssertionError();
                    }
                },
                stream ? (type, value) -> {if ("delta".equals(type)) visible.append(value);} : null,
                event -> {
                    if (!skip && usage.isEmpty()) check("deepseek-flash".equals(event.path("reviewModel").asText()));
                    usage.add(event.path("usage").path("total_tokens").asLong());
                });
        check(usage.equals(skip ? List.of(15L) : List.of(35L, 15L)));
        check((skip ? "回答skip" : "这个结论通常会在运行时成立。").equals(reply));
        check(!stream || reply.contentEquals(visible));
    }

    static void controller(GraphClient graph, int port) throws Exception {
        ContentItem original = new ContentItem(7L, ContentKind.NOTE, "fixture", "标题", "", "测试资料", Visibility.PRIVATE) {
            @Override public Long getId() { return 17L; }
        };
        var items = (ContentItemRepository) Proxy.newProxyInstance(GraphCheck.class.getClassLoader(),
                new Class<?>[]{ContentItemRepository.class}, (proxy, method, args) -> {
                    check(args[0].equals(7L));
                    return switch (method.getName()) {
                        case "findByOwnerIdAndSlug" -> Optional.of(original);
                        case "findAgentRelated" -> List.of();
                        default -> throw new AssertionError("Unexpected write or query " + method.getName());
                    };
                });
        var viewers = new ViewerService(null) {
            @Override public Viewer current(Authentication auth) { return new Viewer(7L, false, true); }
        };
        var placement = new AgentNotePlacement(null, mapper) {
            @Override public String prompt(long id) { return "fixture"; }
        };
        var controller = new AgentController(items, null, mapper, viewers, null, null, null, null, null, null,
                placement, null, null, new AgentNoteContext(items, null), null, null, null, graph, new cn.bytelove.notes.service.AgentKeys(null, "") {
                    @Override public String resolve(long owner, String local) {
                        check(owner == 7L);
                        return local;
                    }
                }, null);
        var upstream = AgentController.class.getDeclaredField("upstream");
        upstream.setAccessible(true);
        upstream.set(controller, "https://api.deepseek.com/chat/completions");
        var msg = new AgentController.Msg("user", mapper.valueToTree("修改笔记 controller"));
        var result = mapper.valueToTree(controller.chat("fixture-controller", null,
                new AgentController.ChatIn(List.of(msg), "fixture", "deepseek-flash", null)));
        check(result.path("reply").asText().equals("回答controller"));
        check(result.path("sources").isEmpty() && result.path("tools").size() == 3); // no reference in the reply
        check(result.path("billedPrompt").asLong() == 30 && result.path("billedCompletion").asLong() == 15);
        var draft = result.path("proposals").path(0);
        check(draft.path("body").asText().equals("新草稿") && draft.path("oldBody").asText().equals(original.getBody()));
        check(original.getBody().equals("测试资料") && draft.path("action").asText().equals("update"));
        var anchored = mapper.valueToTree(controller.chat("fixture-anchor", null, new AgentController.ChatIn(
                List.of(new AgentController.Msg("user",mapper.valueToTree("原文 anchor"))),
                "fixture","deepseek-flash",null)));
        check(anchored.path("reply").asText().equals("依据[1]。"));
        check(anchored.path("sources").size() == 1);
        check(anchored.path("sources").get(0).path("anchor").asText().equals("4-5dea5bf68dc1b0e6"));
        check(anchored.path("sources").get(0).path("path").asText().equals("/notes/fixture"));
        var positions = new ArrayList<String>();
        var visible = new StringBuilder();
        var anchor = graph.answer("fixture-anchor","deepseek-flash", List.of(
                Map.of("role","system","content","system"),
                Map.of("role","user","content","【当前页资料】\n" +
                        mapper.writeValueAsString(Map.of("body","测试资料","source",Map.of("id","1","path","/notes/fixture")))
                        + "\n\n【本轮问题】\n原文 anchor")),defs,6,new GraphClient.Tools() {
                    public void locateNotes(com.fasterxml.jackson.databind.JsonNode locations) {
                        check(locations.size()==1);
                        positions.add(locations.path("1").asText());
                    }
                    public List<Map<String,Object>> execute(com.fasterxml.jackson.databind.JsonNode calls) {
                        throw new AssertionError();
                    }
                }, (type,value) -> {if (type.equals("delta")) visible.append(value);}, e -> {});
        check(anchor.equals("依据[1]。") && anchor.contentEquals(visible));
        check(positions.equals(List.of("4-5dea5bf68dc1b0e6")));
        verifyBlankResponses(controller);
        upstream.set(controller, "http://127.0.0.1:" + port + "/chat/completions");
        verifyBlankResponses(controller);
    }
    static void verifyBlankResponses(AgentController controller) throws Exception {
        var first = new AgentController.Msg("user", mapper.valueToTree("blank"));
        var recovered = controller.chat("fixture-blank", null,
                new AgentController.ChatIn(List.of(first), "fixture", "deepseek-flash", null, true));
        check(recovered.get("reply").equals("回答blank"));
        for (var test : List.of("stillblank", "markup")) {
            var blank = new AgentController.Msg("user", mapper.valueToTree(test));
            try {
                controller.chat("fixture-" + test, null,
                        new AgentController.ChatIn(List.of(blank), "fixture", "deepseek-flash", null, true));
                throw new AssertionError("empty success");
            } catch (ResponseStatusException e) {
                check(e.getStatusCode().value() == 502 && e.getReason().contains("重新生成"));
            }
        }
    }
    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(args[0]);
        var graph = new GraphClient(mapper, System.getenv("NOTES_GRAPH_SECRET"), port);
        run(new GraphClient(mapper, "", 0), "disabled", true, 0);
        run(new GraphClient(mapper, "incorrect".repeat(8), port), "fallback", true, 0);
        run(graph, "plain", true, 1);
        run(graph, "plain-pro", false, 1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var a = pool.submit(() -> {run(graph, "tools", true, 3); return null;});
            var b = pool.submit(() -> {run(graph, "tools-pro", false, 3); return null;});
            a.get(); b.get();
        }
        run(graph, "limit", true, 7);
        run(graph, "limit", false, 7);
        run(graph, "blank", true, 2);
        run(graph, "blank", false, 2);
        run(graph, "invalid", true, -1);
        run(graph, "error", true, -1);
        for (String mode : List.of("review", "review-pro", "skip")) {
            review(graph, true, mode);
            review(graph, false, mode);
        }
        controller(graph, port);
        System.out.println("PASS Graph bridge + ChatDeepSeek + LangGraph, isolated local fixture");
    }
}
