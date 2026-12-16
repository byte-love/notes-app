"""Paired 2.2/2.3 evaluation on exactly the same retrieved rows per question."""
import argparse
import json
from math import ceil
from pathlib import Path
from statistics import median
import sys
from time import monotonic

from evaluate import rank_of, verify_snapshot
from hybrid import HybridRetriever
from indexer import Encoder, connect, snapshot
from rerank import rerank


def summary(ranks, times):
    return dict(hit1=ranks.count(1), hit5=sum(r <= 5 for r in ranks),
                hit10=sum(r <= 10 for r in ranks), hit15=sum(r <= 15 for r in ranks),
                mrr10=round(sum(1/r for r in ranks if r <= 10)/len(ranks), 3),
                median_ms=round(median(times), 2),
                p95_ms=round(sorted(times)[ceil(.95*len(times))-1], 2))


def compare(retriever, db, owner, notes, cases, topics_only):
    old, new, elapsed, extra = [], [], [], []
    for topic, question in cases:
        query = topic if topics_only else question
        start = monotonic()
        candidates = retriever.candidates(db, owner, notes, query)
        middle = monotonic()
        ranked = rerank(query, candidates, limit=15)
        end = monotonic()
        before = [row[:6] for row in candidates]
        if (len(before) != len(ranked) or
                sorted(r[:5] for r in before) != sorted(r[:5] for r in ranked)):
            raise RuntimeError("candidate set or evidence changed")
        old.append(rank_of(topic, before) or 16)
        new.append(rank_of(topic, ranked) or 16)
        elapsed.append(1000 * (middle - start))
        extra.append(1000 * (end - middle))
        print(topic, old[-1] if old[-1] <= 15 else "-", new[-1] if new[-1] <= 15 else "-")
    print(json.dumps(dict(mode="topic" if topics_only else "question", cases=len(cases),
                          hybrid=summary(old, elapsed),
                          rerank=summary(new, [a+b for a, b in zip(elapsed, extra)]),
                          gained=sum(a > 5 >= b for a, b in zip(old, new)),
                          lost=sum(a <= 5 < b for a, b in zip(old, new)),
                          extra_median_ms=round(median(extra), 2))))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("owner", type=int)
    args = parser.parse_args()
    with connect() as conn, conn.transaction():
        conn.execute("set transaction isolation level repeatable read, read only")
        notes = snapshot(sys.stdin)
        verify_snapshot(conn, notes, args.owner)
        retriever = HybridRetriever(Encoder())
        retriever.candidates(conn, args.owner, notes, "预热")
        cases = [line.split("\t") for line in Path(__file__).with_name("baseline.tsv")
                 .read_text().strip().splitlines()]
        for topics_only in (False, True):
            compare(retriever, conn, args.owner, notes, cases, topics_only)
