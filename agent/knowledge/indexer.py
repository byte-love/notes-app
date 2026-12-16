"""One bounded reconciliation pass. The private database holds all durable state."""
import json
import sys
from hashlib import sha256
from time import monotonic

import psycopg
from psycopg.types.json import Jsonb

from chunks import passages
from encoder import Encoder, VERSION
from image_text import load, attach


def connect():
    return psycopg.connect(host="/run/notes-vector-dev", port=17995, dbname="notes_rag_dev",
                           user="notes-rag-dev", autocommit=True, connect_timeout=5)


def snapshot(stream):
    data = json.load(stream)
    if data["database"] != "notes_test" or not isinstance(data["notes"], list):
        raise ValueError("wrong source")
    result = {}
    images = load()
    for note in data["notes"]:
        key = note["owner_id"], note["id"]
        if key in result or min(key) < 1:
            raise ValueError("invalid key")
        attach(note, images)
        revision = sha256((VERSION + json.dumps(note, sort_keys=True)).encode()).hexdigest()
        result[key] = revision, note
    return result


def reconcile(db, notes):
    rows = [(owner, nid, rev) for (owner, nid), (rev, _) in notes.items()]
    with db.transaction():
        db.execute("create temp table incoming (owner_id bigint,note_id bigint,revision text,"
                   "primary key(owner_id,note_id)) on commit drop")
        with db.cursor().copy("copy incoming from stdin") as copy:
            for row in rows:
                copy.write_row(row)
        removed = db.execute("""delete from job j where not exists
            (select from incoming i where (i.owner_id,i.note_id)=(j.owner_id,j.note_id))""").rowcount
        changed = db.execute("""insert into job(owner_id,note_id,revision) select * from incoming
            on conflict (owner_id,note_id) do update set revision=excluded.revision,
            ready=false,failures=0,retry_at=now() where job.revision<>excluded.revision""").rowcount
        db.execute("drop table pg_temp.incoming")
    return removed, changed


def index_one(db, encoder, key, rev, note, memo):
    cached = dict(db.execute("select input_hash,embedding::text from passage where owner_id=%s "
                             "and note_id=%s", key).fetchall())
    pending, chunks = {}, []
    for pos, (meta, text, context) in enumerate(passages(note, encoder.tokenize)):
        value = encoder.document(meta, text)
        digest = sha256((VERSION + value).encode()).hexdigest()
        if digest in memo:
            cached[digest] = memo[digest]
        elif digest not in cached:
            pending[digest] = value
        chunks.append((*key, pos, rev, Jsonb(meta), text, context, digest))
    if not chunks:
        raise ValueError("no passages")
    if pending:
        vectors = encoder.encode(list(pending.values()))
        cached.update((k, json.dumps(v, allow_nan=False)) for k, v in zip(pending, vectors, strict=True))
        # Memoize only the deterministic output of identical model inputs in this pass.
        # Never read any other account's rows, text or metadata to do so.
        for digest in pending:
            if len(memo) >= 2048:
                memo.clear()
            memo[digest] = cached[digest]
    with db.transaction():
        if not db.execute("update job set ready=true,failures=0 where owner_id=%s and note_id=%s "
                          "and revision=%s and not ready", (*key, rev)).rowcount:
            raise RuntimeError("superseded")
        db.execute("delete from passage where owner_id=%s and note_id=%s", key)
        with db.cursor().copy("copy passage (owner_id,note_id,position,revision,metadata,"
                              "excerpt,context,input_hash,embedding) from stdin") as copy:
            for row in chunks:
                copy.write_row((*row, cached[row[-1]]))
    return len(chunks), len(pending)


def run(db, notes, seconds=60, factory=Encoder):
    start = monotonic()
    removed, changed = reconcile(db, notes)
    jobs = db.execute("""select owner_id,note_id from job where not ready and retry_at<=now()
                         order by retry_at,note_id""").fetchall()
    encoder = factory() if jobs else None
    memo = {}
    done = total = encoded = errors = 0
    for key in jobs:
        if monotonic() - start > seconds:
            break
        rev, note = notes[key]
        try:
            count, new = index_one(db, encoder, key, rev, note, memo)
        except Exception as err:
            db.execute("""update job set failures=failures+1,
                retry_at=now()+interval '1 minute' * (1 << least(failures,6))
                where owner_id=%s and note_id=%s and revision=%s""", (*key, rev))
            print("index error", type(err).__name__, getattr(err, "sqlstate", None), flush=True)
            errors += 1
            if errors >= 5:
                break
            continue
        done += 1
        total += count
        encoded += new
    stats = dict(source=len(notes), removed=removed, changed=changed, done=done, passages=total,
                 encoded=encoded, errors=errors, seconds=round(monotonic()-start, 2))
    print(json.dumps(stats), flush=True)
    return stats


def search(db, owner, current, vector, limit=5):
    """Internal evaluation only. Require a fresh source read and restrict before top-k."""
    if owner <= 0 or not 1 <= limit <= 50:
        raise ValueError("invalid scope")
    allowed = {str(nid): rev for (uid, nid), (rev, _) in current.items() if uid == owner}
    return db.execute("""select note_id,position,metadata,excerpt,context,
                         embedding <=> %s::vector as distance from active_passage
                         where owner_id=%s and revision=(%s::jsonb ->> note_id::text)
                         order by distance,note_id,position limit %s""",
                      (json.dumps(vector, allow_nan=False), owner, Jsonb(allowed), limit)).fetchall()


if __name__ == "__main__":
    try:
        with connect() as conn:
            if not conn.execute("select pg_try_advisory_lock(212100)").fetchone()[0]:
                sys.exit(0)
            stats = run(conn, snapshot(sys.stdin), 900 if sys.argv[1:] == ["--backfill"] else 60)
            sys.exit(int(stats["errors"] > 0))
    except Exception as e:
        print("worker failed", type(e).__name__, getattr(e, "sqlstate", None))
        sys.exit(1)
