"""Paired evaluation using the unmodified questions and external Flash rewrite responses."""
import argparse
import json
from pathlib import Path
import sys
from time import monotonic

from langchain_core.messages import AIMessage

from compare_rerank import summary
from evaluate import rank_of, verify_snapshot
from indexer import Encoder, connect, snapshot
from multi_query import MultiQueryRetriever, parse_rewrites, rewrite_prompt
from rerank import RerankingRetriever


class Replay:
    """One model response per question. Never used by the deployed retriever."""
    def __init__(self, query, variants):
        self.prompt = rewrite_prompt([query])
        self.content = json.dumps([[1, *variants]], ensure_ascii=False)
        self.calls = 0

    def invoke(self, prompt):
        if prompt != self.prompt or self.calls:
            raise ValueError("unexpected model input")
        self.calls += 1
        return AIMessage(content=self.content)


def compare(db, owner, notes, cases, rewrites, topics_only):
    enc = Encoder()
    base, expanded = RerankingRetriever(enc), MultiQueryRetriever(enc)
    for engine in (base, expanded):
        engine.search(db, owner, notes, "预热")
    old, new, ms_old, ms_new = [], [], [], []
    calls = 0
    for i, ((topic, question), variants) in enumerate(zip(cases, rewrites, strict=True)):
        query = topic if topics_only else question
        model = Replay(query, variants)
        # Alternate which retriever goes first. Never hand expected labels to the question route.
        methods = [(base, {}, old, ms_old), (expanded, {"model": model}, new, ms_new)]
        for engine, kwargs, ranks, times in (reversed(methods) if i % 2 else methods):
            start = monotonic()
            hits = engine.search(db, owner, notes, query, limit=15, **kwargs)
            times.append(1000 * (monotonic() - start))
            if len(set(row[:2] for row in hits)) != len(hits) or len(hits) > 15:
                raise RuntimeError("invalid evidence set")
            ranks.append(rank_of(topic, hits) or 16)
        if model.calls != int(not topics_only):
            raise RuntimeError("unexpected rewrite routing")
        calls += model.calls
        print(topic, old[-1] if old[-1] <= 15 else "-", new[-1] if new[-1] <= 15 else "-")
    print(json.dumps(dict(mode="topic" if topics_only else "question", cases=len(cases),
                          replayed=calls, baseline=summary(old, ms_old), expanded=summary(new, ms_new),
                          gained=sum(a > 5 >= b for a, b in zip(old, new)),
                          lost=sum(a <= 5 < b for a, b in zip(old, new)))))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("owner", type=int)
    parser.add_argument("--replay", type=Path, required=True)
    args = parser.parse_args()
    cases = [line.split("\t") for line in Path(__file__).with_name("baseline.tsv")
             .read_text().strip().splitlines()]
    rewrites = parse_rewrites(args.replay.read_text(), len(cases))
    with connect() as conn, conn.transaction():
        conn.execute("set transaction isolation level repeatable read, read only")
        notes = snapshot(sys.stdin)
        verify_snapshot(conn, notes, args.owner)
        for topics_only in (False, True):
            compare(conn, args.owner, notes, cases, rewrites, topics_only)
