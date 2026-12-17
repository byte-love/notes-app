import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from fact_check import verify, needs_review

DRAFT = "所有设置都一定会产生相同的效果[1]。"
FIXED = "默认设置下通常如此，具体结果取决于运行时配置[1]。"


def response(issue="scope", text=FIXED, finish="stop", edits=None):
    if edits is None:
        edits = {} if issue == "none" else {"1": text}
    return SimpleNamespace(text=json.dumps({"issue": issue, "edits": edits}),
                           response_metadata={"finish_reason": finish}, tool_calls=[], invalid_tool_calls=[],
                           usage_metadata={"input_tokens": 40, "output_tokens": 12, "total_tokens": 52})


class ReviewTest(unittest.IsolatedAsyncioTestCase):
    def test_extra_condition_triggers_review(self):
        for draft in ("必须手动清空。", "每次都要重试。", "前提是开启服务。", "补充：这里还有一种方法。"):
            self.assertTrue(needs_review("怎么做？", draft, None))
        self.assertFalse(needs_review("解释栈", "栈遵循后进先出。", None))

    async def test_unsupported_reviewer_additions_rejected(self):
        for change in [DRAFT + "另一个条件是写入成功。", "重试必须先重启服务，再等待30秒。",
                       "默认设置下通常如此，每次都应检查版本。", "修改前调用 resetCache() 清空数据。"]:
            model = AsyncMock()
            model.ainvoke.return_value = response(text=change)
            text, report = await verify(model, "怎么做？", DRAFT, None)
            self.assertEqual((text, report["action"]), (DRAFT,"fallback"))
            self.assertEqual(report["usage"]["total_tokens"],52)

    async def test_keep_justified_scope_and_remove_overclaim(self):
        model = AsyncMock()
        fixed = "容量达到 64 时可以尝试转换，并非必须转换。"
        model.ainvoke.return_value = response(text=fixed)
        text, report = await verify(model, "容量达到 64 呢？", DRAFT, None)
        self.assertEqual((text, report["action"]), (fixed,"scope"))

    async def test_optional_sentence_can_only_be_removed_whole(self):
        first = "初次加载通常不会触发这项操作[1]。"
        tail = "例如所有实现都要重启。"
        self.assertTrue(needs_review("如何加载？", first+tail, None))
        for candidate, action in [({"2": ""}, "extra"), ({"1": first.replace("不", "")}, "fallback"),
                                  ({"3": ""}, "fallback"), ({"2": first+"这是追加说明。"}, "fallback")]:
            model = AsyncMock()
            model.ainvoke.return_value = response("extra", edits=candidate)
            text, meta = await verify(model,"如何加载？",first+tail,None)
            self.assertEqual(meta["action"],action)
            self.assertEqual(text,first if action=="extra" else first+tail)

    async def test_only_target_changes_and_refs_stay_local(self):
        model = AsyncMock()
        first = "  原始结果按顺序写入[2]。\n"
        for edit, expected in [(FIXED, first+FIXED),
                               (FIXED.replace("[1]", "[2]"), first+DRAFT),
                               ("可以改写。还可以添加评论。", first+DRAFT)]:
            model.ainvoke.return_value = response(edits={"3": edit})
            answer, meta = await verify(model, "为什么？", first+DRAFT, None)
            self.assertEqual(answer, expected)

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
