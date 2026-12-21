import asyncio
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from fact_check import verify, _review_draft, needs_review, claims, decision, publication_issue
from authority import review_references

DRAFT = "这些设置一定会产生相同的效果[1]。"
FIXED = "这些设置通常会产生相同的效果[1]。"


def response(issue="scope", text=FIXED, finish="stop", edits=None, checks=None, facts=None):
    if edits is None:
        edits = {} if issue == "none" else {"1": text}
    if checks is None:
        checks = {"1": "ok", **{key: issue for key in edits}}
    if facts is None:
        facts = {}
        for k, op in checks.items():
            ref = op.split(":")[-1].split(".")[0]
            mark = "~" if op.startswith("add:") else "-"
            facts[k] = [mark+ref if ref.startswith(("P","N")) else "?"]
    return SimpleNamespace(text=json.dumps({"facts":facts,"checks": checks, "edits": edits}),
                           response_metadata={"finish_reason": finish}, tool_calls=[], invalid_tool_calls=[],
                           usage_metadata={"input_tokens": 40, "output_tokens": 12, "total_tokens": 52})


class ReviewTest(unittest.IsolatedAsyncioTestCase):
    def test_extra_condition_alone_does_not_trigger_review(self):
        for draft in ("必须手动清空。", "每次都要重试。", "前提是开启服务。", "补充：这里还有一种方法。"):
            self.assertFalse(needs_review("怎么做？", draft, None))
        self.assertFalse(needs_review("解释栈", "栈遵循后进先出。", None))

    async def test_unsupported_reviewer_additions_rejected(self):
        for change in [DRAFT + "另一个条件是写入成功。", "重试必须先重启服务，再等待30秒。",
                       "默认设置下通常如此，每次都应检查版本。", "修改前调用 resetCache() 清空数据。"]:
            model = AsyncMock()
            model.ainvoke.return_value = response(text=change)
            text, report = await _review_draft(model, "怎么做？", DRAFT, None)
            self.assertEqual((text, report["action"]), (DRAFT,"fallback"))
            self.assertEqual(report["usage"]["total_tokens"],104)

    async def test_keep_justified_scope_and_remove_overclaim(self):
        model = AsyncMock()
        fixed = "容量达到 64 时可以尝试转换。"
        model.ainvoke.return_value = response("P1", text=fixed)
        text, report = await _review_draft(model, "HashMap 容量达到 64 呢？", "容量达到 64 时转换。", None)
        self.assertEqual((text, report["action"]), (fixed,"fact"))

    async def test_optional_sentence_can_only_be_removed_whole(self):
        first = "初次加载通常不会触发这项操作[1]。"
        tail = "例如所有实现都要重启。"
        self.assertFalse(needs_review("如何加载？", first+tail, None))
        for candidate, action in [({"2": ""}, "extra"), ({"1": first.replace("不", "")}, "fallback"),
                                  ({"3": ""}, "fallback"), ({"2": first+"这是追加说明。"}, "fallback")]:
            model = AsyncMock()
            model.ainvoke.return_value = response("drop", edits=candidate, checks={"1":"ok","2":"drop"})
            text, meta = await _review_draft(model,"如何加载？",first+tail,None)
            self.assertEqual(meta["action"],action)
            self.assertEqual(text,first if action=="extra" else first+tail)

    async def test_only_target_changes_and_refs_stay_local(self):
        model = AsyncMock()
        first = "  原始结果按顺序写入[2]。\n"
        for edit, expected in [(FIXED, first+FIXED),
                               (FIXED.replace("[1]", "[2]"), first+DRAFT),
                               ("可以改写。还可以添加评论。", first+DRAFT)]:
            model.ainvoke.return_value = response(edits={"2": edit}, checks={"1":"ok","2":"scope"})
            answer, meta = await _review_draft(model, "为什么？", first+DRAFT, None)
            self.assertEqual(answer, expected)

    async def test_fix_and_minimal_input(self):
        model = AsyncMock()
        model.ainvoke.return_value = response()
        docs = SimpleNamespace(texts={"1":["允许修改配置"], "2":["无关私人信息"]})
        answer, meta = await _review_draft(model, "为什么？", DRAFT, docs)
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
        answer, meta = await _review_draft(model, "示例", DRAFT, None)
        self.assertEqual((answer,meta["action"]), (DRAFT,"keep"))

    async def test_bad_rewrites_rejected_and_usage_preserved(self):
        for msg in [response(text=FIXED + "[9]"),response(text=FIXED + "[1]"),
                    response(text=FIXED + "https://example.com"), response(finish="length"),
                    response(text=""),response("unknown")]:
            model = AsyncMock()
            model.ainvoke.return_value = msg
            answer, meta = await _review_draft(model, "示例", DRAFT, None)
            self.assertEqual((answer,meta["action"]), (DRAFT,"fallback"))
            self.assertEqual(meta["usage"]["total_tokens"], 52*meta["attempts"])

    async def test_remove_unsupported_citation_without_editor_note(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("ref", "按记录的耗时分析各步骤。（已去掉引用 [1]）")
        answer, meta = await _review_draft(model, "示例", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (DRAFT, "fallback"))
        clean = DRAFT.replace("[1]", "")
        model.ainvoke.return_value = response("ref", clean)
        answer, meta = await _review_draft(model, "示例", DRAFT, None)
        self.assertEqual((answer, meta["action"]), (clean, "citation"))

    async def test_timeout_and_cancel(self):
        model = AsyncMock()
        model.ainvoke.side_effect = asyncio.TimeoutError()
        answer, meta = await _review_draft(model, "示例", DRAFT, None)
        self.assertEqual((answer,meta["action"]), (DRAFT,"fallback"))
        model.ainvoke.side_effect = asyncio.CancelledError()
        with self.assertRaises(asyncio.CancelledError):
            await _review_draft(model, "示例", DRAFT, None)

    async def test_do_not_rewrite_code(self):
        model = AsyncMock()
        for draft in ["~~~py\nprint(42)\n~~~", "文字"*1000]:
            self.assertEqual(await _review_draft(model, "示例", draft, None), (draft, None))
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
        answer, meta = await _review_draft(model, "问题", DRAFT+tail, None)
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
        answer, report = await _review_draft(model, "问题", DRAFT, None)
        self.assertEqual((answer, report["attempts"]), (DRAFT,1))
        model.ainvoke.assert_awaited_once()

    def test_scope_cannot_strengthen_uncertainty(self):
        with self.assertRaises(ValueError):
            decision(response(text="系统会在提交之后更新缓存。"), "系统可能会在提交之后更新缓存。", {})

    async def test_rejected_repairs_are_bounded(self):
        model = AsyncMock()
        model.ainvoke.return_value = response("P99", "未知引用[1]")
        answer, meta = await _review_draft(model, "问题", DRAFT, None)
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
        result, meta = await _review_draft(model, "问题", DRAFT+tail, docs)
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
            text, meta = await _review_draft(model, "问题", DRAFT+tail, None)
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
            result, meta = await _review_draft(model,"缓存写入何时支持回滚？",draft,None)
        self.assertEqual(result,fixed)
        self.assertEqual(meta["action"],"fact")
        self.assertEqual(json.loads(model.ainvoke.call_args.args[0][1][1])["constraints"],{"1":["P1"]})

    async def test_bad_structure_cannot_change_accepted_claims(self):
        model = AsyncMock()
        tail = "只有达到标准时才允许提交。"
        msg = response()
        msg.text = '{"checks":{"1":"ok"},"edits":[]}'
        model.ainvoke.side_effect = [response(),msg]
        text, meta = await _review_draft(model,"问题", DRAFT+tail, None)
        self.assertEqual(text,FIXED+tail)
        self.assertEqual(meta["unresolved"],1)

    async def test_thin_hedge_on_threshold_needs_evidence(self):
        model = AsyncMock()
        draft = "数据达到 10 条时开始处理。"
        fixed = "数据超过 10 条时开始处理。"
        model.ainvoke.side_effect = [response("scope","通常"+draft), response("P1",fixed)]
        with unittest.mock.patch("fact_check.review_references",return_value=["任务调度　"+fixed]):
            text, meta = await _review_draft(model, "数据何时开始处理？", draft, None)
        self.assertEqual((text,meta["rechecked"]), (fixed,1))

    async def test_scope_repair_cannot_rewrite_prior_ok(self):
        model = AsyncMock()
        tail = "第二句话只是用来测试。"
        model.ainvoke.side_effect = [response("none"),response(checks={"1":"scope","2":"ok"})]
        text, meta = await _review_draft(model,"问题",DRAFT+tail,None)
        self.assertEqual((text,meta["action"]), (DRAFT+tail,"keep"))
        self.assertEqual(json.loads(model.ainvoke.call_args.args[0][1][1])["draft"], {"2":tail})

    def test_condition_and_result_corrected_together(self):
        draft = "批处理达到上限时，任务会直接丢弃。"
        fixed = "批处理超过上限时，任务会排队等待。"
        evidence = {"P1": "批处理　" + fixed}
        self.assertEqual(decision(response("P1", fixed, facts={"1":["-P1","-P1"]}), draft, evidence), (fixed, "fact"))
        for bad in ("批处理超过上限时，任务会清空数据。",
                    "批处理超过上限时，任务会排队等待。需要重启。",
                    "批处理超过上限时，任务会排队等待 900 秒。"):
            with self.assertRaises(ValueError):
                decision(response("P1", bad, facts={"1":["-P1","-P1"]}), draft, evidence)

    def test_copy_missing_public_condition_only(self):
        draft = "任务支持失败重试[1]。"
        limit = "任务重试受执行期限限制。"
        evidence = {"P1": "调度　" + limit + "未提交的任务可以取消。", "N1": limit}
        self.assertEqual(decision(response("add:P1", limit), draft, evidence), (draft+limit, "fact"))
        for source, value in [("add:N1", limit), ("add:P3", limit), ("add:P1", limit+"[1]"),
                              ("add:P1", "任务重试受执行期限限制并总是成功。"),
                              ("add:P1", "执行期限限制。"), ("add:P1", "任务重试受执行期限限制。未提交的任务可以取消。")]:
            with self.assertRaises(ValueError):
                decision(response(source, value), draft, evidence)
        for value in ["其他设置可以随时更改。", "任务重试受执行期限限制[1]。", "任务重试受执行期限限制 [2]。"]:
            with self.assertRaises(ValueError):
                decision(response("add:P1", value), draft, {"P1": "调度　"+value})
        with self.assertRaises(ValueError):
            decision(response("add:P1", limit), draft+limit, evidence)

    def test_trim_only_removes_a_separable_tail(self):
        core = "使用队列可以按提交顺序处理任务"
        tail = "，此外还必须重启实例[1]。"
        self.assertEqual(decision(response("trim", core, facts={"1":["?","?"]}), core+tail, {}), (core+"。", "extra"))
        for head, end, change in [(core, tail, "重启后"+core), (core, tail, "使用队列可以按提交"),
                (core, "，但需确认访问权限。", core),
                ("如果启用了优先级队列", "，此外还要检查顺序。", "如果启用了优先级队列"),
                (core, "，并在提交前检查输入。", core)]:
            with self.assertRaises(ValueError):
                decision(response("trim", change, facts={"1":["?","?"]}), head+end, {})

    def test_compound_cannot_swap_citations_or_cross_private_sources(self):
        draft = "服务采用分批写入[1]，结果会暂存[2]。"
        for action, value in [("scope", "服务通常采用分批写入[2]，结果会暂存[1]。"),
                              ("N1", "服务采用分批写入[1]，结果会保留[2]。")]:
            with self.assertRaises(ValueError):
                decision(response(action, value, facts={"1":["?","-N1"]}), draft, {"N1":"结果会保留"})
        self.assertEqual(decision(response("P1", "服务采用分批写入[1]，结果会保留[2]。", facts={"1":["?","-P1"]}),
                                  draft, {"P1":"结果会保留。"}), ("服务采用分批写入[1]，结果会保留。","fact"))

    async def test_retry_keeps_the_entire_failed_sentence_and_gives_guidance(self):
        model = AsyncMock()
        draft = "授权完成后，服务一定会提供查询结果。"
        fix = "授权完成后，服务通常会提供查询结果。"
        model.ainvoke.side_effect = [response(text="服务必须在夜间执行。", facts={"1":["?","?"]}),
                                     response(text=fix, facts={"1":["?","?"]})]
        result, meta = await _review_draft(model,"何时可以查询？",draft,None)
        payload = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(payload["draft"], {"1":draft})
        self.assertIn("scope",payload["repair"]["1"])
        self.assertEqual((result,meta["unresolved"]),(fix,0))

    def test_ref_removal_cannot_move_another_reference(self):
        draft = "请求到达节点[1]，结果写入队列[2]。"
        with self.assertRaises(ValueError):
            decision(response("ref", "请求到达节点，结果写入队列[1]。", facts={"1":["?","?"]}), draft, {})
        text = draft.replace("[2]", "")
        self.assertEqual(decision(response("ref", text, facts={"1":["?","?"]}), draft, {}), (text, "citation"))

    def test_duplicate_additions_cannot_accumulate(self):
        draft = "任务支持失败重试。应当记录任务重试次数。"
        limit = "任务重试受执行期限限制。"
        with self.assertRaises(ValueError):
            decision(response("add:P1", edits={"1":limit,"2":limit}), draft, {"P1":"调度　"+limit})

    def test_cannot_delete_compound_requirement_or_invent_public_answer(self):
        core = "任务进入队列后会收到确认。"
        for tail in ["如果开启日志，服务会写入记录。", "服务在写入前，应当先核对权限。", "任务可能失败，但需保留日志。"]:
            with self.assertRaises(ValueError):
                decision(response("drop", edits={"2":""}, facts={"1":["?"],"2":["?","?"]}), core+tail, {})
        with self.assertRaises(ValueError):
            decision(response("P1","批处理进入队列后，结果会保留。", facts={"1":["-P1","?"]}),
                     "批处理不开启时，结果会保留。", {"P1":"无关资料"})

    async def test_sentence_mode_still_enforces_clause_limit(self):
        model = AsyncMock()
        draft = "提交任务，"*48+"任务超时。"
        self.assertEqual(await _review_draft(model,"问题",draft,None),(draft,None))
        model.ainvoke.assert_not_called()

    async def test_can_pick_verified_sentence_without_copying_it(self):
        draft = "批处理达到上限时，任务会直接丢弃。"
        fixed = "批处理超过上限时，任务会排队等待。"
        for choice, expected in [("use:P1.1",fixed), ("use:P1.2",draft), ("use:N1.1",draft)]:
            model = AsyncMock()
            model.ainvoke.return_value = response("none", checks={"1":choice}, facts={"1":["-P1","-P1"]})
            with unittest.mock.patch("fact_check.review_references", return_value=["队列　"+fixed]):
                answer, meta = await _review_draft(model, "批处理会丢失吗？", draft, None)
            self.assertEqual(answer,expected)
            data = json.loads(model.ainvoke.call_args.args[0][1][1])
            self.assertEqual(data["choices"]["1"]["use:P1.1"],fixed.rstrip("。"))
            self.assertNotIn("drop",data["choices"]["1"])
            self.assertEqual(meta["attempts"],1 if expected == fixed else 2)

    async def test_choices_cannot_be_reassigned_or_edited(self):
        draft = "任务允许失败重试。服务支持查看最新状态。"
        fact = "任务重试受执行期限限制。"
        for checks, edits, expected in [
            ({"1":"add:P1.1","2":"ok"}, {}, "任务允许失败重试。"+fact+"服务支持查看最新状态。"),
            ({"1":"ok","2":"add:P1.1"}, {}, draft),
            ({"1":"add:P1.1","2":"ok"}, {"1":"新增没有根据的说明"}, draft),
            ({"1":"drop","2":"ok"}, {}, draft)]:
            model = AsyncMock()
            model.ainvoke.return_value = response(checks=checks,edits=edits)
            with unittest.mock.patch("fact_check.review_references", return_value=["调度　"+fact]):
                result, _ = await _review_draft(model,"失败重试如何处理？",draft,None)
            self.assertEqual(result, expected)

    async def test_choices_do_not_copy_private_text(self):
        draft = "消息允许失败重试[1]。"
        model = AsyncMock()
        model.ainvoke.return_value = response("none")
        docs = SimpleNamespace(texts={"1":["消息重试包含私人信息"],"2":["未使用的资料"]})
        await _review_draft(model,"消息重试",draft,docs)
        data = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(data["choices"],{})
        self.assertNotIn("未使用的资料",str(data))

    def test_final_guard_keeps_unrelated_valid_changes(self):
        from fact_check import finalize
        parts = {"1":"查询结果一定会保留。", "2":"提交前必须校验账户状态并核对申请的用途。"}
        edits = {"1":("查询结果可能会保留。","scope"), "2":("签收时校验申请人。","fact")}
        unresolved = {}
        answer, action = finalize(parts,edits,unresolved)
        self.assertEqual(answer,"查询结果可能会保留。"+parts["2"])
        self.assertEqual((action, list(edits), list(unresolved)), ("scope", ["1"], ["2"]))

    def test_final_guard_rejects_addition_beside_absolute_claim(self):
        from fact_check import finalize
        before = "提交的文件只能下载一次。"
        edits = {"1":(before+"提交的文件允许重复下载。","fact")}
        unresolved = {}
        self.assertEqual(finalize({"1":before},edits,unresolved),(before,"fallback"))
        self.assertIn("1",unresolved)

    def test_final_guard_catches_orphaned_condition_and_punctuation(self):
        from fact_check import finalize
        parts = {"1":"操作需要相应的授权。","2":"另外，如果配置尚未生效，例如刚刚更新过。"}
        edits = {"2":("另外，如果配置尚未生效。","extra")}
        self.assertEqual(finalize(parts,edits,{}),("".join(parts.values()),"fallback"))
        parts["1"] = "操作需要相应的授权；"
        self.assertEqual(finalize(parts, {"2":("","extra")},{}), ("操作需要相应的授权。","extra"))


class EvidenceAudit(unittest.IsolatedAsyncioTestCase):
    async def test_mixed_claims_and_evidence_scope(self):
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.return_value = response("none", facts={"1":["+P1","?"]})
        text = "Redis 事务不支持回滚，客户端可自行记日志。"
        answer, report = await _review_draft(model,"Redis 事务会回滚吗？",text,None)
        self.assertEqual(answer, text)
        self.assertEqual(report["assessments"], {"supported":1, "unknown":1, "unchecked":0})
        self.assertNotIn("model",model.ainvoke.call_args.kwargs)
        self.assertEqual(report["reviewModel"], "deepseek-flash")
        self.assertNotIn("tools",model.ainvoke.call_args.kwargs)
        self.assertEqual(model.model_name, "deepseek-flash")
        self.assertEqual(report["usage"]["prompt_tokens"],40)

    async def test_missing_or_fictitious_evidence_is_not_support(self):
        for verdict in [[], ["+P9"], ["+N2"], ["ok"], ["+P1","?"]]:
            model = AsyncMock(model_name="deepseek-flash")
            model.ainvoke.return_value = response("none",facts={"1":verdict})
            text, report = await _review_draft(model,"有什么要求？",DRAFT,None)
            self.assertEqual(text,DRAFT)
            self.assertEqual((report["attempts"],report["unresolved"]),(1,1))
            self.assertEqual(report["assessments"],{"unchecked":1})

    def test_edit_must_be_tied_to_identified_problem(self):
        old = "允许保存结果。"
        evidence = {"P1":"存储　结果会保留。", "P2":"存储　结果不保留。"}
        for action, verdict in [("P2","-P1"), ("P1","?"), ("add:P1","-P1"), ("P1","+P1"), ("ok","-P1")]:
            with self.assertRaises(ValueError):
                decision(response(action,"结果会保留。",facts={"1":[verdict]}),old,evidence)

    def test_no_cross_clause_citation(self):
        text = "服务使用缓存[1]，写入队列[2]。"
        docs = {"N1":"服务使用缓存","N2":"写入队列"}
        self.assertEqual(decision(response("none",facts={"1":["+N1","+N2"]}),text,docs),(text,"keep"))
        with self.assertRaises(ValueError):
            decision(response("none",facts={"1":["+N2","+N1"]}),text,docs)

    def test_generation_shares_review_catalogue_without_draft(self):
        from authority import references, CHECK_ONLY
        self.assertTrue(all(url.startswith("https://") for *_,url in CHECK_ONLY))
        self.assertEqual(references("Redis 事务"), review_references("Redis 事务",""))
        self.assertTrue(review_references("Redis 事务",""))
        self.assertFalse(review_references("Redis 事务","InnoDB 当前读")[1:])

    async def test_isolated_repair_no_other_private_clauses(self):
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.side_effect = [
            response("none", checks={"1":"ok","2":"ok"},facts={"1":["+N1"],"2":["-N3"]}),
            response("none", checks={"2":"ok"},facts={"2":["+N2"]})]
        docs = SimpleNamespace(texts={"1":["第一项专属资料"],"2":["第二项专属资料"]})
        draft = "第一项专属资料[1]。第二项专属资料[2]。"
        text, meta = await _review_draft(model,"付款为何延迟？",draft,docs)
        self.assertEqual(text,draft)
        self.assertEqual(meta["assessments"],{"note":2,"unchecked":0})
        self.assertEqual(meta["usage"]["total_tokens"],104)
        self.assertNotIn("第一项",model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(meta["rechecked"],1)

    async def test_unknown_is_not_grounds_for_removing_an_explanation(self):
        draft = "任务完成需要核对状态。这里解释为什么要先查询结果。"
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.return_value = response(checks={"1":"ok","2":"drop"},edits={})
        answer, report = await _review_draft(model,"说明流程",draft,None)
        self.assertEqual(answer,draft)
        self.assertEqual(report["edits"],0)

    async def test_no_premium_when_there_is_no_material(self):
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.return_value = response("none")
        _, report = await _review_draft(model,"支付为什么延迟？","核对订单状态。",None)
        self.assertTrue(report["highRisk"])
        self.assertEqual(report["reviewModel"],"deepseek-flash")
        self.assertNotIn("model",model.ainvoke.call_args.kwargs)

    def test_allowlist_per_unit(self):
        from fact_check import audit_units
        units = audit_units("查询余额[1]，支付结果[2]。",{"P1":"支付失败","N1":"余额","N2":"支付","P2":"网络带宽"})
        self.assertEqual([u[1] for u in units],[["P1","N1"],["P1","N2"]])


class LocalCorrections(unittest.IsolatedAsyncioTestCase):
    def test_indexed_facts_are_not_positional(self):
        draft = "服务使用缓存[1]，写入队列[2]。"
        sources = {"N1":"服务使用缓存", "N2":"写入队列"}
        verdict = response("none", facts={"1.2":"+N2", "1.1":"+N1"})
        self.assertEqual(decision(verdict, draft, sources), (draft, "keep"))
        for facts in [{"1.2":"+N1", "1.1":"+N2"}, {"1.2":"?"}, {"1.1":"?", "1.3":"?"},
                      {"1.1":"?", "1":["?","?"]}, {"1.1":"?", "1.2":"+P9"}]:
            with self.assertRaises(ValueError):
                decision(response("none", facts=facts), draft, sources)

    def test_public_patch_preserves_context_and_citations(self):
        draft = "扣款请求携带幂等键[1]，重复请求都可直接返回原结果。"
        sources = {"P1":"幂等　重复请求遇到处理中状态不能当作已经完成。", "N1":"请求携带幂等键"}
        marks = {"1.1":"+N1", "1.2":"-P1"}
        patch = "重复请求若遇到处理中状态，不能当作已完成"
        answer = decision(response("P1", {"2": patch}, facts=marks), draft, sources)
        self.assertEqual(answer, ("扣款请求携带幂等键[1]，"+patch+"。", "fact"))
        for bad in [{"1":patch}, {"2":patch+"[1]"}, {"2":"重复请求已完成 999 次"},
                    {"2":"重复请求执行 discardPayment()"}, {"2":"重复请求若遇到处理中状态就退款"},
                    {"2":"重复请求已完成。再执行重试。"}, {"2":" "}, {"2":["错误格式"]}]:
            with self.assertRaises(ValueError):
                decision(response("P1", bad, facts=marks), draft, sources)

    def test_allow_public_connectives_but_not_new_facts(self):
        draft = "反射调用私有方法必须调用 setAccessible。"
        evidence = {"P1":"反射　调用者已有权限时不需要强制开放访问。"}
        fixed = "反射调用私有方法时，调用者已有权限则不需要强制开放访问。"
        self.assertEqual(decision(response("P1",fixed), draft, evidence), (fixed,"fact"))
        with self.assertRaises(ValueError):
            decision(response("P1", fixed+"另外可以绕过认证"), draft, evidence)

    def test_private_patch_cannot_use_neighbouring_note(self):
        draft = "甲系统缓存结果[1]，乙系统缓存消息[2]。"
        sources = {"N1":"甲系统缓存结果", "N2":"乙系统暂存消息"}
        marks = {"1.1":"+N1", "1.2":"-N2"}
        for kind, patch in [("N2",{"1":"甲系统暂存消息[1]"}), ("N1",{"2":"乙系统暂存结果[2]"}),
                            ("N2",{"2":"乙系统暂存消息[1]"})]:
            with self.assertRaises(ValueError):
                decision(response(kind, patch, facts=marks), draft, sources)

    def test_whole_replacement_must_not_remove_separate_step(self):
        draft = "先查询订单状态，重复请求都可直接返回原结果。"
        fact = "重复请求遇到处理中状态不能当作已经完成。"
        for status in ["?", "+P1"]:
            with self.assertRaisesRegex(ValueError, "preserve explanation"):
                decision(response("P1", fact, facts={"1.1":status,"1.2":"-P1"}), draft, {"P1":"幂等　"+fact})

    def test_do_not_drop_alternative_or_leave_an_orphan(self):
        for draft in ["可以采用互斥加载或逻辑过期。逻辑过期会返回旧值并异步重建缓存。",
                      "归档可用本地文件或远程服务。远程服务可以接收加密文件。",
                      "可以在提交之前预处理。预处理会压缩文件。这样可以节省空间。"]:
            sources = {"P1":"文件归档　逻辑过期、预处理和远程服务。"}
            facts = {k+".1":("-P1" if k=="2" else "?") for k in claims(draft,whole=True)}
            checks = {k:("drop" if k=="2" else "ok") for k in claims(draft,whole=True)}
            with self.assertRaises(ValueError):
                decision(response(checks=checks, edits={"2":""}, facts=facts), draft, sources)

    def test_trim_does_not_lose_supported_tail(self):
        core = "服务可以按顺序处理提交的文件"
        draft = core+"，此外也提供异步处理。"
        with self.assertRaises(ValueError):
            decision(response("trim",core,facts={"1.1":"?", "1.2":"+P1"}), draft,
                     {"P1":"说明　也提供异步处理。"})

    def test_unrelated_categorical_statement_does_not_block_condition(self):
        draft = "任务允许失败重试。读取外部文件必须有访问权限。"
        fact = "任务重试受执行期限限制。"
        reply = response("add:P1", fact, checks={"1":"add:P1","2":"ok"})
        self.assertEqual(decision(reply, draft, {"P1":"调度　"+fact})[0],
                         "任务允许失败重试。"+fact+"读取外部文件必须有访问权限。")

    async def test_retry_identifies_exact_problem_not_private_correct_parts(self):
        draft = "首条专属说明[1]。消息允许失败重试，任务重试永远成功。"
        source = "调度　任务重试受执行期限限制。"
        facts = {"1.1":"+N1", "2.1":"?", "2.2":"-P1"}
        model = AsyncMock()
        model.ainvoke.side_effect = [
            response(checks={"1":"ok","2":"P1"}, edits={"2":"任务重试受执行期限限制"}, facts=facts),
            response(checks={"2":"P1"}, edits={"2":{"2":"任务重试受执行期限限制"}},
                     facts={"2.1":"?", "2.2":"-P1"})]
        with unittest.mock.patch("fact_check.review_references", return_value=[source]):
            result, meta = await _review_draft(model,"任务失败怎么办？",draft,
                                        SimpleNamespace(texts={"1":["首条专属说明"]}))
        self.assertEqual(result,"首条专属说明[1]。消息允许失败重试，任务重试受执行期限限制。")
        retry = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(retry["recheck"], {"2.2":"-P1"})
        self.assertIn("2.2",retry["focus"])
        self.assertNotIn("首条专属",str(retry))
        self.assertEqual((meta["attempts"],meta["unresolved"]),(2,0))


class RiskCorrection(unittest.IsolatedAsyncioTestCase):
    async def test_low_risk_skips_without_a_call(self):
        for q, draft in [("怎么操作？", "介绍一个例子，另外再解释一次。" * 18),
                         ("队列定义？", "队列使用先进先出的方式处理元素。"),
                         ("如何使用？", "补充说明，还有个例。")]:
            model = AsyncMock(model_name="deepseek-v4-pro")
            self.assertEqual(await verify(model, q, draft, None), (draft, None))
            model.ainvoke.assert_not_called()

    async def test_flash_for_all_review_attempts_without_changing_main_model(self):
        for name in ("deepseek-flash", "deepseek-v4-pro"):
            model = AsyncMock(model_name=name)
            model.ainvoke.side_effect = [response("P1", "引入不在资料中的 badIdentifier。"),
                                         response("none")]
            _, meta = await verify(model, "支付请求可以重试吗？", DRAFT, None)
            self.assertEqual(meta["reviewModel"], "deepseek-flash")
            self.assertEqual(model.model_name, name)
            self.assertEqual(model.ainvoke.await_count, 2)
            for call in model.ainvoke.await_args_list:
                self.assertEqual(call.kwargs.get("model", name), "deepseek-flash")
                self.assertNotIn("tools", call.kwargs)

    def test_marking_conflict_then_only_editing_another_clause_fails(self):
        draft = "先核对订单状态，重复请求都直接返回首次结果。"
        evidence = {"P1": "幂等　先核对订单处理状态。重复请求遇到处理中状态不能当作已经完成。"}
        with self.assertRaisesRegex(ValueError, "retained claim"):
            decision(response("P1", {"1":"先核对订单处理状态"}, facts={"1":["~P1","-P1"]}),
                     draft, evidence)

    def test_addition_cannot_cover_an_absolute_or_restate_a_conflict(self):
        draft = "重复请求都直接返回首次结果。"
        condition = "重复请求遇到处理中状态不能当作已经完成。"
        evidence = {"P1":"幂等　"+condition}
        with self.assertRaises(ValueError):
            decision(response("add:P1",condition),draft,evidence)
        old = "先登记请求，重复请求都直接返回首次结果。"
        with self.assertRaisesRegex(ValueError, "retained claim"):
            decision(response("P1", {"2":condition[:-1]+"，重复请求都直接返回首次结果"},
                              facts={"1":["?","-P1"]}),old,evidence)

    async def test_conflict_can_be_replaced_on_retry_without_moving_neighbour(self):
        draft = "先登记请求[1]，重复请求都直接返回首次结果。"
        fact = "重复请求遇到处理中状态不能当作已经完成。"
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.side_effect = [
            response("add:P1",fact,facts={"1":["?","-P1"]}),
            response("none",checks={"1":"fix:2:P1.1"},facts={"1":["?","-P1"]})]
        with unittest.mock.patch("fact_check.review_references", return_value=["幂等　"+fact]):
            result, meta = await verify(model, "如何保证幂等？", draft, None)
        self.assertEqual(result, "先登记请求[1]，"+fact)
        self.assertEqual(meta["attempts"], 2)
        payload = json.loads(model.ainvoke.call_args.args[0][1][1])
        self.assertEqual(payload["recheck"], {"1.2":"-P1"})
        self.assertIn("fix:2:P1.1",payload["choices"]["1"])
        self.assertFalse(any(c.startswith("add:") for c in payload["choices"]["1"]))

    async def test_retry_cannot_hide_prior_conflict_by_marking_omission(self):
        draft = "重复请求允许返回首次结果。"
        fact = "重复请求遇到处理中状态不能当作已经完成。"
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.side_effect = [response("none",facts={"1":["-P1"]}),
                                     response("add:P1",fact,facts={"1":["~P1"]})]
        with unittest.mock.patch("fact_check.review_references", return_value=["幂等　"+fact]):
            result, meta = await verify(model, "幂等状态？", draft, None)
        self.assertEqual(result, draft)
        self.assertEqual(meta["unresolved"],1)

    async def test_no_condition_added_to_another_sentence_while_conclusion_is_wrong(self):
        draft = "任务支持失败重试。任务重试没有期限限制。"
        fact = "任务重试受执行期限限制。"
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.return_value = response(checks={"1":"add:P1","2":"ok"},
                                              facts={"1":["~P1"],"2":["-P1"]}, edits={"1":fact})
        with unittest.mock.patch("fact_check.review_references", return_value=["调度　"+fact]):
            result, meta = await verify(model, "任务重试有什么权限限制？",draft,None)
        self.assertEqual(result,draft)
        self.assertEqual(meta["edits"],0)

    async def test_fix_choice_cannot_target_a_different_source_or_clause(self):
        draft = "先登记请求[1]，重复请求都直接返回首次结果。"
        fact = "重复请求遇到处理中状态不能当作已经完成。"
        for marks in (["-P1","?"], ["?","-P2"], ["?","+P1"]):
            model = AsyncMock(model_name="deepseek-flash")
            model.ainvoke.return_value = response("none",checks={"1":"fix:2:P1.1"},facts={"1":marks})
            with unittest.mock.patch("fact_check.review_references",
                                     return_value=["幂等　"+fact, "请求　重复请求应检查登记状态。"]):
                answer, meta = await verify(model,"如何保证幂等？", draft, None)
            self.assertEqual(answer,draft)
            self.assertEqual(meta["edits"],0)

    async def test_replacing_an_analogy_cannot_leave_its_consequence_as_advice(self):
        draft = "跳过校验，相当于放弃验证用户身份。"
        model = AsyncMock(model_name="deepseek-flash")
        model.ainvoke.return_value = response("P1", {"1":"应当执行身份校验","2":"放弃验证用户身份"},
                                              facts={"1":["-P1","-P1"]})
        with unittest.mock.patch("fact_check.review_references", return_value=["身份　应当执行身份校验。"]):
            result, meta = await verify(model,"如何保证身份安全？",draft,None)
        self.assertEqual((result, meta["action"], meta["edits"]), (draft,"fallback",0))
        model.ainvoke.assert_awaited_once()

    async def test_reusing_one_line_cannot_erase_two_distinct_claims(self):
        draft = "授权依赖先验条件，用户登录后才授权。授权服务应当校验身份。"
        model = AsyncMock(model_name="deepseek-flash")
        fixed = "授权服务需要根据当前用户的身份校验授权范围"
        model.ainvoke.return_value = response(checks={"1":"P1","2":"P1"},
                                              edits={"1":{"2":fixed},"2":fixed},
                                              facts={"1":["?","-P1"],"2":["-P1"]})
        with unittest.mock.patch("fact_check.review_references", return_value=["授权　"+fixed+"。"]):
            result, meta = await verify(model,"授权条件是什么？",draft,None)
        self.assertEqual((result, meta["edits"]), (draft,0))
        model.ainvoke.assert_awaited_once()

    def test_output_guard_allows_existing_repetition_and_intact_explanation(self):
        old = "核实本次请求的所有授权范围。" * 2 + "记录日志，相当于保留记录。"
        self.assertIsNone(publication_issue(old, old.replace("记录日志", "保留操作日志")))
        self.assertIsNone(publication_issue(old, "核实本次请求的所有授权范围。保留操作日志。"))
        self.assertEqual(publication_issue("不加锁，这意味着请求可以并发执行。",
                                           "应当加锁，请求可以并发执行[2]。"), "detached explanation")
