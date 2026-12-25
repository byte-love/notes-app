"""Local tests for the supervisor. No model or test account required."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock

from supervisor import check_draft_claim, MANAGE, TOOLS, choose, classify, specialist_prompt, concise_knowledge, PROMPTS


class SupervisorTest(unittest.IsolatedAsyncioTestCase):
    def test_general_usage_still_respects_source_scope(self):
        from supervisor import public_question
        for text in ("我们平时说的 API 是什么？","日常我们沟通说的模型技能指什么？"):
            self.assertEqual(public_question("knowledge",text),text)
            self.assertTrue(concise_knowledge("knowledge",text))
        for text in ("我们项目里的 API 是什么？","笔记里我们平时说的 API 指什么？","我们平时说的这个项目用什么？"):
            self.assertFalse(public_question("knowledge",text))

    def test_single_and_combined_tasks(self):
        for question, expected in [
            ("帮我把这篇笔记移到学习分类", "notes"),
            ("帮我联网查找 Python 教程，再整理成一篇笔记", "mixed"),
            ("先查官网资料，随后生成一份草稿", "mixed"),
            ("把今天学到的知识汇总成笔记", "notes"),
            ("为什么麦克风会有回声？", "knowledge"),
            ("考考我笔记里的算法", "study"),
            ("帮我写一首诗", "general"),
            ("这个网站的功能入口在哪", "site"),
            ("大肥鱼用了 LangGraph 吗？", "site"),
            ("你有长期记忆吗？", "site"),
            ("byte-love 最新版本更新了什么？", "site"),
            ("我的笔记中的项目有没有涉及到多智能体？", "knowledge"),
            ("网上搜一下 Linux 的最新版本", "web"),
        ]:
            with self.subTest(question=question):
                self.assertEqual(classify(question), expected)

    async def test_directory_scope_and_followup(self):
        for question in ("这里有哪些笔记？", "个人笔记有哪几篇？", "优先讲讲个人笔记的6条，你知道每条大概都讲了什么吗？",
                         "当前分类下的内容", "总结一下我所有的笔记", "人工智能领域里找缓存", "我的收藏有哪些笔记？",
                         "人工智能有多少篇笔记？","这里都写了啥","我有什么笔记","这里有和智能体有关的吗？"):
            self.assertEqual(classify(question), "directory", question)
        self.assertEqual(classify("你找找哪些笔记跟智能体相关"), "knowledge")
        self.assertEqual(classify("我的笔记是如何介绍缓存穿透的？"), "knowledge")
        self.assertEqual(classify("把这篇笔记移动到学习分类"), "notes")
        self.assertEqual(TOOLS["directory"], {"list_categories", "list_notes", "get_note_summaries", "read_notes"})
        history = [{"role":"system","content":"系统"},{"role":"user","content":"这里有哪些笔记？"},
                   {"role":"assistant","content":"这里有多篇笔记"},{"role":"user","content":"继续"}]
        self.assertEqual(await choose(history, AsyncMock()), ("directory",None))

    async def test_expand_only_after_offer(self):
        from supervisor import DIRECTORY_MISS, expand_directory
        msgs = [{"role":"system","content":""},{"role":"user","content":"这个目录里有线程池吗？"},
                {"role":"assistant","content":DIRECTORY_MISS},{"role":"user","content":"好的"}]
        self.assertEqual(await choose(msgs,AsyncMock()), ("directory",None))
        msgs[-1]["content"] = "不用了"
        self.assertFalse(expand_directory(msgs))
        msgs[-2]["content"] = "需要更多解释吗？"
        msgs[-1]["content"] = "可以"
        self.assertFalse(expand_directory(msgs))

    def test_draft_claim(self):
        msg = "已经生成一份待确认的笔记草稿"
        self.assertIn("没有生成", check_draft_claim(msg, False))
        self.assertIn("没有生成", check_draft_claim("据此整理了一份概览草稿，尚未写入", False))
        self.assertEqual(check_draft_claim(msg, True), msg)
        self.assertEqual(check_draft_claim("需要哪一章？", False), "需要哪一章？")

    def test_knowledge_scope_is_based_on_question_not_search_hits(self):
        generic = specialist_prompt("knowledge", "为什么要用连接池？")
        self.assertIn("通用", generic)
        self.assertIn("反例", generic)
        self.assertNotIn("优先用已有原文", generic)
        for question in ("只根据我的笔记讲解", "这个项目里是怎么做的？", "文中如何描述？",
                         "【当前页资料】材料\n【本轮问题】为什么要用连接池？"):
            self.assertIn("原文", specialist_prompt("knowledge", question))
            self.assertNotEqual(generic, specialist_prompt("knowledge", question))
        self.assertTrue(concise_knowledge("knowledge", "为什么要用连接池？"))
        self.assertTrue(concise_knowledge("knowledge", "为什么第一行会被跳过？"))
        for expanded in ("第一点讲原理，第二点讲用途", "请详细比较几种连接池并举例", "只根据我的笔记讲解", "继续讲上一个例子",
                         "【当前页资料】材料\n【本轮问题】怎么做？", "是什么？如何用？"):
            self.assertFalse(concise_knowledge("knowledge", expanded))
        self.assertFalse(concise_knowledge("study", "考我一道题"))

    def test_other_experts_keep_prompts(self):
        for name in PROMPTS.keys() - {"knowledge"}:
            self.assertEqual(specialist_prompt(name, "只查我的笔记"), PROMPTS[name])

    def test_public_lookup_keeps_scope_separate_from_answer_length(self):
        from supervisor import public_question
        for expert in PROMPTS.keys() - {"knowledge"}:
            self.assertFalse(public_question(expert, "Redis 的持久化？"))
        page = "【当前页资料】仅本账号可见的 SQL\n【本轮问题】"
        for text in ("根据我的笔记讲解 Redis 锁", "这个项目中 Redis 怎么用？",
                     "只根据原文核实 Redis 这段是否正确？", page + "解释 Redis",
                     "【当前页资料】Redis 过期", "文件 note.txt：\nRedis 过期对吗？",
                     "> Redis 锁\n真的吗？", "只按资料解释 Java 反射", None, []):
            self.assertFalse(public_question("knowledge", text))
            self.assertFalse(concise_knowledge("knowledge", text))
        for text in ("分别比较 Java 两种方法", "我的笔记说 Redis 锁永不失效，对吗？"):
            self.assertEqual(public_question("knowledge", text), text)
            self.assertFalse(concise_knowledge("knowledge", text))
        query = "Redis 的过期键会立即删除，这个说法对吗？"
        self.assertEqual(public_question("knowledge", page + query), query)
        self.assertIn("分别说明原文", specialist_prompt("knowledge", page + query))

    def test_tool_boundary(self):
        self.assertFalse(TOOLS["site"] | TOOLS["general"])
        self.assertEqual({k for k,v in TOOLS.items() if MANAGE & v}, {"notes"})
        self.assertEqual({k for k,v in TOOLS.items() if "search_web" in v}, {"mixed","web"})

    async def test_context_excluded(self):
        model = AsyncMock()
        model.ainvoke.return_value = SimpleNamespace(text="study", usage_metadata={"input_tokens":11})
        messages = [{"content":"系统"}, {"content":"【当前页资料】联网查找私人内容\n【本轮问题】继续"}]
        route, usage = await choose(messages, model)
        self.assertEqual(route, "study")
        self.assertNotIn("私人内容", str(model.ainvoke.call_args))
        self.assertEqual(usage["prompt_tokens"], 11)

    async def test_no_model_for_clear_request(self):
        model = AsyncMock()
        self.assertEqual(await choose([{"content":"二分查找的原理是什么？"}], model), ("knowledge", None))
        model.ainvoke.assert_not_called()

    async def test_bad_or_missing_prediction(self):
        model = AsyncMock()
        model.ainvoke.return_value = SimpleNamespace(text="unknown", usage_metadata={})
        messages = [{"content":"系统"}, {"content":"继续"}]
        self.assertEqual((await choose(messages, model))[0], "knowledge")
        model.ainvoke.side_effect = TimeoutError
        with self.assertLogs(level="WARNING"):
            self.assertEqual(await choose(messages, model), ("knowledge", None))
