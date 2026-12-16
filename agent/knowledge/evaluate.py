"""Offline test-site baseline. No user text, identifiers or vectors in the report."""
import argparse
from collections import Counter
from math import ceil
from pathlib import Path
from statistics import median
from time import monotonic
import json
import sys

from indexer import Encoder, connect, search, snapshot


def rank_of(topic, hits):
    return next((i for i, (_, _, meta, excerpt, _, _) in enumerate(hits, 1)
                 if topic.lower() in (meta["title"] + "\n" + meta["heading"] +
                                      "\n" + excerpt).lower()), None)


def verify_snapshot(db, notes, owner):
    ready = {(uid, nid): r for uid, nid, r in db.execute(
        "select owner_id,note_id,revision from job where ready")}
    expected = {k: v[0] for k, v in notes.items()}
    if ready != expected or not any(k[0] == owner for k in ready):
        raise RuntimeError("full and current owner index required")
    counts = Counter()
    for uid, nid, kind, count in db.execute("""select owner_id,note_id,metadata->>'source',count(*)
            from active_passage where vector_dims(embedding)=512
            group by 1,2,3"""):
        counts[kind] += count
        ready.pop((uid, nid), None)
    if ready:
        raise RuntimeError("incomplete passages")
    print(json.dumps(dict(users=len({k[0] for k in notes}), notes=len(notes), sources=counts)))


def evaluate(db, notes, owner, topics_only=False, compare=False):
    verify_snapshot(db, notes, owner)
    enc = Encoder()
    enc.query("预热")
    methods = {"vector": lambda q: search(db, owner, notes, enc.query(q), limit=10)}
    if compare:
        from hybrid import HybridRetriever
        retriever = HybridRetriever(enc)
        methods["hybrid"] = lambda q: retriever.search(db, owner, notes, q, limit=10)
        start = monotonic()
        methods["hybrid"]("预热")
        print(json.dumps({"first_hybrid_ms": round(1000 * (monotonic() - start))}))
    times = {name: [] for name in methods}
    ranks = {name: [] for name in methods}
    cases = Path(__file__).with_name("baseline.tsv").read_text().strip().splitlines()
    for i, line in enumerate(cases):
        topic, question = line.split("\t")
        for name in (reversed(methods) if i % 2 else methods):
            start = monotonic()
            hits = methods[name](topic if topics_only else question)
            times[name].append(1000 * (monotonic() - start))
            ranks[name].append(rank_of(topic, hits))
        print(topic, *(ranks[name][-1] or "-" for name in methods))
    for name, results in ranks.items():
        ms = times[name]
        print(json.dumps(dict(method=name, mode="topic" if topics_only else "question",
                              questions=len(cases), hit5=sum(1 for r in results if r and r <= 5),
                              hit10=sum(1 for r in results if r),
                              mrr10=round(sum(1/r for r in results if r)/len(results), 3),
                              median_ms=round(median(ms)), p95_ms=round(sorted(ms)[ceil(.95*len(ms))-1]))))
    if compare:
        changes = Counter(((a or 11) <= 5, (b or 11) <= 5)
                          for a, b in zip(ranks["vector"], ranks["hybrid"], strict=True))
        print(json.dumps(dict(gained=changes[False, True], lost=changes[True, False])))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("owner", type=int)
    parser.add_argument("--topics", action="store_true")
    parser.add_argument("--compare", action="store_true")
    args = parser.parse_args()
    with connect() as db:
        evaluate(db, snapshot(sys.stdin), args.owner, args.topics, args.compare)
