"""No model, database or account required."""
import unittest
from unittest.mock import AsyncMock
from citations import Citations, locator
from personal_notes import scope
from supervisor import choose


def chat(question, history=""):
    prior = [dict(role="user",content=history),dict(role="assistant",content="无关的模拟回答[1]")] if history else []
    return [dict(role="system",content="system"), *prior, dict(role="user",content=question)]


class Personal(unittest.IsolatedAsyncioTestCase):
    async def test_titles_do_not_enable_actions(self):
        for word in ("删除笔记", "帮我联网查询", "收录", "知识广场", "写一篇笔记", "使用指南"):
            messages = chat(f"只按我的笔记《{word}》回答，文中关于检索的原话是什么？")
            model = AsyncMock()
            self.assertEqual(await choose(messages,model), ("knowledge",None))
            model.ainvoke.assert_not_called()
            plan = scope(messages)
            self.assertTrue(plan.strict)
            self.assertEqual(plan.titles,(word,))
            self.assertEqual(plan.query,"检索")
        self.assertEqual((await choose(chat("把笔记《旧标题》移动到工作分类"), AsyncMock()))[0],"notes")

    def test_no_history_on_unrelated_message(self):
        self.assertIsNone(scope(chat("那平常我们说的技能指什么？", "介绍一种技能"),["old"]))
        self.assertIsNotNone(scope(chat("那我笔记里平常说的技能指什么？", "介绍一种技能"),["old"]))
        for q in ("为什么要用线程池？", "换个问题，解释一下 JVM", "文件 foo：\n我的笔记", "> 我的笔记\n解释一下",
                  "不要参考笔记", "【当前页资料】私有", "联网搜索我的笔记", "你好"):
            self.assertIsNone(scope(chat(q,"我的笔记里记录了什么？"),["old"]),q)
        self.assertIsNone(scope(chat("它呢？"),["a"]))
        self.assertIsNone(scope(chat("那它呢？","文件 a：\n旧笔记"),["a"]))

    def test_pin_and_follow(self):
        prior="只按我的笔记《第一册》和《第二册》对比项目细节"
        for q in ("那第二篇的配置呢？","后者有什么限制？"):
            plan = scope(chat(q,prior), ["aa","bb"])
            self.assertEqual(plan.slugs,("bb",))
            self.assertTrue(plan.strict and plan.follow)
            self.assertFalse(plan.titles)
        self.assertEqual(scope(chat("第一篇呢？",prior)).titles,("第一册",))
        self.assertTrue(scope(chat("第三篇呢？",prior),["aa"]).unresolved)
        self.assertFalse(scope(chat("请看我的笔记《乙》",prior),["aa"]).follow)
        self.assertEqual(scope(chat("对比我的笔记《甲》和《乙》对缓存的说法")).query,"缓存")
        continued = scope(chat("那为什么这样做？","我的笔记《工程细节》中关于连接池的说法"),["aa"])
        self.assertIn("连接池",continued.query)
        self.assertNotIn("工程细节",continued.query)
        no_slug = scope(chat("那具体怎么做的？","我的项目中如何处理重试？"))
        self.assertIn("处理重试",no_slug.query)
        self.assertNotIn("无关的模拟回答",no_slug.query)

    def test_boundaries(self):
        plan = scope(chat("只依据笔记核实 Redis 锁对吗？"))
        self.assertFalse(plan.checking)
        self.assertIn("禁止推断",plan.instructions())
        check = scope(chat("我的项目中 Redis 锁的设计合理吗？"))
        self.assertTrue(check.checking)
        self.assertIn("核实结论",check.instructions())
        self.assertIn("分别标注",scope(chat("综合多篇笔记分析异同")).instructions())

    def test_traces_and_conflicting_values(self):
        for step in (1,5,512):
            c = Citations([dict(source="1",text="本项目缓存时长为30分钟",slug="abc")],personal=True)
            text = "缓存时长为60分钟〔1|缓存时长为30分钟〕。按记录是30分钟〔1|缓存时长为30分钟〕。"
            out = "".join(c.feed(text[i:i+step]) for i in range(0,len(text),step)) + c.feed("",True)
            self.assertNotIn("60",out)
            self.assertIn("无法确认",out)
            self.assertIn("30分钟[1]",out)
            self.assertEqual(c.anchors,{"1":locator("缓存时长为30分钟")})
            self.assertNotIn("缓存",c.anchors["1"])
            self.assertEqual(c.slugs,{"abc"})
        c = Citations([dict(source="1",text="需要等待30秒")],personal=True)
        self.assertIn("不是60秒",c.feed("不是60秒〔1|需要等待30秒〕。",True))

    def test_wrong_note_and_unverifiable_markers(self):
        c = Citations([dict(source="1",text="# 仅有标题\n甲方案的假设"),
                       dict(source="2",text="乙方案的结论")],personal=True)
        self.assertEqual(c.feed("回答〔1|乙方案的结论〕〔2|甲方案的假设〕〔1|仅有标题〕〔3|完全不存在〕。",True),"回答。")
        self.assertFalse(c.anchors)
        self.assertEqual(c.rejected,4)
        self.assertEqual(c.feed("乙方案的结论[2]",True),"乙方案的结论[2]")
        self.assertIn("2", c.anchors)
        c = Citations([dict(source="1",text="图片识别文字",image="1")])
        self.assertEqual(c.feed("图中〔1|图片识别文字〕",True),"图中[1]")
        self.assertFalse(c.anchors)
