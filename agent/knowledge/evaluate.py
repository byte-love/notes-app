"""Offline test-site baseline. No user text, identifiers or vectors in the report."""
from collections import Counter
from math import ceil
from pathlib import Path
from statistics import median
from time import monotonic
import json
import sys

from indexer import Encoder, connect, search, snapshot


def evaluate(db, notes, owner, topics_only=False):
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
    enc = Encoder()
    enc.query("预热")
    times, ranks = [], []
    cases = Path(__file__).with_name("baseline.tsv").read_text().strip().splitlines()
    for line in cases:
        topic, question = line.split("\t")
        start = monotonic()
        hits = search(db, owner, notes, enc.query(topic if topics_only else question), limit=10)
        times.append(1000 * (monotonic() - start))
        rank = next((i for i, (_, _, meta, excerpt, _, _) in enumerate(hits, 1)
                     if topic.lower() in (meta["title"] + "\n" + meta["heading"] +
                                          "\n" + excerpt).lower()), None)
        ranks.append(rank)
        print(topic, rank or "-")
    print(json.dumps(dict(mode="topic" if topics_only else "question",
                          questions=len(cases), hit5=sum(1 for r in ranks if r and r <= 5),
                          hit10=sum(1 for r in ranks if r), mrr10=round(sum(1/r for r in ranks if r)/len(ranks), 3),
                          median_ms=round(median(times)), p95_ms=round(sorted(times)[ceil(.95*len(times))-1]))))


if __name__ == "__main__":
    with connect() as db:
        evaluate(db, snapshot(sys.stdin), int(sys.argv[1]), sys.argv[2:] == ["--topics"])
