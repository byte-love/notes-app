"""Offline regression checks, never imported in the answering path.

Each TSV row contains topic, scope and tests. A regex must match. ! forbids
a match. X=>Y means that a mention of X requires Y. Only numbers and closed
categories are returned. A pass is not proof that the whole answer is true.
"""
import json
import re
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = {"deepseek-flash": "Flash", "deepseek-v4-pro": "Pro"}
ACTIONS = ("skip", "keep", "fallback", "extra", "fact", "scope", "citation")
TYPES = ("supported", "note", "conflict", "incomplete", "unknown", "unchecked")


def rules():
    result = []
    for line in (HERE / "review-criteria.tsv").read_text(encoding="utf-8").splitlines():
        topic, label, *tests = line.split("\t")
        assert topic and label and tests
        for test in tests:
            for expression in test.lstrip("!").split("=>"):
                re.compile(expression)
        result.append(tests)
    assert len(result) == 70
    return result


def score(answer, tests):
    clean = unicodedata.normalize("NFKC", answer).casefold()
    clean = re.sub(r"\[\d+\]|\s+|[*]{2}", "", clean)
    missing = []
    for num, test in enumerate(tests, 1):
        if "=>" in test:
            guard, test = test.split("=>")
            if not re.search(guard, clean):
                continue
        if bool(re.search(test.removeprefix("!"), clean)) == test.startswith("!"):
            missing.append(num)
    return missing


def evaluate(index, test, pair, received):
    assert pair["id"] == f"b{index}" and received["ok"] and not received["drafts"]
    assert received["engine"] == "langgraph" and received["intent"] == "knowledge"
    assert pair["after"].strip() == received["reply"].strip()
    assert pair["initial"].strip() and pair["after"].strip()
    m = pair.get("review") or {}
    model = MODELS[m["reviewModel"]] if m else "跳过"
    act = m.get("action", "skip")
    assert act in ACTIONS
    assert model != "Pro" or m["highRisk"]
    usage = m.get("usage") or {}
    rin, rout = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
    assert received.get("proReview") == ({"prompt": rin, "completion": rout}
                                         if model == "Pro" and usage else None)
    calls = pair["models"]
    assert sum(int(t["input"]) for t in calls) == rin
    assert sum(int(t["output"]) for t in calls) == rout
    assert all(t["requested"] == m["reviewModel"] for t in calls)
    verified = sum(t["requested"] == t["received"] for t in calls)
    before = score(pair["initial"], test)
    after = score(pair["after"], test)
    return dict(n=index, a=int(not before), b=int(not after), missingA=before, missingB=after,
                changed=pair["initial"] != pair["after"], elapsed=float(received["elapsed"]),
                tm=int(m.get("elapsed_ms", 0))/1000, inp=int(received["billedPrompt"]),
                out=int(received["billedCompletion"]), rin=rin, rout=rout, model=model,
                attempts=int(m.get("attempts", 0)), returned=len(calls), verified=verified,
                unresolved=int(m.get("unresolved", 0)), action=act,
                material=bool(pair.get("public") or pair.get("excerpts")),
                labels={k: int(m.get("assessments", {}).get(k, 0)) for k in TYPES},
                retryIn=sum(int(t["input"]) for t in calls[1:]),
                retryOut=sum(int(t["output"]) for t in calls[1:]))


def summarize(root):
    output = []
    for index, test in enumerate(rules(), 1):
        name = f"b{index}.json"
        pair = json.loads((root / "out" / name).read_text(encoding="utf-8"))
        received = json.loads((root / name).read_text(encoding="utf-8"))
        output.append(evaluate(index, test, pair, received))
    return output


if __name__ == "__main__":
    print(json.dumps(summarize(Path.cwd())))
