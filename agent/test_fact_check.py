import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from fact_check import verify

DRAFT = "所有设置都一定会产生相同的效果[1]。"
FIXED = "默认设置下通常如此，具体结果取决于运行时配置[1]。"


def response(issue="scope", text=FIXED, finish="stop"):
    return SimpleNamespace(text=json.dumps({"issue": issue, "answer": text}),
                           response_metadata={"finish_reason": finish}, tool_calls=[], invalid_tool_calls=[],
                           usage_metadata={"input_tokens": 40, "output_tokens": 12, "total_tokens": 52})


class ReviewTest(unittest.IsolatedAsyncioTestCase):
    async def test_fix_and_minimal_input(self):
        model = AsyncMock()
        model.ainvoke.return_value = response()
        docs = SimpleNamespace(texts={"1":["允许修改配置"], "2":["无关私人信息"]})
        answer, meta = await verify(model, "为什么？", DRAFT, docs)
        self.assertEqual(answer, FIXED)
        self.assertEqual(meta["usage"]["total_tokens"], 52)
        self.assertEqual(meta["action"], "scope")
        args, kw = model.ainvoke.call_args
        self.assertNotIn("tools", kw)
        self.assertEqual(json.loads(args[0][1][1])["excerpts"], {"1":["允许修改配置"]})
        model.ainvoke.assert_awaited_once()

    async def test_keep_verbatim(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("none")
        answer, meta = await verify(model, "示例", DRAFT, None)
        self.assertEqual((answer,meta["action"]), (DRAFT,"keep"))

    async def test_bad_rewrites_rejected_and_usage_preserved(self):
        for msg in [response(text=FIXED + "[9]"),response(text=FIXED + "[1]"),
                    response(text=FIXED + "https://example.com"), response(finish="length"),
                    response(text=""),response("unknown")]:
            model = AsyncMock()
            model.ainvoke.return_value = msg
            answer, meta = await verify(model, "示例", DRAFT, None)
            self.assertEqual((answer,meta["action"]), (DRAFT,"fallback"))
            self.assertEqual(meta["usage"]["total_tokens"], 52)

    async def test_remove_unsupported_citation_without_editor_note(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("citation", "按记录的耗时分析各步骤。（已去掉引用 [1]）")
        answer, meta = await verify(model, "示例", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (DRAFT, "fallback"))
        clean = "按记录的耗时分析各步骤。"
        model.ainvoke.return_value = response("citation", clean)
        answer, meta = await verify(model, "示例", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (clean, "citation"))

    async def test_timeout_and_cancel(self):
        model = AsyncMock()
        model.ainvoke.side_effect = asyncio.TimeoutError()
        answer, meta = await verify(model, "示例", DRAFT, None)
        self.assertEqual((answer,meta["action"]), (DRAFT,"fallback"))
        model.ainvoke.side_effect = asyncio.CancelledError()
        with self.assertRaises(asyncio.CancelledError):
            await verify(model, "示例", DRAFT, None)

    async def test_do_not_rewrite_code(self):
        model = AsyncMock()
        for draft in ["~~~py\nprint(42)\n~~~", "文字"*1000]:
            self.assertEqual(await verify(model, "示例", draft, None), (draft, None))
        model.ainvoke.assert_not_awaited()
