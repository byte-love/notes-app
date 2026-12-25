package cn.bytelove.notes.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.List;
import java.net.InetSocketAddress;
import com.sun.net.httpserver.HttpServer;
import cn.bytelove.notes.service.ViewerService;
import cn.bytelove.notes.service.VisibilityService.Viewer;
import cn.bytelove.notes.service.AgentKeys;
import org.springframework.security.core.Authentication;

public class AnswerScopeCheck {
    public static void main(String[] args) throws Exception {
        var json = new ObjectMapper();
        var photo = json.createArrayNode();
        photo.addObject().put("type","image_url").putObject("image_url").put("url","data:image/png;base64,AAAA");
        var words = photo.addObject().put("type","text");
        words.put("text","同学为什么打不开我们的下载网页");
        if (!AnswerScope.downloadFailure(photo)) throw new AssertionError("image");
        words.put("text","结合项目笔记排查下载页打不开的原因");
        if (AnswerScope.downloadFailure(photo)) throw new AssertionError("explicit scope");
        if (!AnswerScope.downloadFailure(json.valueToTree("下载链接访问不了"))) throw new AssertionError("text");
        if (AnswerScope.downloadFailure(json.valueToTree("帮我下载笔记"))) throw new AssertionError("export");
        var items = new LinkedHashMap<String,Map<String,String>>();
        for (int i=1; i<=8; i++) items.put("n"+i,Map.of("id",""+i,"path","/notes/"+i,"title","测试"+i));
        var refs = new LinkedHashMap<>(items);
        AnswerScope.keepCitations(refs,"见 [1]。[1] 和 [91]，`a[2]` [3](x) ![4](img)\n```\nx[6]\n```",false);
        if (!refs.keySet().equals(Set.of("n1"))) throw new AssertionError("candidates");
        refs = new LinkedHashMap<>(items);
        AnswerScope.keepCitations(refs,"《测试4》[8]",false);
        if (!refs.keySet().equals(Set.of("n4","n8"))) throw new AssertionError("title and id");
        refs = new LinkedHashMap<>(items);
        AnswerScope.keepCitations(refs,"测试5",true);
        if (!refs.keySet().equals(Set.of("n5"))) throw new AssertionError("directory");
        AnswerScope.keepCitations(refs,"没有引用",false);
        if (!refs.isEmpty()) throw new AssertionError("no citation");
        var viewers = new ViewerService(null) {
            @Override public Viewer current(Authentication auth) { return new Viewer(7L, false, true); }
        };
        var controller = new AgentController(null,null,json,viewers,null,null,null,null,null,null,
                null,null,null,null,null,null,null,null,new AgentKeys(null,"") {
            @Override public String resolve(long owner, String key) {
                if (owner != 7L) throw new AssertionError("owner");
                return key;
            }
        },null);
        var question = "同学为什么打不开我们的下载网页";
        var onlyText = new AgentController.ChatIn(List.of(new AgentController.Msg("user",json.valueToTree(question))),
                null,"deepseek-flash",null);
        var local = controller.chat(null,null,onlyText);
        if (!"local".equals(local.get("engine")) || !local.get("sources").equals(List.of())) throw new AssertionError("local");
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/", exchange -> {
            var body = json.readTree(exchange.getRequestBody());
            if (body.has("tools") || body.path("messages").size()!=2 || body.toString().contains("其他会话")
                    || !body.toString().contains("ERR_CONNECTION_RESET")) {
                exchange.sendResponseHeaders(400,-1);
            } else {
                byte[] bytes = json.writeValueAsBytes(Map.of("choices",List.of(Map.of("finish_reason","stop",
                        "message",Map.of("content","只按截图排查")))));
                exchange.sendResponseHeaders(200,bytes.length);
                exchange.getResponseBody().write(bytes);
            }
            exchange.close();
        });
        server.start();
        try {
            var upstream = AgentController.class.getDeclaredField("upstream");
            upstream.setAccessible(true);
            upstream.set(controller,"http://127.0.0.1:" + server.getAddress().getPort() + "/");
            words.put("text",question);
            var in = new AgentController.ChatIn(List.of(new AgentController.Msg("assistant",json.valueToTree("其他会话")),
                    new AgentController.Msg("user",photo)),null,"deepseek-flash",null);
            var out = controller.chat("fixture",null,in);
            if (!out.get("tools").equals(List.of()) || !out.get("sources").equals(List.of())
                    || !"只按截图排查".equals(out.get("reply"))) throw new AssertionError("photo");
        } finally {
            server.stop(0);
        }
        System.out.println("PASS answer scope and controller");
    }
}
