import json
import unittest
from unittest.mock import AsyncMock, Mock, patch
from asyncio import Queue

from grounding import approved, eligible, ground, material
from test_index import note, source


class Grounding(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.note = note(1, 2, "原文")
        self.row = (2, 0, dict(title="标题", slug="test", heading="节"), "原文", "上下文", 1)

    def test_scope_and_revision(self):
        current = source(self.note)
        for stale in ([], [note(2, 2, "原文")], [note(1, 2, "已修改")],
                      [self.note | {"labels": ["新"]}], [self.note | {"annotations": [{"body": "改"}]}]):
            self.assertFalse(approved([self.row], 1, current, list(map(json.dumps, stale))))
        self.assertFalse(material([self.row], {}))
        self.assertFalse(approved([self.row], 2, current, [json.dumps(self.note)]))

    def test_scope_exclusions(self):
        for value in ["你好", "> 引用\n怎么做？", "文件 a：\n为什么？", "帮我联网查一下？",
                      "帮我创建笔记", "知识广场里有哪些题？", None]:
            self.assertFalse(eligible(value))
        self.assertTrue(eligible("Java 怎样实现线程复用？"))

    async def test_brief_is_only_for_generation(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(self.note)])
        incoming.put_nowait({"2": "1"})
        query = "为什么要用连接池？"
        req = dict(owner=1, messages=[{"content": "规则"}, {"content": query}])
        with patch("grounding.retrieve", return_value=([self.row], source(self.note), 3)) as retrieve:
            await ground(ws, incoming, req, Mock(), brief=True)
        self.assertEqual(retrieve.call_args.args[1], query)
        text = req["messages"][-1]["content"]
        self.assertLess(text.index("上下文"), text.index("【答复要求】"))
        self.assertTrue(text.endswith("【本轮问题】\n" + query))

    async def test_turn(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(self.note)])
        incoming.put_nowait({"2": "1"})
        req = dict(owner=1, messages=[{"content": "规则"}, {"content": "怎样查？"}])
        with patch("grounding.retrieve", return_value=([self.row], source(self.note), 3)):
            await ground(ws, incoming, req, Mock())
        self.assertEqual(ws.send_json.await_args.args[0]["ids"], [2])
        self.assertIn("上下文", req["messages"][1]["content"])
        self.assertNotIn("【答复要求】", req["messages"][1]["content"])
        self.assertIn('"source": "1"', req["messages"][1]["content"])
        self.assertNotIn("owner_id", req["messages"][1]["content"])
