import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from fact_check import verify, needs_review, claims, decision
from authority import review_references

DRAFT = "这些设置一定会产生相同的效果[1]。"
FIXED = "这些设置通常会产生相同的效果[1]。"


def response(issue="scope", text=FIXED, finish="stop", edits=None, checks=None):
    if edits is None:
        edits = {} if issue == "none" else {"1": text}
    if checks is None:
        checks = {"1": "ok", **{key: issue for key in edits}}
    return SimpleNamespace(text=json.dumps({"checks": checks, "edits": edits}),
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
            self.assertEqual(report["usage"]["total_tokens"],104)

    async def test_keep_justified_scope_and_remove_overclaim(self):
        model = AsyncMock()
        fixed = "容量达到 64 时可以尝试转换。"
        model.ainvoke.return_value = response("P1", text=fixed)
        text, report = await verify(model, "HashMap 容量达到 64 呢？", "容量达到 64 时转换。", None)
        self.assertEqual((text, report["action"]), (fixed,"fact"))

    async def test_optional_sentence_can_only_be_removed_whole(self):
        first = "初次加载通常不会触发这项操作[1]。"
        tail = "例如所有实现都要重启。"
        self.assertTrue(needs_review("如何加载？", first+tail, None))
        for candidate, action in [({"2": ""}, "extra"), ({"1": first.replace("不", "")}, "fallback"),
                                  ({"3": ""}, "fallback"), ({"2": first+"这是追加说明。"}, "fallback")]:
            model = AsyncMock()
            model.ainvoke.return_value = response("drop", edits=candidate, checks={"1":"ok","2":"drop"})
            text, meta = await verify(model,"如何加载？",first+tail,None)
            self.assertEqual(meta["action"],action)
            self.assertEqual(text,first if action=="extra" else first+tail)

    async def test_only_target_changes_and_refs_stay_local(self):
        model = AsyncMock()
        first = "  原始结果按顺序写入[2]。\n"
        for edit, expected in [(FIXED, first+FIXED),
                               (FIXED.replace("[1]", "[2]"), first+DRAFT),
                               ("可以改写。还可以添加评论。", first+DRAFT)]:
            model.ainvoke.return_value = response(edits={"2": edit}, checks={"1":"ok","2":"scope"})
            answer, meta = await verify(model, "为什么？", first+DRAFT, None)
            self.assertEqual(answer, expected)

    async def test_fix_and_minimal_input(self):
        model = AsyncMock()
        model.ainvoke.return_value = response()
        docs = SimpleNamespace(texts={"1":["允许修改配置"], "2":["无关私人信息"]})
        answer, meta = await verify(model, "为什么？", DRAFT, docs)
        self.assertEqual(answer, FIXED)
        self.assertEqual(meta["usage"]["total_tokens"], 52*meta["attempts"])
        self.assertEqual(meta["action"], "scope")
        args, kw = model.ainvoke.call_args
        self.assertNotIn("tools", kw)
        self.assertEqual(json.loads(args[0][1][1])["evidence"], {"N1":"允许修改配置"})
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
            self.assertEqual(meta["usage"]["total_tokens"], 52*meta["attempts"])

    async def test_remove_unsupported_citation_without_editor_note(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("ref", "按记录的耗时分析各步骤。（已去掉引用 [1]）")
        answer, meta = await verify(model, "示例", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (DRAFT, "fallback"))
        clean = DRAFT.replace("[1]", "")
        model.ainvoke.return_value = response("ref", clean)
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

    def test_compound_assertion_and_coverage(self):
        text = "先读取版本，随后写入（含时间，版本号）；检查 `f(x，y)`。"
        parts = claims(text)
        self.assertEqual(len(parts), 3)
        self.assertEqual("".join(parts.values()), text)
        with self.assertRaises(ValueError):
            decision(response("none"), text, {})
        self.assertTrue(needs_review("怎样操作", text, None))

    def test_limits_and_claims_cannot_be_removed_as_extras(self):
        for tail in ["锁的有效期需要覆盖任务周期。", "这里讨论的是可重复读隔离级别。",
                     "但需确认调用者权限。", "默认配置下适用。"]:
            with self.assertRaises(ValueError):
                decision(response("drop", edits={"2":""}), "通常这样处理任务即可。"+tail, {})

    def test_no_unlicensed_exceptions_or_unrelated_evidence(self):
        draft = "对象需要支持序列化[1]。"
        for key, new in [("P1", "对象需要支持序列化（除非共享引用）[1]"),
                         ("P1", "对象仅需要设置缓存容量[1]"),
                         ("N2", "对象支持自定义序列化[1]"),
                         ("scope", "对象只需共享引用[1]")]:
            with self.assertRaises(ValueError):
                decision(response(key, new), draft, {"P1":"对象需要支持序列化", "N2":"自定义序列化"})
        refs = review_references("Redis 有序集合", "避免全表扫描")
        self.assertTrue(any("紧凑" in r for r in refs))
        self.assertFalse(any("MySQL" in r for r in refs))

    async def test_repair_coverage_once_and_count_both_calls(self):
        model = AsyncMock()
        model.ainvoke.side_effect = [response("none", checks={"2":"ok"}), response()]
        tail = "必须先取得访问权限。"
        answer, meta = await verify(model, "问题", DRAFT+tail, None)
        self.assertEqual(answer, FIXED+tail)
        self.assertEqual(meta["claims"], 2)
        self.assertEqual(meta["attempts"], 2)
        self.assertEqual(meta["usage"], dict(prompt_tokens=80, completion_tokens=24, total_tokens=104))
        repair = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(repair["draft"], {"1":DRAFT})
        self.assertEqual(list(repair["repair"]), ["1"])

    async def test_http_errors_not_retried(self):
        model = AsyncMock()
        model.ainvoke.side_effect = RuntimeError("fixture")
        answer, report = await verify(model, "问题", DRAFT, None)
        self.assertEqual((answer, report["attempts"]), (DRAFT,1))
        model.ainvoke.assert_awaited_once()

    def test_scope_cannot_strengthen_uncertainty(self):
        with self.assertRaises(ValueError):
            decision(response(text="系统会在提交之后更新缓存。"), "系统可能会在提交之后更新缓存。", {})

    async def test_rejected_repairs_are_bounded(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("P99", "未知引用[1]")
        answer, meta = await verify(model, "问题", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (DRAFT, "fallback"))
        self.assertEqual(model.ainvoke.await_count, 2)
        self.assertEqual(meta["usage"]["total_tokens"], 104)

    async def test_selective_retry_keeps_valid_edit_and_filters_evidence(self):
        model = AsyncMock()
        tail = "这个任务必须每次启动[2]。"
        fix = "这个任务通常每次启动[2]。"
        model.ainvoke.side_effect = [
            response(checks={"1":"scope","2":"N2"}, edits={"1":FIXED,"2":"执行 resetAll()。"}),
            response(checks={"2":"scope"}, edits={"2":fix})]
        docs = SimpleNamespace(texts={"1":["本句之外的资料"], "2":["只读资料"]})
        result, meta = await verify(model, "问题", DRAFT+tail, docs)
        retry = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(retry["draft"], {"2":tail})
        self.assertEqual(retry["evidence"], {"N2":"只读资料"})
        self.assertNotIn(FIXED, str(retry))
        self.assertEqual(result, FIXED+fix)
        self.assertEqual((meta["rechecked"], meta["unresolved"]), (1,0))
        self.assertEqual(meta["usage"]["total_tokens"],104)

    async def test_partial_survives_timeout_invalid_and_out_of_scope_repair(self):
        tail = "第二条信息一定会生效。"
        for retry in [asyncio.TimeoutError(), response("drop", ""), response("none"),
                      response(checks={"1":"ok","2":"scope"}, edits={"2":tail+"额外 500 字节"})]:
            model = AsyncMock()
            model.ainvoke.side_effect = [response(), retry]
            text, meta = await verify(model, "问题", DRAFT+tail, None)
            self.assertEqual(text, FIXED+tail)
            self.assertEqual((meta["action"], meta["unresolved"]), ("scope",1))
            self.assertEqual(meta["usage"]["total_tokens"],52 if isinstance(retry,Exception) else 104)

    async def test_missing_condition_prompt_and_grounded_fix(self):
        model = AsyncMock()
        draft = "缓存写入支持回滚。"
        source = "存储引擎　仅当开启日志时缓存写入支持回滚。"
        fixed = "仅当开启日志时缓存写入支持回滚。"
        model.ainvoke.return_value = response("P1",fixed)
        with unittest.mock.patch("fact_check.review_references",return_value=[source]):
            result, meta = await verify(model,"缓存写入何时支持回滚？",draft,None)
        self.assertEqual(result,fixed)
        self.assertEqual(meta["action"],"fact")
        self.assertEqual(json.loads(model.ainvoke.call_args.args[0][1][1])["constraints"],{"1":["P1"]})

    async def test_bad_structure_cannot_change_accepted_claims(self):
        model = AsyncMock()
        tail = "只有达到标准时才允许提交。"
        msg = response()
        msg.text = '{"checks":{"1":"ok"},"edits":[]}'
        model.ainvoke.side_effect = [response(),msg]
        text, meta = await verify(model,"问题", DRAFT+tail, None)
        self.assertEqual(text,FIXED+tail)
        self.assertEqual(meta["unresolved"],1)

    async def test_thin_hedge_on_threshold_needs_evidence(self):
        model = AsyncMock()
        draft = "数据达到 10 条时开始处理。"
        fixed = "数据超过 10 条时开始处理。"
        model.ainvoke.side_effect = [response("scope","通常"+draft), response("P1",fixed)]
        with unittest.mock.patch("fact_check.review_references",return_value=["任务调度　"+fixed]):
            text, meta = await verify(model, "数据何时开始处理？", draft, None)
        self.assertEqual((text,meta["rechecked"]), (fixed,1))

    async def test_scope_repair_cannot_rewrite_prior_ok(self):
        model = AsyncMock()
        tail = "第二句话只是用来测试。"
        model.ainvoke.side_effect = [response("none"),response(checks={"1":"scope","2":"ok"})]
        text, meta = await verify(model,"问题",DRAFT+tail,None)
        self.assertEqual((text,meta["action"]), (DRAFT+tail,"keep"))
        self.assertEqual(json.loads(model.ainvoke.call_args.args[0][1][1])["draft"], {"2":tail})
