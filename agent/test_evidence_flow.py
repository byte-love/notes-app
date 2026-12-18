"""Exercise the real graph with in-memory replies, no accounts, API clients or keys."""
import asyncio
import json
import os
import unittest
from unittest.mock import patch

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
