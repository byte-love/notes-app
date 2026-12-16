"""Private knowledge retrieval. The caller supplies a trusted owner and fresh source snapshot."""
import json
from psycopg.types.json import Jsonb

from ranking import LexicalIndex, fuse


class HybridRetriever:
    """Reuse one owner's inverted index for an internal session. Never cache search results."""
    def __init__(self, encoder):
        self.encoder = encoder
        self._cache = None

    def _lexical(self, db, owner, allowed):
        versions = db.execute("""select note_id,revision from job
            where owner_id=%s and ready and revision=(%s::jsonb ->> note_id::text)
            order by note_id""", (owner, allowed)).fetchall()
        key = owner, versions
        cached = self._cache
        if cached is None or cached[0] != key:
            rows = db.execute("""select note_id,position,metadata,excerpt from active_passage
                where owner_id=%s and revision=(%s::jsonb ->> note_id::text)""",
                              (owner, Jsonb(dict(versions))))
            cached = key, LexicalIndex(rows)
            self._cache = cached
        return cached[1]

    def search(self, db, owner, current, query, limit=15):
        """Return (note_id, position, metadata, excerpt, context, RRF score) in result order."""
        return [row[:6] for row in self.candidates(db, owner, current, query, limit)]

    def candidates(self, db, owner, current, query, limit=15):
        """Return the same authorized rows with their original cosine similarity."""
        if owner <= 0 or not 1 <= limit <= 15 or not query.strip():
            raise ValueError("invalid scope or query")
        revisions = {str(nid): rev for (uid, nid), (rev, _) in current.items() if uid == owner}
        if not revisions:
            self._cache = None
            return []
        allowed = Jsonb(revisions)
        vector = json.dumps(self.encoder.query(query), allow_nan=False)
        with db.transaction():
            index = self._lexical(db, owner, allowed)
            dense = db.execute("""select note_id,position from active_passage
                where owner_id=%s and revision=(%s::jsonb ->> note_id::text)
                order by embedding <=> %s::vector,note_id,position limit 20""",
                               (owner, allowed, vector)).fetchall()
            scores = index.bm25(query)
            lexical = sorted(scores, key=lambda key: (-scores[key], key))[:20]
            exact, strong = index.exact(query, scores)
            ranked = fuse(dense, lexical, exact, strong, limit)
            if not ranked:
                return []
            # Recheck scope and readiness even on a cache hit. Fetch only the winning passages.
            candidates = [{"nid": nid, "pos": pos, "score": score, "ord": i}
                          for i, ((nid, pos), score) in enumerate(ranked)]
            return db.execute("""select p.note_id,p.position,p.metadata,p.excerpt,p.context,c.score,
                                        1 - (p.embedding <=> %s::vector)
                from jsonb_to_recordset(%s::jsonb) as c(nid bigint,pos int,score float8,ord int)
                join active_passage p on p.note_id=c.nid and p.position=c.pos
                where p.owner_id=%s and p.revision=(%s::jsonb ->> p.note_id::text)
                order by c.ord""", (vector, Jsonb(candidates), owner, allowed)).fetchall()
