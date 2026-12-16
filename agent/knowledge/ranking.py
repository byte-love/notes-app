"""Owner-local lexical retrieval and reciprocal rank fusion, independent of evaluation."""
from collections import Counter, defaultdict
from math import log1p
import re
import unicodedata


WORD = re.compile(r"[a-zA-Z0-9]+(?:[._:-][a-zA-Z0-9]+)*(?:\+\+?|#)?|[\u3400-\u9fff]+")
PART = re.compile(r"[A-Z]+(?=[A-Z][a-z]|[^a-zA-Z]|$)|[A-Z]?[a-z]+|[0-9]+")
STOP = frozenset("怎么 怎样 为什 什么 如何 一个 还是 的是 可以 是否 这个 哪些 有什 问题 时候 哪个"
                 " 使用 能够 需要 进行 我们 他们 这些 这种 通过 有哪".split())


def normalize(text):
    return unicodedata.normalize("NFKC", text).casefold().strip()


def terms(text):
    """Use overlapping Chinese bigrams and retain Latin technical identifiers."""
    for word in WORD.findall(unicodedata.normalize("NFKC", text)):
        if word.isascii():
            yield word.casefold()
            # Also index the components of dotted names, kebab-case and CamelCase.
            for component in re.split(r"[._:-]", word):
                if len(component) >= 2 and component != word:
                    yield component.casefold()
                for part in PART.findall(component):
                    if len(part) >= 2 and part != component:
                        yield part.casefold()
        elif len(word) == 1:
            yield word
        else:
            for i in range(len(word)-1):
                pair = word[i:i+2]
                if pair not in STOP:
                    yield pair


class LexicalIndex:
    def __init__(self, rows):
        self.fields = {}
        self.lengths = {}
        self.postings = defaultdict(dict)
        for nid, pos, meta, excerpt in rows:
            key = (nid, pos)
            fields = [meta["title"], meta["heading"], *meta["tags"], *meta["labels"]]
            self.fields[key] = tuple(normalize(f) for f in fields if f)
            counts = Counter(terms(excerpt))
            self.lengths[key] = sum(counts.values())
            for term, freq in counts.items():
                self.postings[term][key] = freq
        self.avg = sum(self.lengths.values()) / max(len(self.lengths), 1) or 1

    def bm25(self, query, k1=1.2, b=0.75):
        scores = defaultdict(float)
        for term in dict.fromkeys(terms(query)):
            hits = self.postings.get(term)
            if not hits:
                continue
            idf = log1p((len(self.lengths) - len(hits) + 0.5) / (len(hits) + 0.5))
            for key, freq in hits.items():
                norm = 1 - b + b * self.lengths[key] / self.avg
                scores[key] += idf * (k1 + 1) * freq / (freq + k1 * norm)
        return scores

    def exact(self, query, tie_break):
        """Match whole field values or literal query phrases. Prefer one passage per note."""
        q = normalize(query)
        scores = {}
        for key, fields in self.fields.items():
            for field in fields:
                if field == q:
                    score = 3
                elif len(q) >= 2 and q in field:
                    score = 2
                elif len(field) >= 2 and field in q and field not in STOP:
                    score = 1 + len(field) / len(q)
                else:
                    continue
                scores[key] = max(scores.get(key, 0), score)
        seen, result = set(), []
        for key in sorted(scores, key=lambda k: (-scores[k], -tie_break.get(k, 0), k)):
            if key[0] not in seen:
                seen.add(key[0])
                result.append(key)
                if len(result) == 10:
                    break
        # A short tag inside a longer question is much weaker than the entire query in a title.
        return result, {key for key in result if scores[key] >= 2}


def fuse(dense, lexical, exact, strong, limit, k=5):
    """Weighted RRF. Each channel contributes at most once to a passage."""
    scores = defaultdict(float)
    for channel, ranking in (("vector", dense), ("bm25", lexical), ("field", exact)):
        for rank, key in enumerate(dict.fromkeys(ranking), 1):
            weight = 1.0
            if channel == "field":
                weight = 1.5 if key in strong else 0.4
            scores[key] += weight / (k + rank)
    keys = sorted(scores, key=lambda key: (-scores[key], key))
    # A second passage from the same note can answer a different part of the question.
    first, rest, seen = [], [], Counter()
    for key in keys:
        (rest if seen[key[0]] >= 2 else first).append(key)
        seen[key[0]] += 1
    return [(key, scores[key]) for key in (first + rest)[:limit]]
