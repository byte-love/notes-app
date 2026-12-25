"""Small hand-written checks, independent of the private benchmark and its mutations."""
import json
import unittest
from pathlib import Path

from citations import Citations
from note_facts import extract


class Notes(unittest.TestCase):
    def test_team_title_requires_unique_source_and_literal_support(self):
        from citations import Citations
        first = dict(source=1, title="校园 · 选课系统", text="语文试卷总分一百分")
        other = dict(source=2, title="校园 · 题库系统", text="数学试卷总分一百分")
        for rows, quote, expected in (([first],"语文试卷总分",True), ([first],"数学试卷总分",False),
                                       ([first,other],"语文试卷总分",False)):
            c = Citations(rows)
            c.team = True
            self.assertEqual(c.feed("依据〔校园｜") + c.feed(quote + "〕",final=True),
                             "依据[1]" if expected else "依据")
            self.assertEqual(bool(c.anchors),expected)

    def test_alternate_brackets_still_verify_each_source(self):
        text = "【项目】框架绑定工具【1|框架绑定工具】，按身份执行。【1｜按身份执行】\n"
        text += "| 角色 | 框架绑定工具【1|框架绑定工具】 |\n"
        out,c = self.check("框架绑定工具，按身份执行。",text,0)
        self.assertIn("【项目】框架绑定工具[1]，按身份执行。[1]",out)
        self.assertIn("| 角色 | 框架绑定工具[1] |",out)
        self.assertIn("1",c.anchors)
        out,c = self.check("框架绑定工具。","项目采用了其他工具【2|无权引用的段落】。")
        self.assertFalse(c.anchors or c.matched)
        self.assertNotIn("无权引用",out)
        code = "~~~\n【1|框架绑定工具】\n~~~\n"
        self.assertEqual(self.check("框架绑定工具。",code,0)[0],code)

    def test_joiner_waits_for_the_next_verified_clause(self):
        for sep in ("，", ",", "；"):
            first = "项目使用 Java〔1|使用 Java〕" + sep
            out, c = self.check("项目使用 Java。", first + "项目未使用 Python。\n### 另一项目\n")
            self.assertEqual(out, "项目使用 Java[1]。\n### 另一项目\n\n\n部分说法无法确认，已略去。")
            self.assertEqual(set(c.matched), {"1"})
            out, _ = self.check("项目使用 Java。", first + "具体版本尚未确认。",0)
            self.assertIn("[1]" + sep + "具体版本", out)
        out,_ = self.check("使用 Java。", "项目使用 Java；项目未使用 Python。")
        self.assertTrue(out.startswith("项目使用 Java。"))

    def test_missing_evidence_is_not_negative_evidence(self):
        out, c = self.check("项目使用 Java 执行工具。", "两个项目都没有实现多智能体。"
                            "### 项目未使用 Python\n"
                            "项目未接入编排服务〔1|执行工具〕。"
                            "项目使用 Java 执行工具〔1|执行工具〕。", 3)
        self.assertEqual(out.count("无法确认"),1)
        self.assertIn("执行工具[1]",out)
        self.assertNotIn("未使用",out)
        self.check("项目未接入外部服务。","项目未接入外部服务〔1|未接入外部服务〕。",0)
        self.check("项目使用 Spring AI。","### 项目（Spring AI，非 LangChain）\n")
        self.check("项目使用 Java。","项目是纯 Java 实现。")
        self.check("项目未接入 Redis。","项目未接入 Python〔1|未接入 Redis〕。")
        self.check("项目使用 Java。","笔记里没有记录任何项目采用过交接。")
        self.check("项目使用 Java。","本轮资料不足，无法判断项目是否使用其他语言。",0)

    def test_project_framework_exclusions(self):
        source = "项目使用 Spring AI。"
        self.check(source,"#### 项目（多智能体，但是 Spring AI，不是 **LangChain/LangGraph**）\n")
        self.check(source,"不是 `LangChain`。")
        self.check(source,"使用 LangChain、LangGraph 的只有前两个。")
        self.check(source,"使用 Spring AI，现有材料未说明是否使用 LangChain。",0)
        self.check(source,"Tool 不是 MCP 协议本身。",0)
        self.check(source,"基于 Spring AI，不涉及 LangChain / LangGraph（技术栈列的是 Spring AI）。")
        self.check("项目使用 Java，未使用 Python。","项目未使用 Java〔1|未使用 Python〕。")
        self.check("项目未使用 Java。","项目未使用 Java / Python〔1|未使用 Java〕。")
        self.check("项目不涉及 Redis。","项目不涉及 Redis〔1|不涉及 Redis〕。",0)
        self.check("项目不是 LangChain 实现。","项目不是 LangChain 实现〔1|不是 LangChain〕。",0)

    def check(self, source, reply, rejects=1, strict=True):
        texts = [source] if isinstance(source,str) else source
        evidence = [dict(source=str(i+1),text=s) for i,s in enumerate(texts)]
        outputs = set()
        for n in (1,7,1000):
            c = Citations(evidence, personal=True, strict=strict)
            out = "".join(c.feed(reply[i:i+n]) for i in range(0,len(reply),n)) + c.feed("",True)
            self.assertEqual(c.blocked,rejects,out)
            outputs.add(out)
        self.assertEqual(len(outputs),1)
        return out,c

    def test_extract_with_scope_and_number(self):
        hints = extract("模型使用三次采样。压测环境中，如果连接失败，最多重试 3 次。","连接重试")
        self.assertEqual(len(hints),1)
        self.assertIn("压测",hints[0]["适用范围"])
        self.assertIn("如果连接失败",hints[0]["适用范围"])
        self.assertIn("最多",hints[0]["限定词"])
        self.assertIn("3",hints[0]["量值"][0])
        self.assertFalse(extract("## 生产环境最多重试 5 次\n![结果](https://example.org)", "重试"))
        self.assertFalse(extract("无关项目的其他设置", "线程池"))

    def test_scope_cannot_be_transferred(self):
        for source in ("在压测环境中，缓存有效期设为30分钟。正式环境尚未确定。",
                       "压测时缓存有效期设为30分钟，线上配置还未确定。"):
            text,c = self.check(source, "生产环境缓存有效期设为30分钟〔1|缓存有效期〕。")
            self.assertNotIn("30分钟",text)
            self.assertFalse(c.anchors or c.matched)
            self.check(source,"压测时缓存有效期是30分钟〔1|缓存有效期〕。线上配置尚未确定。",0)

    def test_retain_correct_sibling_and_only_its_citation(self):
        out,c = self.check(["开发环境排队时长为3秒","生产环境使用独立的连接池"],
                    "生产环境排队时长为3秒〔1|排队时长〕。生产环境使用独立的连接池〔2|使用独立的连接池〕。")
        self.assertNotIn("3秒",out)
        self.assertIn("使用独立的连接池[2]",out)
        self.assertEqual(set(c.matched),{"2"})
        self.assertEqual(set(c.anchors),{"2"})

    def test_not_all_units_and_inequalities_are_equivalent(self):
        source = "默认最多重试3次，超时设置为500毫秒。"
        for claim in ("至少重试3次","重试次数<3次","超时为500秒","最多重试4次","超时设置为-500毫秒"):
            self.check(source,claim+"〔1|默认最多重试〕。")
        for claim in ("最多重试 3 次","重试次数≤3次","超时时间是0.5秒","超时为500ms"):
            self.check(source,claim+"〔1|默认最多重试〕。",0)

    def test_different_scopes_and_polarities(self):
        for source, claim in (("只有命中索引才会返回","只要命中索引才会返回"),
                              ("连接断开后不会触发自动重试","连接断开后会触发自动重试"),
                              ("任务超时可能导致重复执行","任务超时必然导致重复执行"),
                              ("查询失败会产生错误日志","查询失败不会产生错误日志"),
                              ("资源不足导致任务阻塞","任务阻塞导致资源不足"),
                              ("默认只有空闲连接会被回收","所有连接始终都会被回收")):
            self.check(source,claim+"〔1|"+source+"〕。")
        self.check("任务超时可能导致重复执行","发生超时后有可能重复执行〔1|任务超时可能〕。",0)

    def test_cross_note_conflict(self):
        rows = ["每次操作最多重试3次","每次操作最多重试5次"]
        self.check(rows,"两份记录都要求最多重试3次〔1|每次操作〕〔2|每次操作〕。")
        self.check(rows,"甲最多重试3次〔1|每次操作〕，乙最多重试5次〔2|每次操作〕。",0)

    def test_unverified_project_setting_and_general_example(self):
        self.check("缓存方案仅作讨论","我的项目生产环境设置为60秒。",strict=False)
        self.check("缓存方案仅作讨论","例如，可以设为60秒。实际的时长无法确认。",0,strict=False)
        self.check("配置允许延迟提交","官方文档规定允许延迟提交〔1|配置允许延迟提交〕。")
        self.check("配置允许延迟提交","原文提到允许延迟提交〔1|配置允许延迟提交〕。",0)

    def test_reference_syntax_and_literal_code(self):
        table = "| 项目 | 错误推论 | 技术栈 |\n| --- | --- | --- |\n| 项目甲 | 未使用 Java；未使用 Python | LangGraph〔1|使用 LangGraph〕 |\n"
        result, _ = self.check("项目使用 LangGraph。",table)
        self.assertIn("| 项目甲 |—| LangGraph[1] |",result)
        self.assertEqual(result.count("无法确认"),1)
        self.check("测试环境等待30秒","测试环境等待60秒[1]。")
        self.check("测试环境等待30秒","测试环境等待30秒。〔1|测试环境等待〕",0)
        self.check("测试环境等待30秒","```txt\n默认时长=50ms\n```\n",0)
        self.check("测试环境等待30秒","测试环境等待30秒〔1|测试环境等待〕。",0)

    def test_dropped_premise_and_swapped_numbers(self):
        src = "如果缓存命中，接口会直接返回结果"
        self.check(src,"接口会直接返回结果〔1|直接返回结果〕。")
        self.check(src,"缓存命中时，接口会直接返回结果〔1|直接返回结果〕。",0)
        src = "连接超时设置为5秒，请求超时设置为30秒"
        self.check(src,"连接超时设置为30秒〔1|连接超时〕。")
        self.check(src,"请求超时设置为30秒〔1|请求超时〕。",0)
        self.check(src,"我的项目正式环境采用同步提交。",strict=False)

    def test_nearby_sentence_does_not_override_specific_source(self):
        src = "订单处理失败不会触发自动重试。消息发送失败会触发自动重试。"
        self.check(src,"订单处理失败会触发自动重试〔1|触发自动重试〕。")
        self.check(src,"消息发送失败会触发自动重试〔1|触发自动重试〕。",0)

    def test_tool_source(self):
        c = Citations([],personal=True)
        c.include_tools([dict(content=json.dumps(dict(source={"path":"/notes/x","id":"2"},
                                                      body="开发环境最多重试3次。")))])
        self.assertNotIn("5次", c.feed("开发环境最多重试5次〔2|开发环境〕。",True))
        self.assertFalse(c.anchors)

    def test_benchmark_structure(self):
        from check_answer import SIZES
        from collections import Counter
        data = Path(__file__).with_name("verification_set.tsv").read_text().splitlines()
        self.assertEqual([int(s.split("\t")[0]) for s in data],list(range(1,101)))
        self.assertEqual(Counter(s.split("\t")[1] for s in data),SIZES)
        self.assertEqual(len({s.split("\t")[3] for s in data}),100)

    def test_extra_sentences_are_verbatim_unique_and_within_budget(self):
        from note_facts import extra_sentences
        from personal_notes import scope
        plan = scope([dict(role="user",content="笔记《并发》中关于锁的记录是什么？")])
        self.assertEqual(plan.query,"锁")
        self.assertIn("互斥锁", scope([dict(role="user",content="笔记《并发》里互斥锁能重入，对吗？")]).query)
        first = "锁的租约不会自动续期。"
        line = "锁的租约默认只有10秒。"
        ignored = "## 锁的配置\n~~~text\n示例代码语句。\n~~~\n![锁的图片](https://example.org)"
        body = first + "\n" + ignored + "\n" + line + line
        self.assertEqual(extra_sentences(body,plan.query,"几秒？",[first],len(line)),[(line,False)])
        self.assertEqual(extra_sentences(body,plan.query,"几秒？",[first],len(line)-1),[])
        self.assertFalse(extra_sentences(body,plan.query,"几秒？",[body],1000))

    def test_latin_aliases_and_numbers(self):
        from note_facts import extra_sentences
        a = "Redis 采用手动清理策略。"
        b = "redis 超时限制为20秒。"
        c = "Redistribution 不应当作为命中。"
        self.assertEqual(extra_sentences(a+b+c,"REDIS","具体数值",[],len(b)),[(b,False)])
        self.assertEqual(extra_sentences(a+b+c,"Redis","简述",[],90),[(a,False),(b,False)])
        self.assertFalse(extra_sentences(c,"Redis","简述",[],90))

    def test_fragment_check_does_not_join_two_non_adjacent_quotes(self):
        row = dict(source="1",text="缓存发生穿透。\n超时会返回错误。",separate=True)
        c = Citations([row],personal=True)
        self.assertFalse(c.citation("1","穿透超时"))
        self.assertFalse(c.anchors)
        self.assertEqual(c.citation("1","超时会返回错误"),"[1]")

    def test_context_and_question_both_constrain_fallback(self):
        from note_facts import extra_sentences
        body = "日志索引定时刷新。缓存到期后失效。"
        self.assertEqual(extra_sentences(body,"文档里的缓存怎么更新？","解释",["已有缓存策略"],200),
                         [("缓存到期后失效。",False)])
        self.assertFalse(extra_sentences(body,"之前的笔记怎么处理","解释",["已有缓存策略"],200))

    def test_code_comments_are_distinguished_from_prose(self):
        from note_facts import extra_sentences
        body = "~~~java\n// 连接池超时设为30秒。\npassword=示例连接池口令\n~~~\n连接池超时由环境决定。"
        self.assertEqual(extra_sentences(body,"连接池","配置",[],160),
                         [("// 连接池超时设为30秒。",True),("连接池超时由环境决定。",False)])
        comment = dict(source="1",text="# 连接池设置默认时长。",separate=True)
        self.assertFalse(Citations([comment]).citation("1","连接池设置"))
        self.assertEqual(Citations([dict(comment,code=True)]).citation("1","连接池设置"),"[1]")
        self.assertEqual(extract("关于互斥锁的租约期限。","锁")[0]["原句"],"关于互斥锁的租约期限")

    def test_pair_subject_survives_incidental_overlap_in_covered_line(self):
        from note_facts import extra_sentences
        from personal_notes import scope
        q = "笔记《甲》与《乙》里，HTTP在各自的场景起什么作用？分开引用。"
        plan = scope([dict(role="user",content=q)])
        self.assertTrue(plan.multiple)
        intro = "HTTP 的作用是传输消息。"
        target = "回调经由 HTTP 送达客户端。"
        background = "队列在各自的场景起什么作用？HTTPS 的作用不同。"
        body = intro + background + target
        self.assertEqual(extra_sentences(body,plan.query,q,[intro],1200), [(target,False)])
        self.assertFalse(extra_sentences(body,plan.query,q,["HTTPS 的作用不同。"],1200))
        self.assertFalse(extra_sentences(body,plan.query,q,[intro],len(target)-1))

    def test_pair_subject_keeps_term_boundaries_and_ignores_titles(self):
        from note_facts import extra_sentences
        from personal_notes import scope
        for topic, near in [("Redis","Redistribution"), ("Java","JavaScript"),
                            ("C++","C#"), ("连接池","连接"), ("HTTP/2","HTTP/20")]:
            q = f"对比笔记《{near}》和《乙》，{topic} 分别用来做什么？"
            plan = scope([dict(role="user", content=q)])
            first = f"{topic} 用来做演示。"
            other = f"{near} 用来做演示。"
            target = f"部署时需要检查 {topic} 的版本。"
            body = first + other + target
            with self.subTest(topic=topic):
                self.assertEqual(extra_sentences(body,plan.query,q,[first],200),[(target,False)])
                self.assertFalse(extra_sentences(body,plan.query,q,[other],200))

    def test_pair_subject_cannot_drop_a_qualifier_or_second_subject(self):
        from note_facts import extra_sentences
        for text in ("HTTP 在生产环境的作用是什么？", "HTTP 和 TCP 分别用来做什么？"):
            q = "笔记 与 里，" + text
            first = "HTTP 和 TCP 在生产环境的作用包括传输消息。"
            self.assertFalse(extra_sentences(first+"HTTP 可以本地调试。", q, q, [first], 200))

    def test_role_question_distinguishes_subject_from_request_words(self):
        from note_facts import extra_sentences
        from personal_notes import scope
        first = "请求参数用来做数据校验。"
        target = "查询参数决定分页偏移量。"
        irrelevant = "引用链接显示来源。"
        body = first + target + irrelevant

        def find(q):
            plan = scope([dict(role="user", content=q)])
            return extra_sentences(body,plan.query if plan else q,q,[first,irrelevant],200)
        self.assertEqual(find("笔记《甲》与《乙》中，参数分别负责什么？"),[(target,False)])
        self.assertFalse(find("参数"))
        self.assertFalse(find("笔记《甲》与《乙》中，笔记分别负责什么？"))
        self.assertFalse(find("笔记《甲》与《乙》中，Redis 分别负责什么？"))
        self.assertFalse(find("笔记《甲》与《乙》中，参数和缓存分别负责什么？"))

    def test_multiple_clauses_do_not_promote_the_last_unqualified_topic(self):
        from note_facts import extra_sentences
        intro = "生产环境的 HTTP 负责转发消息。"
        target = "HTTP 用于本地调试。"
        query = "笔记 与 中，只看生产环境，HTTP 负责什么？"
        self.assertFalse(extra_sentences(intro+target,query,query,[intro],200))
        query = "笔记 与 中，HTTP 负责什么？还要比较 TCP 的作用。"
        intro = "HTTP 和 TCP 的作用包括传输消息。"
        self.assertFalse(extra_sentences(intro+target,query,query,[intro],200))
