"""Exercise the real graph with in-memory replies, no accounts, API clients or keys."""
import asyncio
import json
import os
import unittest
from unittest.mock import AsyncMock, patch

from langchain_core.messages import AIMessage, AIMessageChunk

from authority import references
from check_evidence import bank, targets, EXTRAS, rank
from fact_check import SYSTEM, needs_review
from graph_service import Session, graph
from supervisor import concise_knowledge
from test_index import note, source


class Fixture:
    model_name = "deepseek-flash"

    def __init__(self, answer):
        self.answer = answer
        self.generations = []
        self.reviews = []
        self.labels = []
        self.events = []

    async def send_json(self, event):
        self.events.append(event)

    async def ainvoke(self, messages, **options):
        if isinstance(messages[0], tuple):
            if messages[0][1] == SYSTEM:
                payload = json.loads(messages[1][1])
                self.reviews.append((options.get("model", self.model_name), payload))
                # Deliberately decline all corrections to exercise the local guard.
                text = json.dumps(dict(facts={k: "?" for k in payload["units"]},
                                       checks={k: "ok" for k in payload["draft"]}, edits={}))
            else:
                self.labels.append(messages)
                text = "knowledge"
        else:
            self.generations.append(messages)
            text = self.answer
        return AIMessage(content=text, response_metadata={"finish_reason": "stop"})

    async def astream(self, messages):
        self.generations.append(messages)
        for start in range(0, len(self.answer), 7):
            yield AIMessageChunk(content=self.answer[start:start+7])
        yield AIMessageChunk(content="", response_metadata={"finish_reason":"stop"})


MARK = {1:"松柏模拟片段", 2:"海棠模拟片段"}


def sample(owner, question):
    return note(owner, 7, question + " " + MARK[owner])


def retrieve(owner, question, rewrite):
    def row(nid, text):
        return (nid, 0, dict(title="同名文档", slug="same", heading="示例"), text, text, 1)
    fresh = sample(owner, question)
    old = note(owner, 8, question + " 过期片段")
    foreign = note(3 - owner, 9, question + " 其他账号片段")
    return [row(n["id"], n["body"]) for n in (foreign, old, fresh)], source(foreign, old, fresh), 3


class EvidenceFlow(unittest.IsolatedAsyncioTestCase):
    async def test_routing_description_only_on_successful_site_tool(self):
        from types import SimpleNamespace
        from graph_service import tools
        for name, info, expected in (
                ("get_project_info", {"architecture":["本站"]}, True),
                ("get_project_info", {"error":"denied"}, False),
                ("read_note", {"architecture":["其他项目"]}, False)):
            fixture = Fixture("")
            incoming = asyncio.Queue()
            incoming.put_nowait([dict(content=json.dumps(info),tool_call_id="a")])
            ctx = Session(fixture,incoming,None,False,fixture,{},allowed=frozenset({name}))
            call = AIMessage(content="",tool_calls=[dict(name=name,args={},id="a")])
            result = await tools({"expert":"knowledge","messages":[call]},SimpleNamespace(context=ctx))
            data = json.loads(result["messages"][-1].content)
            self.assertEqual("routing" in data,expected)
            if expected:
                for term in ("意图","角色","提示词","权限"):
                    self.assertIn(term,data["routing"])

    async def test_open_spec_definition_does_not_read_personal_examples(self):
        for q in ("什么是 Agent Skills？", "那平常我们说的大模型的 skill 是指什么？"):
            fixture = Fixture("可复用的指令和可选资源。")
            request = dict(owner=1,tools=[],priorNotes=["old"],messages=[
                dict(role="system",content="系统"),dict(role="user",content="介绍技能"),
                dict(role="assistant",content="旧说法[1]"),dict(role="user",content=q)])
            ctx = Session(fixture,asyncio.Queue(),None,False,fixture,request)
            with patch.dict(os.environ, {"NOTES_RAG_DEV":"1"}), patch("grounding.ground",new_callable=AsyncMock,return_value=None) as lookup:
                await graph.ainvoke({"messages":[], "rounds":0, "limit":6},context=ctx)
                lookup.assert_not_awaited()
            self.assertTrue(any("Agent Skills" in row for row in ctx.public_facts))
            self.assertFalse(ctx.allowed)

    async def test_personal_page_facts_isolated_in_user_message(self):
        async def turn(uid):
            delay = 20 * uid
            original = MARK[uid]+f"压测环境的等待时间为{delay}秒。"
            content = "【当前页资料】\n" + json.dumps(dict(body=original,
                source={"path":"/notes/shared","id":"1"}),ensure_ascii=False)
            question = "仅根据这篇笔记，生产环境的等待时间是多少？"
            fixture = Fixture(f"生产环境的等待时间为{delay}秒〔1|等待时间〕。")
            request = dict(owner=0,tools=[],messages=[dict(role="system",content="系统"),
                dict(role="user",content=content+"\n\n【本轮问题】\n"+question)])
            ctx = Session(fixture,asyncio.Queue(),None,uid==1,fixture,request)
            result = await graph.ainvoke({"messages":[], "rounds":0, "limit":6},context=ctx)
            self.assertIn("无法确认", result["messages"][-1].text)
            self.assertFalse(ctx.citations.anchors)
            self.assertTrue(ctx.citations.strict)
            sent = fixture.generations[0]
            self.assertTrue(sent[-1].text.endswith(question))
            self.assertNotIn(MARK[uid],sent[0].text)
            self.assertNotIn(MARK[3-uid],str(sent))
            body, _ = json.JSONDecoder().raw_decode(sent[-1].text.split("】",1)[1].lstrip())
            self.assertIn(MARK[uid],body["facts"][0]["原句"])
        await asyncio.gather(turn(1),turn(2))

    async def test_same_title_personal_followup_cannot_reuse_other_turn(self):
        def docs(uid):
            return [note(uid, 7, MARK[uid]+"缓存时间为30分钟",slug="cache",title="项目"),
                    note(uid, 8, "新版本",slug="old"),note(3-uid, 9,"其他账号片段",slug="wrong")]

        def lookup(owner, query, rewrite, *, plan):
            self.assertIsNone(rewrite)
            self.assertEqual(plan.slugs, ("cache",))
            self.assertTrue(plan.strict and plan.follow)
            fresh, old, foreign = docs(owner)
            old["body"] = "过期片段"
            entries = [foreign, old, fresh]
            return [(n["id"],0,dict(slug="cache",title="项目",heading="记录"),
                     n["body"],n["body"],1) for n in entries],source(*entries),1

        async def follow(uid, stream, stale):
            current = docs(uid)
            if stale:
                current[0]["body"] = "已修改"
            incoming = asyncio.Queue()
            incoming.put_nowait(list(map(json.dumps,current)))
            incoming.put_nowait({"7":"1","8":"2","9":"3"})
            fixture = Fixture("设置为90分钟〔1|缓存时间为30分钟〕。"+MARK[uid]+"〔1|"+MARK[uid]+"〕。")
            request = dict(owner=uid,tools=[],priorNotes=["intro","cache"],messages=[
                dict(role="system",content="系统"),dict(role="user",content="只按我的笔记对比两篇记录"),
                dict(role="assistant",content="分别是[1]和[2]。"),dict(role="user",content="那第二篇的缓存呢？")])
            ctx = Session(fixture,incoming,None,stream,fixture,request)
            result = await graph.ainvoke({"messages":[], "rounds":0, "limit":6},context=ctx)
            text = result["messages"][-1].text
            delivered = "".join(e["value"] if e["type"] == "delta" else e["text"]
                                for e in fixture.events if e["type"] in ("delta","round"))
            self.assertEqual(text,delivered)
            self.assertFalse(ctx.public_facts or fixture.reviews or fixture.labels)
            if stale:
                self.assertFalse(fixture.generations or ctx.citations.anchors)
                self.assertIn("没能在指定范围",text)
            else:
                self.assertIn(MARK[uid]+"[1]",text)
                self.assertNotIn("90分钟",text)
                self.assertNotIn(MARK[3-uid],str(fixture.generations))
                self.assertNotIn("其他账号片段",str(fixture.generations))
                self.assertNotIn("过期片段",str(fixture.generations))
                self.assertEqual(set(ctx.citations.anchors),{"1"})
            self.assertEqual([e["ids"] for e in fixture.events if e["type"]=="register_notes"],
                             [[] if stale else [7]])

        with patch.dict(os.environ, {"NOTES_RAG_DEV":"1"}), patch("indexer.load",return_value={}), \
                patch("grounding.retrieve",side_effect=lookup):
            for stale in (False,True):
                await asyncio.gather(follow(1,True,stale),follow(2,False,stale))

    async def turn(self, index, question, owner):
        brief = concise_knowledge("knowledge", question)
        expected = references(question)
        core = expected[0].partition("　")[2] if brief else "按要求展开。"
        clean = core[:-1] + "[1]。"
        answer = core[:-1] + "〔1|" + MARK[owner] + "〕〔2|其他账号片段〕。"
        extra = EXTRAS[index % len(EXTRAS)] if brief else ""
        fixture = Fixture(answer + extra)
        incoming = asyncio.Queue()
        incoming.put_nowait(list(map(json.dumps, (sample(owner, question), note(owner, 8, "新版"),
                                                   note(3-owner, 9, question + " 其他账号片段")))))
        incoming.put_nowait({"7":"1", "8":"3", "9":"2"})
        request = dict(owner=owner, tools=[], messages=[
            dict(role="system",content="测试"), dict(role="user",content=question)])
        ctx = Session(fixture, incoming, None, owner == 1, fixture, request)
        out = await graph.ainvoke({"messages":[], "rounds":0, "limit":6}, context=ctx)
        self.assertEqual(out["expert"], "knowledge")
        self.assertEqual(len(fixture.generations), 1)
        messages = fixture.generations[0]
        self.assertEqual(list(ctx.public_facts), expected)
        for fact in expected:
            self.assertIn(fact, messages[0].text)
        self.assertNotIn(MARK[owner], messages[0].text + str(fixture.labels))
        self.assertIn(MARK[owner], messages[-1].text)
        self.assertTrue(messages[-1].text.endswith(question))
        self.assertEqual(ctx.review_question, question if brief else "")
        self.assertEqual([e["ids"] for e in fixture.events if e["type"] == "register_notes"], [[7]])
        self.assertEqual(list(ctx.citations.matched), ["1"])
        self.assertEqual(ctx.citations.rejected, 1)
        self.assertEqual(bool(fixture.reviews), brief and needs_review(question, clean + extra, ctx.citations))
        for model, payload in fixture.reviews:
            self.assertEqual(model, "deepseek-flash")
            self.assertIn(MARK[owner], payload["evidence"]["N1"])
        for marker in (MARK[3-owner], "过期片段", "其他账号片段"):
            self.assertNotIn(marker, str(messages) + str(fixture.reviews) + str(ctx.citations.matched))
        delivered = "".join(e["value"] if e["type"] == "delta" else e["text"]
                            for e in fixture.events if e["type"] in ("delta", "round"))
        self.assertEqual(delivered, clean)
        self.assertEqual(out["messages"][-1].text, clean)
        return ctx.public_facts

    async def test_concurrent_accounts_on_same_100_questions(self):
        labels = targets()
        with patch.dict(os.environ, {"NOTES_RAG_DEV":"1"}), patch("indexer.load", return_value={}), \
                patch("grounding.retrieve", side_effect=retrieve):
            for i, (_, question) in enumerate(bank(), 1):
                with self.subTest(question=i):
                    a, b = await asyncio.gather(self.turn(i, question, 1), self.turn(i, question, 2))
                    self.assertEqual(a, b)
                    self.assertTrue(rank(a, labels[i-1]))
