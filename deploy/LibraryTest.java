package cn.bytelove.notes.service;

import java.util.List;

public class LibraryTest {
    public static void main(String[] args) {
        check("PROJECT", "项目", "学科智能体", List.of(), List.of("AI"), List.of("面试","AI"));
        check("NOTE", "AI 应用开发", "Python", List.of(), List.of(), List.of("AI"));
        check("NOTE", "数学", "函数", List.of("重点","面试"), List.of("重点"), List.of("重点","面试"));
        check("BAGU", "后端", "Redis", List.of(), List.of("Redis"), List.of("八股","面试","Redis"));
        check("ALGO", "算法", "排序", List.of(), List.of(), List.of("算法"));
        check("NOTE", "随记", "Mail & Graph", List.of(), List.of(), List.of());
        check("NOTE", "随记", "LLM面试复习", List.of("C++"), List.of(), List.of("C++","面试","AI"));
        if (!LibraryService.scopeLabels("ai").equals(java.util.Set.of("人工智能","AI"))
                || LibraryService.scopeLabels("code").contains("前端开发")
                || !LibraryService.scopeLabels(null).isEmpty()
                || !LibraryService.scopeLabels("all").isEmpty())
            throw new AssertionError("scope labels");
        var tags = new TagService(null);
        String example = "Vue 组件国际化\n```js\naiAgent: { // AI Agent 页\n```\n"
                + "修改 AI Agent 文案时看 `aiAgent` 部分\n> AI Agent 示例\n"
                + "得到 { common: {...}, aiAgent: {...} }";
        var got = tags.compute("vue-i18n 国际化原理", example);
        if (got.contains("AI") || !got.containsAll(List.of("Vue","国际化","i18n"))) throw new AssertionError(got);
        if (!tags.compute("AI Agent 编排", "").contains("AI")) throw new AssertionError();
        if (tags.compute("aiAgent aiAgent aiAgent", "wait train maintain").contains("AI"))
            throw new AssertionError("identifier");
        double[] scores = new double[DomainRules.NAMES.size()];
        java.util.Arrays.fill(scores, .50);
        scores[DomainRules.NAMES.indexOf("人工智能")] = .55;
        var front = DomainRules.classify(DomainRules.material("Vue 国际化原理","","", "NOTE",""), scores);
        if (!front.topic().equals("前端开发") || front.review()) throw new AssertionError(front);
        var ai = DomainRules.classify(DomainRules.material("LangChain 智能体编排","","", "PROJECT",""), scores);
        if (!ai.topic().equals("人工智能")) throw new AssertionError(ai);
        java.util.Arrays.fill(scores, .5);
        if (!DomainRules.classify(DomainRules.material("随记","","","NOTE",""),scores).review())
            throw new AssertionError("must review ties");
        scores[DomainRules.NAMES.indexOf("前端开发")] = .56;
        var backend = DomainRules.classify(DomainRules.material("对象的生命周期","","","BAGU","Java 基础"),scores);
        if (!backend.topic().equals("后端开发")) throw new AssertionError(backend);
        var mixed = DomainRules.classify(DomainRules.material("Vue 国际化","","","BAGU","AI 与工程化"),scores);
        if (!mixed.topic().equals("前端开发")) throw new AssertionError(mixed);
        System.out.println("PASS library labels, topic evidence, code fences and uncertain results");
    }
    private static void check(String kind, String category, String title, List<String> manual,
                              List<String> auto, List<String> expected) {
        List<String> result = LibraryService.labelsFor(kind, category, title, manual, auto);
        if (!expected.equals(result)) throw new AssertionError(title + " " + result);
    }
}
