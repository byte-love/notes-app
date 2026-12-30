import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

import httpx
from langchain_deepseek import ChatDeepSeek

from multi_query import MultiQueryRetriever, confident_match, expand, merge, parse_rewrites, rewrite_prompt


class Queries(unittest.TestCase):
    def test_validation(self):
        self.assertEqual([["规范词", "另一表达"]], parse_rewrites(
            '~~~json\n[[1,"规范词","另一表达"]]\n~~~', 1))
        for raw in ('[]', '[[0,"x","y"]]', '[[true,"词","词"]]', '[[1,{},2]]',
                    '[[1,"test\\n",""]]', json.dumps([[1, "x" * 33, ""]]), 'invalid'):
            with self.assertRaises(ValueError):
                parse_rewrites(raw, 1)

    def test_bypass_and_failure(self):
        model = Mock()
        self.assertEqual([], expand("Redis", model))
        model.invoke.assert_not_called()
        q = "怎样使不同进程同步？"
        model.invoke.side_effect = TimeoutError()
        self.assertEqual([], expand(q, model))
        model.invoke.side_effect = None
        model.invoke.return_value = SimpleNamespace(content="invalid")
        self.assertEqual([], expand(q, model))
        model.invoke.return_value = SimpleNamespace(content='[[1,"Lock","LOCK"]]')
        self.assertEqual(["Lock"], expand(q, model))
        model.invoke.return_value = SimpleNamespace(content='[[1,"Lock","互斥"]]', tool_calls=[{}])
        self.assertEqual([], expand(q, model))

    def test_original_and_duplicate_evidence(self):
        def row(n):
            return (n, 0, {"title": "笔记", "heading": ""}, "片段", "上下文", 0.6)
        first = [row(1), row(2)]
        self.assertEqual(first, merge([("问题", first)], 5))
        rows = merge([("问题", first), ("术语", [row(3), row(2)]),
                      ("其他", [row(4), row(2)])], 5)
        self.assertEqual(4, len(rows))
        self.assertEqual({1, 3, 4}, {r[0] for r in rows[:3]})
        self.assertEqual(row(2)[:5], rows[3][:5])

    def test_confident_match_skips_rewrite_but_weak_match_does_not(self):
        strong = (1, 0, {"title": "Redis 持久化", "heading": "AOF 写操作"},
                  "AOF 记录写操作，恢复时重放日志。", "", 0.6, 0.9)
        self.assertTrue(confident_match("Redis 持久化中的 AOF 如何恢复？", [strong]))
        weak = (1, 0, {"title": "Redis", "heading": ""},
                "这里介绍缓存的基本概念。", "", 0.6, 0.9)
        self.assertFalse(confident_match("Redis 持久化中的 AOF 如何恢复？", [weak]))

        db = Mock()
        db.execute.return_value.fetchall.return_value = [(1,)]
        engine = MultiQueryRetriever(None)
        engine.hybrid.candidates = Mock(return_value=[strong])
        model = Mock()
        stats = {}
        engine.search(db, 7, {(7, 1): ("rev", None)},
                      "Redis 持久化中的 AOF 如何恢复？", model=model, stats=stats)
        model.invoke.assert_not_called()
        self.assertEqual(1, stats["routes"])

    def test_provider_and_graph(self):
        sent = []
        def respond(request):
            sent.append(json.loads(request.content))
            answer = {"role": "assistant", "content": '[[1,"并发控制","防止同时写入"]]'}
            return httpx.Response(200, json=dict(id="local", model="deepseek-flash",
                created=1, object="chat.completion", choices=[dict(index=0, message=answer,
                                                                 finish_reason="stop")]))

        q = "两个请求如何避免写冲突？"
        model = ChatDeepSeek(model="deepseek-flash", api_key="fixture", max_retries=0,
                             http_client=httpx.Client(transport=httpx.MockTransport(respond)))
        try:
            db, engine = Mock(), MultiQueryRetriever(None)
            notes = {(1, 7): ("rev", {"body": "绝不能传入改写模型"})}
            engine.hybrid.candidates = Mock(return_value=[])
            self.assertEqual([], engine.search(db, 2, notes, q, model=model))
            self.assertFalse(sent)
            stats = {}
            engine.search(db, 1, notes, q, model=model, stats=stats)
            self.assertEqual([q, "并发控制", "防止同时写入"],
                             [args.args[3] for args in engine.hybrid.candidates.call_args_list])
            self.assertEqual(3, stats["routes"])
            self.assertEqual(1, len(sent))
            self.assertEqual([{"role": "user", "content": rewrite_prompt([q])}], sent[0]["messages"])
            self.assertNotIn("tools", sent[0])
        finally:
            model.root_client.close()
            asyncio.run(model.root_async_client.close())
