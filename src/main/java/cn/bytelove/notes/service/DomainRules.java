package cn.bytelove.notes.service;

import java.util.*;
import java.util.regex.Pattern;

/** 领域回答“主讲什么”，项目、面试等用途另行保留。分值只用来排序，不是概率。 */
public final class DomainRules {
    private DomainRules() {}
    public static final int VERSION = 2;
    public record Topic(String name, String area, String prompt, Pattern terms) {
        Topic(String name, String area, String prompt, String expression) {
            this(name, area, prompt, Pattern.compile("(?i)(?<![a-z0-9_])(?:" + expression + ")(?![a-z0-9_])"));
        }
    }
    static final List<Topic> TOPICS = List.of(
        new Topic("前端开发", "code", "Web 前端开发，Vue React JavaScript 组件、页面渲染、国际化 i18n 多语言切换、浏览器与样式布局",
                "vue(?:[23]|\\.js)?|react|javascript|typescript|css|i18n|前端|国际化|多语言|浏览器渲染|小程序|webpack"),
        new Topic("后端开发", "code", "服务端 Java 基础、集合、并发、虚拟机、Spring、微服务架构、分布式系统、缓存、设计模式、接口开发、鉴权",
                "java|spring(?:boot)?|jvm|juc|并发|线程|接口|事务|锁|集合|消息队列|微服务|鉴权|设计模式|分布式|后端|缓存|面向对象|继承|内存|反射|类加载|双亲委派|动态代理|异常处理|全局异常|aop|nacos|rbac|rabbitmq|mq|maven|pom|mybatisplus|ioc|bean|hashmap|springcloud"),
        new Topic("数据存储", "code", "数据库设计与查询，MySQL 索引、SQL 优化与事务隔离，Redis 数据结构持久化、缓存集群、MongoDB 数据存储",
                "mysql|sql|redis|数据库|索引|es|elasticsearch|mybatis|mongodb|postgresql|持久化|慢查询"),
        new Topic("算法与数据结构", "code", "算法题解、数组、链表、二叉树、动态规划、递归、双指针、排序、复杂度分析、哈希表",
                "算法|二叉树|动态规划|链表|双指针|排序|复杂度|滑动窗口|回溯|深度优先"),
        new Topic("网络与运维", "code", "计算机网络、Linux 服务器部署、排障、HTTP、TCP、DNS、代理、脚本、容器与监控",
                "linux|nginx|docker|部署|tcp|udp|http[s]?|dns|运维|服务器|网络|websocket|容器"),
        new Topic("软件工程", "code", "软件工程、编程语言语法和程序设计、业务流程、系统集成、开发实践、性能优化与测试",
                "工程|编程|python|语法|函数调用|系统设计|项目架构|面试题|业务流程|调试|代码设计|测试用例|项目与业务|管理平台"),
        new Topic("人工智能", "ai", "大语言模型应用开发、人工智能、智能体 Agent 编排、模型训练评估、提示词、向量检索、RAG、LangChain 与工具调用",
                "人工智能|大模型|智能体|模型训练|交叉验证|机器学习|模型评估|langchain|langgraph|deepseek|gpt|llm|rag|embedding|向量检索|提示词|agent|mcp|ai"),
        new Topic("数学", "math", "数学试卷与解题步骤、微积分、极限、积分、导数、概率、函数、分数运算与方程证明",
                "数学|导数|方程|微积分|积分|极限|分数|求证|实数|微分|代数|矩阵|概率论|高数"),
        new Topic("综合", "other", "个人随笔、求职经历、自我介绍、面试过程、日常记录、职业规划、业务资料和学习计划",
                "自我介绍|一面|二面|求职|工作日记|年度总结|待办|学习计划")
    );
    public static final List<String> NAMES = TOPICS.stream().map(Topic::name).toList();
    public static String area(String name) {
        return TOPICS.stream().filter(t -> t.name.equals(name)).map(Topic::area).findFirst().orElse("other");
    }
    record Material(String title, String heading, String summary, String text, String kind, String category) {
        String passage() { return (title + "。 " + heading + " " + summary + " " + text).strip(); }
    }
    static String limit(String s, int max) {
        if (s == null) return "";
        return s.substring(0, Math.min(s.length(), max));
    }
    static Material material(String title, String summary, String body, String kind, String category) {
        String text = TagService.prose(limit(body, 6000));
        String headings = text.lines().filter(l -> l.startsWith("#")).limit(6)
                .map(l -> l.replaceFirst("^#+ *", "")).reduce("", (a,b) -> a + " " + b).strip();
        return new Material(limit(title,160), limit(headings,120),limit(TagService.prose(summary),120),
                limit(text,420),kind,Objects.toString(category,""));
    }
    record Result(String topic, String evidence, boolean review) {}
    private record Score(Topic topic, double total, String hit, double similarity, boolean strong) {}
    static Result classify(Material m, double[] similarities) {
        if (similarities.length != TOPICS.size()) throw new IllegalArgumentException();
        List<Score> ranking = new ArrayList<>();
        for (int i=0; i<TOPICS.size(); i++) {
            Topic t = TOPICS.get(i);
            double similarity = similarities[i];
            if (!Double.isFinite(similarity) || Math.abs(similarity)>1.001) throw new IllegalArgumentException();
            var title = t.terms.matcher(m.title);
            boolean explicit = title.find();
            boolean fixed = ("ALGO".equals(m.kind) && t.name.equals("算法与数据结构"))
                    || ("数学".equals(m.category) && t.name.equals("数学"));
            // 原目录仅作为辅证，跨领域条目的标题应优先于目录。
            boolean folder = m.kind.equals("BAGU") && t.terms.matcher(m.category).find();
            double value = similarity + (explicit ? .32 : 0) + (fixed ? .31 : 0) + (folder ? .16 : 0);
            if (t.terms.matcher(m.heading).find()) value += .10;
            if (t.terms.matcher(m.summary).find()) value += .065;
            value += .018 * t.terms.matcher(m.text).results().limit(3).count();
            if (m.kind.equals("BAGU") && t.area.equals("code")) value += .075;
            if (t.name.equals("综合") && m.kind.equals("INTERVIEW")) value += .17;
            String reason = explicit ? "标题包含「" + limit(title.group(),24) + "」" : fixed ? "原分类与主题一致"
                    : folder ? "参考目录「" + limit(m.category,32) + "」" : "";
            ranking.add(new Score(t,value,reason,similarity,explicit || fixed || folder));
        }
        ranking.sort(Comparator.comparingDouble(Score::total).reversed());
        Score best = ranking.getFirst();
        Score next = ranking.get(1);
        boolean review = best.total - next.total < .045 || (!best.strong && best.similarity < .43);
        String reason = best.hit.isBlank() ? "结合标题、章节和正文语义" : best.hit + "，结合正文语义";
        reason += "，首选「" + best.topic.name + "」。";
        if (review) reason += "也可能属于「" + next.topic.name + "」，建议核对。";
        return new Result(best.topic.name, reason, review);
    }
}
