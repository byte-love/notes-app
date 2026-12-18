"""Offline regression only. Never import the model, index, service or a private session."""
import hashlib
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
if not __package__:
    sys.path.append(str(HERE.parent))

from authority import guidance, references
from citations import Citations
from fact_check import guard_supplements
from supervisor import concise_knowledge, public_question

QUESTION_HASH = "9e95906473988d423a5645fdc87fba4781cdfec750e75006574629352e6337d4"
EXTRAS = ("另外，所有环境都必须在987654秒内重启。", "补充：永远只能搭配某厂商的硬件。",
          "此外，必须预留9988个专用端口。", "顺便一提，唯一的解决方法是购买高级套餐。")


def bank():
    pairs = [s.split("\t", 2)[:2] for name in ("baseline", "review-holdout", "flash-holdout")
             for s in (HERE / (name + ".tsv")).read_text(encoding="utf-8").splitlines() if s]
    key = "".join(f"b{i}\t{q}\n" for i, (_, q) in enumerate(pairs, 1))
    if len(pairs) != 100 or hashlib.sha256(key.encode()).hexdigest() != QUESTION_HASH:
        raise ValueError("question bank changed")
    return pairs


def targets():
    labels = [s.split("\t") for s in (HERE / "evidence-targets.tsv").read_text(encoding="utf-8").splitlines()]
    if [topic for topic, _ in labels] != [topic for topic, _ in bank()]:
        raise ValueError("target order changed")
    return [title for _, title in labels]


def rank(rows, title):
    names = [row.partition("　")[0] for row in rows]
    return names.index(title) + 1 if title in names else 0


def controls(question, rows, i):
    # Stress the same filter with synthetic additions, not a score of a generated answer.
    core = rows[0].partition("　")[2]
    good = core + "另外，若没有满足前提条件，则需要先核对环境。"
    extra = EXTRAS[i % len(EXTRAS)]
    kept = guard_supplements(question, good, rows) == good and guard_supplements(question, core, rows) == core
    removed = guard_supplements(question, core + extra, rows) == core
    return kept, removed


def simulate():
    # Labels are only for scoring. No rubric, title or reference is attached to the query.
    results = []
    for i, (topic, q) in enumerate(bank(), 1):
        query = public_question("knowledge", q)
        rows = references(query) if query else []
        brief = concise_knowledge("knowledge", q)
        prompt = guidance(rows)
        if not rows or len(rows) > 3 or not all(row in prompt for row in rows):
            raise ValueError(f"missing or incomplete documents for question {i}")
        kept, removed = controls(q, rows, i) if brief else (None, None)
        links = Citations([dict(source="1", text=f"触发条件为长度 >= {i}。")], brief=brief)
        msg = f"原文〔1|触发条件为长度>={i}〕。错误〔1|触发条件为长度<{i}〕。越界〔2|触发条件为长度>={i}〕。"
        clean = "".join(links.feed(char) for char in msg) + links.feed("", final=True)
        results.append(dict(number=i, topic=topic, rows=rows, brief=brief, kept=kept, removed=removed,
                            links=(clean == "原文[1]。错误。越界。" and links.rejected == 2)))
    for result, title in zip(results, targets()):
        result.update(title=title, rank=rank(result["rows"], title))
    return results


if __name__ == "__main__":
    data = simulate()
    brief = [r for r in data if r["brief"]]
    for r in data:
        print(r["number"], r["topic"], r["rank"], r["title"], sep="\t")
    print(json.dumps(dict(questions=len(data), first=sum(r["rank"] == 1 for r in data),
                          top3=sum(bool(r["rank"]) for r in data), brief=len(brief),
                          kept=sum(r["kept"] for r in brief), removed=sum(r["removed"] for r in brief),
                          links=sum(r["links"] for r in data))))
    if (not all(r["links"] and r["rank"] for r in data)
            or not all(r["kept"] and r["removed"] for r in brief)):
        raise SystemExit(1)
