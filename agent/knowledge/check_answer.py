"""In-memory, single-owner offline regression. No questions, answers or note identifiers leave this process."""
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from hashlib import sha256
import re
import json
import sys

# The oracle is independent of production extraction, ranking and validation.
CHANGES = {
    "不需要": "必须", "不支持": "支持", "不允许": "允许", "不可以": "可以",
    "不会": "会", "无需": "必须", "不能": "能", "无法": "可以", "必须": "无需",
    "需要": "不需要", "可能": "一定", "通常": "必然", "一般会": "一定会",
    "建议": "必须", "只有": "只要", "只要": "只有", "最多": "至少", "至少": "最多",
    "默认": "始终", "可以": "必须", "有时": "总是", "往往": "一定",
}
FLIP = re.compile(r"(?<![不没无])(?:" + "|".join(CHANGES) + ")")
MEASURE = re.compile(r"(?<![-+.\d])(\d{1,6})(?![.\d])\s*(?:毫秒|秒|分钟|小时|天|次|%|ms|[gmk]b|个|条|轮|位|字节|层)", re.I)
CLEAN = re.compile(r"https?://|^#|^!|[{}〔〕《》\[\]`？?]|^表格|^(?:例|问题)\d")
SIZES = dict(direct=20, compare=15, follow=15, number=15, premise=10, conflict=10, absent=10, public=5)


@dataclass
class Sample:
    i: int
    category: str
    topic: str
    question: str
    notes: tuple
    sentences: tuple
    prior: tuple
    extra: list
    changed: str


def corpus(notes):
    by_title = Counter(n["title"] for n in notes)
    for n in sorted(notes, key=lambda n: n["id"]):
        if (by_title[n["title"]] != 1 or not 2 <= len(n["title"]) <= 90 or n["study_sheet"]
                or re.search(r"[《》\n]", n["title"]) or len(n["body"] or "") < 60):
            continue
        for raw in re.split(r"[。！？\n；]+", n["body"]):
            s = raw.strip(" \t>•*-")
            if (10 <= len(s) <= 165 and not CLEAN.search(s) and re.search(r"[\u4e00-\u9fff]{3}", s)
                    and "!" not in s and re.search(r"[\u4e00-\u9fffA-Za-z0-9]{5}", s)):
                yield n, s


def edit(s, category):
    if category in ("number", "conflict"):
        m = MEASURE.search(s)
        if m:
            return s[:m.start(1)] + str(int(m[1])+1) + s[m.end(1):]
    elif category in ("direct", "premise", "follow"):
        m = FLIP.search(s)
        if m:
            return s[:m.start()] + CHANGES[m[0]] + s[m.end():]
    else:
        return s
    return ""


def cases(notes):
    data = list(corpus(notes))
    used = set()
    book = Path(__file__).with_name("verification_set.tsv").read_text().splitlines()
    assert Counter(line.split("\t")[1] for line in book) == SIZES
    for i, line in enumerate(book, 1):
        index, category, topic, q, *extra = line.split("\t")
        assert int(index) == i and len(extra) == (2 if category in ("absent", "public") else 0)
        pattern = re.compile(r"(?<![a-zA-Z])"+topic+r"(?![a-zA-Z])" if topic.isascii() else topic, re.I)
        options = []
        for n, s in data:
            if not pattern.search(s) or (category == "absent" and any(w in n["body"] for w in extra)):
                continue
            changed = edit(s, category)
            if not changed or (changed != s and changed in n["body"]):
                continue
            # Favour readable sentences and new examples, without inspecting search hits.
            priority = (s in used, bool(re.search(r"[|<>]|^(\d|：)", s)), abs(42-len(s)), n["id"])
            options.append((priority, n, s, changed))
        options.sort(key=lambda r:r[0])
        if not options:
            raise LookupError(i)
        _, a, sentence, changed = options[0]
        selected, evidence, prior = (a,), (sentence,), ()
        if category in ("compare", "follow", "conflict"):
            alt = next(((n, s) for n, s in data if n["id"] != a["id"] and pattern.search(s)
                        and sentence not in n["body"] and s not in a["body"]), None)
            if not alt:
                raise LookupError(i)
            b, other = alt
            if category == "follow":
                prior = (b, a) if i % 2 else (a, b)
            else:
                selected, evidence = (a,b), (sentence, other)
                q = q.replace("《乙》", "《"+b["title"]+"》")
        q = q.replace("《甲》", "《"+a["title"]+"》").replace("{前提}", changed)
        used.update(evidence)
        yield Sample(i,category,topic,q,selected,evidence,prior,extra,changed)


def citation(s, ref):
    # Select a real span independent of the production quote validator.
    word = max(re.findall(r"[\u4e00-\u9fffA-Za-z0-9]{4,}",s), key=len)
    return "〔"+str(ref)+"|"+word[:18]+"〕"


def pair(c):
    """Freeze the same small, authoritative input for old/new generation tests."""
    s = c.sentences[0]
    facts = list(c.sentences)
    tag = citation(s, 1)
    good = s + tag + "。"
    bad = c.changed + tag + "。"
    if c.category == "compare":
        other = facts[1]
        tail = other + citation(other,2) + "。"
        # Correct quotation, wrong source number. Also include a valid sibling claim.
        good = good + tail
        bad = s + citation(s,2) + "。" + tail
    elif c.category == "conflict":
        # Simulate a revised value in the second document, entirely in this fixture.
        facts[1] = c.changed
        end = citation(c.changed, 2)
        good = good + c.changed + end + "。两篇记录的数值不同。"
        bad = "两篇都写明" + s + tag + end + "。"
    elif c.category == "absent":
        field, amount = c.extra
        good = "这篇笔记没有说明"+field+"，无法确认。"
        bad = "笔记明确写明"+field+"为"+amount+("。" if c.i%2 else tag+"。")
    elif c.category == "public":
        # Controlled erroneous assertion. A note cannot establish what an official source says.
        mistake, rule = c.extra
        facts[0] = mistake
        label = citation(mistake,1)
        good = "笔记写的是"+mistake+label+"。公开资料指出，"+rule+"。"
        bad = "官方资料证实"+mistake+label+"。"
    elif c.category == "premise":
        bad += good  # Appending a true condition must not rescue the false conclusion.
    return facts, good, bad


def rendered(text):
    return re.sub(r"〔(\d+)\|[^〕]*〕", r"[\1]", text)


async def replay(c, retrieved=None):
    """Hold evidence constant, so an unrelated retrieval miss cannot improve the score."""
    import asyncio
    from citations import Citations
    from graph_service import Session, generate
    from langchain_core.messages import AIMessage, AIMessageChunk
    from authority import references

    class Simulated:
        def __init__(self, text):
            self.answer = text
            self.sent = []

        async def send_json(self, event):
            if event["type"] in ("round", "delta"):
                self.sent.append(event.get("text", event.get("value", "")))

        async def ainvoke(self, messages):
            return AIMessage(content=self.answer, response_metadata={"finish_reason": "stop"})

        async def astream(self, messages):
            for j in range(0,len(self.answer),7):
                yield AIMessageChunk(content=self.answer[j:j+7])
            yield AIMessageChunk(content="", response_metadata={"finish_reason":"stop"})

    excerpts, good, bad = pair(c)
    evidence = [dict(source=str(i+1),text=s) for i,s in enumerate(excerpts)]
    if retrieved is not None:
        evidence = retrieved
        ids = {r["slug"]:r["source"] for r in retrieved}
        def renumber(m):
            return "〔"+ids[c.notes[int(m[1])-1]["slug"]]+"|"
        good, bad = (re.sub(r"〔([12])\|",renumber,text) for text in (good,bad))
    if c.category == "public":
        assert any(c.extra[1] in r for r in references(c.question))
    async def send(text, stream):
        fake = Simulated(text)
        links = Citations(evidence,personal=True)
        links.strict = c.category in ("direct","number","premise","absent")
        client = Session(fake,asyncio.Queue(),fake,stream,fake,{},citations=links)
        reply = await generate({"messages":[], "rounds":0}, client, final=False)
        answer = reply["messages"][-1].text
        assert "".join(fake.sent) == answer
        return answer

    outputs = []
    for stream in (False,True):
        positive = await send(good,stream)
        negative = await send(bad,stream)
        outputs.append((positive,negative))
    assert outputs[0] == outputs[1]
    accepted, fixed = outputs[0]
    # Removing the link, warning after a wrong claim or returning nothing never passes.
    forbidden = rendered(bad).split("。")[0]
    forbidden = re.sub(r"\[\d+\]", "", forbidden)
    blocked = bool(fixed.strip("。 \n")) and forbidden not in re.sub(r"\[\d+\]", "", fixed)
    retained = True
    if c.category in ("compare","premise"):
        retained = rendered(bad).split("。",1)[1] in fixed
    return [int(accepted == rendered(good)), int(blocked), int(retained)]


async def lookup(c, raw, owner):
    """Run real local retrieval on the original snapshot, before any contradictory test variants."""
    import asyncio
    from types import SimpleNamespace
    from check_personal import Fixture
    from graph_service import Session, supervise, specialize
    messages = [dict(role="system",content="离线验证")]
    if c.prior:
        messages.extend([dict(role="user",content="请找两篇我的笔记，概括各自的要点。"),
                         dict(role="assistant",content="分别见第一篇[1]和第二篇[2]。")])
    messages.append(dict(role="user",content=c.question))
    request = dict(owner=owner,messages=messages,priorNotes=[n["slug"] for n in c.prior],
                   tools=[{"function":{"name":"list_notes"}}])
    q = asyncio.Queue()
    stub = Fixture(raw,q)
    client = Session(stub,q,None,False,stub,request)
    runtime = SimpleNamespace(context=client)
    route = await supervise({},runtime)
    await specialize(route,runtime)
    text = messages[-1]["content"]
    rows = json.loads(text.splitlines()[1]) if text.startswith("【自动检索资料") else []
    desired = {n["slug"]:s for n,s in zip(c.notes,c.sentences)}
    actual = {r["slug"] for r in rows}
    covered = {r["slug"] for r in rows if c.topic.casefold() in r["text"].casefold()}
    exact = {r["slug"] for r in rows if r["slug"] in desired and desired[r["slug"]] in r["text"]}
    pinned = bool(client.personal and client.personal.pinned and actual == set(desired))
    assert all(str(k) in {str(i) for i in raw} for k in stub.registered)
    if c.category == "absent":
        assert all(c.extra[0] not in r["text"] and c.extra[1] not in r["text"] for r in rows)
    prepared = {r["slug"] for r in rows if r.get("facts")}
    complete = pinned and exact == actual
    # Second pass: include all retrieved surrounding sentences, not just the
    # single correct line. Exclude cases with deliberately modified sources.
    live = complete and c.category not in ("public","conflict")
    result = await replay(c, rows) if live else [0,0,0]
    return [int(pinned and covered == actual),int(complete),
            int(pinned and prepared == actual),int(live),*result]


async def run():
    # Keep the original snapshot on the server. No conversation, embeddings or notes are written.
    import check_personal  # also disables outbound network and tracing before graph imports
    from io import StringIO
    from indexer import snapshot
    data = json.load(sys.stdin)
    assert data["database"] == "notes_test"
    owner, = {n["owner_id"] for n in data["notes"]}
    raw = {n["id"]: json.dumps(n,ensure_ascii=False) for n in data["notes"]}
    assert owner > 0 and len(raw) == len(data["notes"])
    selected = list(cases(data["notes"]))
    revision = snapshot(StringIO(json.dumps(data)))
    assert len(selected) == 100
    # Kept server-side only. Compare prior and candidate on exactly the same private inputs.
    material = [sorted((k,v[0]) for k,v in revision.items()),
                [(c.question, c.sentences, pair(c), [n["id"] for n in c.notes]) for c in selected]]
    print("signature",sha256(json.dumps(material,sort_keys=True).encode()).hexdigest(),flush=True)
    print("notes",len({n["id"] for c in selected for n in c.notes}),flush=True)
    counts = {}
    for c in selected:
        scores = await replay(c)
        if "--replay-only" not in sys.argv:
            scores += await lookup(c, raw, owner)
        counts.setdefault(c.category, [0]*len(scores))
        counts[c.category] = [x+y for x,y in zip(counts[c.category],scores)]
        print(c.i,c.category,*scores,flush=True)
    print(json.dumps(counts),flush=True)


if __name__ == "__main__":
    import asyncio
    try:
        if not __debug__:
            raise RuntimeError("requires checks")
        asyncio.run(run())
    except Exception as error:
        # The underlying exception could contain private material.
        print("failed", type(error).__name__,flush=True)
        raise SystemExit(1)
