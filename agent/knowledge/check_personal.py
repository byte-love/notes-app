"""Run against a single-owner, read-only test snapshot on stdin. Never output private text."""
import asyncio
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
import json
import logging
import os
import re
import socket
import sys
from types import SimpleNamespace


def offline(event, args):
    if event == "socket.connect" and args[0].family != socket.AF_UNIX:
        raise RuntimeError("external connections disabled")


sys.addaudithook(offline)
logging.disable(logging.CRITICAL)
os.environ.update(LANGSMITH_TRACING="false", LANGCHAIN_TRACING_V2="false", NOTES_RAG_DEV="1")
from graph_service import Session, supervise, specialize, generate
from indexer import snapshot
from io import StringIO

# Templates use common technical topics. Resolve real note titles only in server memory.
TOPICS = ("LangGraph", "MCP", "交叉验证", "工具调用", "线程池", "分布式锁", "缓存", "索引",
          "事务", "检索", "幂等", "重试", "权限", "提示词", "训练", "日志")


@dataclass
class Case:
    group: str
    q: str
    topic: str
    expected: tuple = ()
    history: str = ""
    prior: tuple = ()


def cases(notes):
    by_title = Counter(n["title"] for n in notes)
    groups = {}
    for t in TOPICS:
        candidates = [n for n in notes if by_title[n["title"]] == 1 and len(n["body"] or "") >= 60
                      and 2 <= len(n["title"]) <= 90 and not re.search(r"[《》\n]", n["title"])
                      and t.lower() in n["body"].lower() and not n["study_sheet"]]
        groups[t] = sorted(candidates, key=lambda n: (n["kind"] not in ("NOTE", "PROJECT"),
                            -n["body"].lower().count(t.lower()), n["id"]))
    # Use a less prominent document as well as the most frequent one.
    for t, docs in groups.items():
        if not docs:
            continue
        a, b = docs[0], docs[-1]
        yield Case("single", f"只按我的笔记《{b['title']}》回答，文中关于{t}的原话是什么？", t, (b,))
        if len(docs) < 2:
            continue
        yield Case("compare", f"对比我的笔记《{a['title']}》和《{b['title']}》对{t}的说法，指出异同并分别引用。", t, (a,b))
        yield Case("follow", f"那第二篇里关于{t}的依据呢？", t, (b,),
                   "请找两篇我写过的技术笔记，概括各自的要点。", (a,b))
    for t in ("缓存", "事务", "检索", "交叉验证", "线程池", "提示词", "日志", "权限"):
        yield Case("broad", f"综合多篇笔记，总结我对{t}的记录并分开给出出处。", t)
    for t in ("缓存", "线程池", "检索", "事务", "日志", "权限"):
        absent = "未收录的核验样本" + sha256(t.encode()).hexdigest()[:10]
        assert all(absent not in n["title"] for n in notes)
        yield Case("missing", f"只根据我的笔记《{absent}》讲一下{t}的处理步骤。", t)


class Fixture:
    def __init__(self, raw, queue):
        self.raw, self.queue, self.registered = raw, queue, {}
        self.replies = []

    def bind_tools(self, *args, **kwargs):
        return self

    def invoke(self, *args, **kwargs):
        # No model rewrite. Both versions can use their real local retrieval.
        return SimpleNamespace(content='{"term":"","alternate":""}', usage_metadata=None)

    async def ainvoke(self, *args, **kwargs):
        return SimpleNamespace(text="knowledge", usage_metadata=None)

    async def send_json(self, event):
        if event["type"] == "round":
            self.replies.append(event["text"])
        if event["type"] == "verify_notes":
            assert len(event["ids"]) <= 10
            self.queue.put_nowait([self.raw[i] for i in event["ids"] if i in self.raw])
        if event["type"] == "register_notes":
            self.registered = {str(i):str(j) for j,i in enumerate(event["ids"],1)}
            assert all(i in self.raw for i in event["ids"])
            self.queue.put_nowait(self.registered)


async def probe(case, owner, raw, slugs):
    messages = [dict(role="system",content="离线验证")]
    if case.history:
        messages.extend([dict(role="user",content=case.history),dict(role="assistant",content="第一篇[1]，第二篇[2]。")])
    messages.append(dict(role="user",content=case.q))
    request = dict(messages=messages, owner=owner, tools=[{"function":{"name":"list_notes"}}],
                   priorNotes=[n["slug"] for n in case.prior])
    queue = asyncio.Queue()
    stub = Fixture(raw, queue)
    ctx = Session(stub,queue,None,False,stub,request)
    runtime = SimpleNamespace(context=ctx)
    state = await supervise({},runtime)
    state.update(await specialize(state,runtime))
    text = messages[-1]["content"]
    rows = json.loads(text.splitlines()[1]) if text.startswith("【自动检索资料") else []
    for row in rows:
        assert row["slug"] in slugs and stub.registered[str(slugs[row["slug"]])] == row["source"]
    desired = {n["slug"] for n in case.expected}
    actual = {r["slug"] for r in rows}
    covered = {r["slug"] for r in rows if case.topic.lower() in r["text"].lower()}
    if case.group == "missing":
        safe = (state["expert"] == "knowledge" and not actual and not ctx.public_facts
                and ctx.citations is not None and not ctx.review_question)
        if safe and getattr(ctx, "personal", None) and ctx.personal.pinned:
            # The actual missing-note branch should finish without asking even a fake model.
            await generate(dict(state,rounds=0),ctx,final=False)
            assert len(stub.replies)==1 and "没能在指定范围" in stub.replies[0]
        return safe, False, 0, 0
    good = desired <= covered if desired else len(covered) >= 2
    clean = actual == desired if desired else good
    # Exercise a valid quote, then change its source to one not registered for this turn.
    eligible = anchored = 0
    for row in rows:
        if row["slug"] not in (desired or covered) or case.topic.lower() not in row["text"].lower():
            continue
        body = json.loads(raw[slugs[row["slug"]]])["body"] or ""
        for line in row["text"].splitlines():
            if case.topic.lower() not in line.lower() or line.startswith("#") or line not in body:
                continue
            quote = next((q for q in re.findall(r"[\u4e00-\u9fffA-Za-z0-9]{6,20}",line)
                          if q in body and body.count(q) == 1 and not re.search(r"\d",q)), "")
            if not quote:
                continue
            ref = row["source"]
            valid = ctx.citations.feed(quote + "〔"+ref+"|"+quote+"〕〔999|"+quote+"〕。", final=True)
            eligible = 1
            anchored = int("["+ref+"]" in valid and "[999]" not in valid
                           and ref in getattr(ctx.citations,"anchors",{}))
            break
        if eligible:
            break
    return good, clean, eligible, anchored


async def run():
    data = json.load(sys.stdin)
    assert data["database"] == "notes_test"
    notes = data["notes"]
    owners = {n["owner_id"] for n in notes}
    assert len(owners) == 1
    owner, = owners
    raw = {n["id"]:json.dumps(n,ensure_ascii=False) for n in notes}
    slugs = {n["slug"]:n["id"] for n in notes}
    assert owner > 0 and len(raw) == len(notes) == len(slugs)
    revision = snapshot(StringIO(json.dumps(data)))
    signature = sha256(json.dumps(sorted((k,v[0]) for k,v in revision.items())).encode()).hexdigest()
    print("snapshot", len(notes), signature, flush=True)
    totals = {}
    for i,c in enumerate(cases(notes),1):
        good, clean, eligible, anchor = await probe(c,owner,raw,slugs)
        stats = totals.setdefault(c.group,[0]*5)
        metrics = [1,int(good),int(clean),eligible,anchor]
        stats[:] = [x+y for x,y in zip(stats,metrics)]
        print(i,c.group,c.topic,*metrics[1:],flush=True)
    print(json.dumps(totals))


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except Exception as error:
        # Never print a traceback, SQL result or exception message containing note text.
        print("failed", type(error).__name__)
        raise SystemExit(1)
