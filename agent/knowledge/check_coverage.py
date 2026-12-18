"""Offline content checks on the public excerpts actually selected before generation."""
import json
from pathlib import Path

from check_evidence import bank, simulate
from score_review import score

HERE = Path(__file__).resolve().parent


def criteria():
    specs = []
    for name, count in (("review-criteria.tsv", 70), ("flash-criteria.tsv", 30)):
        lines = (HERE / name).read_text(encoding="utf-8").splitlines()
        if len(lines) != count:
            raise ValueError(f"unexpected number of rules in {name}")
        for line in lines:
            topic, label, *tests = line.split("\t")
            if not topic or not label or not tests or not all(tests):
                raise ValueError(f"missing rule in {name}")
            specs.append((topic, label, tests))
    if [key for key, _, _ in specs] != [key for key, _ in bank()]:
        raise ValueError("rule order does not match the question bank")
    return specs


def evaluate():
    # Matching is complete before any grading text is loaded. The titles and
    # punctuation are included exactly as in the previous 70-question report.
    excerpts = simulate()
    specs = criteria()
    rows = []
    for item, (_, label, tests) in zip(excerpts, specs):
        evidence = "。".join(item["rows"])
        bodies = "。".join(row.partition("　")[2] for row in item["rows"])
        rows.append(dict(number=item["number"], topic=item["topic"], label=label, rank=item["rank"],
                         missing=score(evidence, tests), body_missing=score(bodies, tests), chars=len(evidence)))
    return rows


if __name__ == "__main__":
    results = evaluate()
    for r in results:
        missing = ",".join(map(str, r["missing"])) or "-"
        body_missing = ",".join(map(str, r["body_missing"])) or "-"
        print(r["number"], r["topic"], r["rank"], missing, body_missing, r["chars"], sep="\t")
    totals = {name: sum(not row["missing"] for row in group)
              for name, group in (("prior70", results[:70]), ("last30", results[70:]), ("full100", results))}
    totals["body_only"] = sum(not row["body_missing"] for row in results)
    print(json.dumps(totals))
