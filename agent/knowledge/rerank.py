"""Second-stage local ranking. Input is limited to scoped 2.2 candidates."""
from collections import Counter
from math import log1p
import re

from ranking import normalize, terms


def keywords(text):
    return {t for t in terms(text) if len(t) >= 2}


def rerank(query, candidates, limit=5):
    """Keep the original metadata and evidence. The final score is not a probability."""
    if not query.strip() or not 1 <= limit <= 15 or len(candidates) > 15:
        raise ValueError("invalid query or result count")
    if not candidates:
        return []
    q = normalize(query).strip(" ?!？。！")
    wanted = keywords(query)
    fields, counts = [], Counter()
    for _, _, meta, excerpt, _, _, _ in candidates:
        title = meta["title"] + "\n" + meta["heading"]
        tags = " ".join(meta["tags"] + meta["labels"])
        body = keywords(excerpt)
        fields.append((title, keywords(title), keywords(tags), body))
        counts.update(wanted & body)
    # Ignore terms absent everywhere, downweight terms common to all candidates.
    weights = {word: log1p(len(candidates) / counts[word]) for word in sorted(counts)}
    total = sum(weights.values()) or 1

    def coverage(tokens):
        return sum(weight for word, weight in weights.items() if word in tokens) / total

    ranked = []
    for rank, (row, (title, heading, tags, body)) in enumerate(zip(candidates, fields), 1):
        _, _, _, excerpt, _, rrf, cosine = row
        literal = len(q) >= 2 and (q in normalize(title) or q in normalize(excerpt))
        # Reward evidence concentrated in one sentence over unrelated matches far apart.
        sentences = re.split(r"[。！？；\n]+", excerpt)
        best = max(coverage(keywords(s)) for s in sentences)
        # RRF scores alone omit the diversity ordering of the first stage.
        score = (rrf + 0.1 / rank + cosine + 0.12 * coverage(body) + 0.08 * best
                 + 0.18 * coverage(heading) + 0.08 * coverage(tags)
                 + 0.45 * literal)
        if len(excerpt.strip()) < 40 and not literal and not wanted.intersection(heading):
            score -= 0.12
        if wanted and not wanted.intersection(heading | tags | body):
            score -= 0.04
        ranked.append((score, row, body))

    # Greedily discount repeated sources and near-identical text. A strong second
    # passage can still outrank other notes, especially for multi-part questions.
    chosen = []
    while ranked and len(chosen) < limit:
        best = max(range(len(ranked)), key=lambda i: ranked[i][0])
        score, row, tokens = ranked.pop(best)
        chosen.append((*row[:5], score))
        for i, (value, other, words) in enumerate(ranked):
            overlap = len(tokens & words) / max(1, len(tokens | words))
            penalty = 0.05 + 0.2 * overlap if other[0] == row[0] else 0
            if overlap >= 0.8:
                penalty = 0.3
            ranked[i] = value - penalty, other, words
    return chosen


class RerankingRetriever:
    def __init__(self, encoder):
        from hybrid import HybridRetriever
        self.hybrid = HybridRetriever(encoder)

    def search(self, db, owner, current, query, limit=5):
        return rerank(query, self.hybrid.candidates(db, owner, current, query), limit)
