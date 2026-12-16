"""Run with the installed model. Database fixtures are session-local and roll back."""
import io
import json
import unittest
from unittest.mock import Mock

from chunks import markdown, passages
from hybrid import HybridRetriever
from indexer import Encoder, connect, run, search, snapshot
from rerank import RerankingRetriever
from multi_query import MultiQueryRetriever


def note(owner, nid, body, **kw):
    return dict(owner_id=owner, id=nid, title="笔记", slug="test", summary="", updated_at="2026",
                category_id=None, parent_id=None, visibility="PRIVATE", tags=[], labels=[],
                domain=None, kind="NOTE", body=body, annotations=[], doc=None, study_sheet=None) | kw


def source(*notes):
    return snapshot(io.StringIO(json.dumps({"database": "notes_test", "notes": notes})))


class Knowledge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.encoder = Encoder()

    def test_structure(self):
        body = ("## 第16课\n[02:01](https://www.bilibili.com/video/BVabc/?p=16&t=121) 项目\n"
                "~~~py\n# 不是标题\n~~~\n### 细节\n收尾")
        rows = list(markdown(body))
        self.assertEqual(3, len(rows))
        self.assertEqual("02:01", rows[1][0]["time"])
        self.assertTrue(rows[1][0]["video"].endswith("t=121"))
        self.assertIn("# 不是标题", rows[1][1])
        self.assertEqual("第16课 / 细节", rows[2][0]["heading"])
        self.assertNotIn("video", rows[2][0])
        sheet = json.dumps({"questions": [{"number": "1a", "sourcePage": 2, "stem": "求面积",
                                          "steps": ["作高"], "answer": "三"}, {"number": "2", "stem": "周长"}]})
        n = note(1, 2, body, doc={"action": ["改进并发"]}, study_sheet=sheet,
                 annotations=[dict(id=2, quote="项目", body="补充")])
        parts = list(passages(n, self.encoder.tokenize))
        self.assertEqual(["question", "question", "project", "annotation"],
                         [m["source"] for m, _, _ in parts[3:]])
        self.assertEqual(2, parts[3][0]["page"])
        self.assertEqual("求面积\n作高\n三", parts[3][1])
        self.assertEqual("周长", parts[4][1])

    def test_no_tail_loss(self):
        text = "这里是长文。" * 3200 + "末尾标志"
        n = note(1, 2, text, title="课" * 180)
        parts = list(passages(n, self.encoder.tokenize))
        self.assertGreater(len(parts), 32)
        self.assertTrue(parts[-1][1].endswith("末尾标志"))
        end = 0
        for meta, excerpt, context in parts:
            self.assertLessEqual(meta["start"], end)
            self.assertIn(excerpt, context)
            self.assertLessEqual(len(context), 1500)
            self.assertLessEqual(len(self.encoder.tok.encode(self.encoder.document(meta, excerpt)).ids), 512)
            end = meta["end"]
        self.assertEqual(len(text), end)

    def test_invalid_snapshot(self):
        for s in ('{"database":"other","notes":[]}', '{"database":"notes_test","notes":['):
            with self.assertRaises(ValueError):
                snapshot(io.StringIO(s))

    def test_lifecycle(self):
        class Broken(Encoder):
            def encode(self, texts):
                raise RuntimeError("synthetic failure")

        a = note(10, 33, "## 甲\n缓存穿透指查询不存在的数据\n## 乙\n索引优化")
        b = note(20, 44, "进程调度")
        original = source(a, b)
        query = self.encoder.query("缓存穿透是什么意思")
        with connect() as db, db.transaction(force_rollback=True):
            db.execute("set local search_path=pg_temp,public")
            db.execute("create temporary table job(like rag.job including all)")
            db.execute("create temporary table passage(like rag.passage including all,"
                       "foreign key(owner_id,note_id) references job on delete cascade)")
            db.execute("create temporary view active_passage as select p.* from passage p "
                       "join job j using(owner_id,note_id,revision) where j.ready")
            self.assertEqual(3, run(db, original)["encoded"])
            self.assertEqual(0, run(db, original)["done"])
            hybrid = HybridRetriever(self.encoder)
            reranked = RerankingRetriever(self.encoder)
            expanded = MultiQueryRetriever(self.encoder)
            model = Mock()
            model.invoke.return_value.tool_calls = []
            model.invoke.return_value.content = '[[1,"进程调度","索引优化"]]'

            def multi(uid, notes):
                return expanded.search(db, uid, notes, "怎样选择算法？", model=model)

            def lookup(uid, notes, q="缓存穿透"):
                return hybrid.search(db, uid, notes, q)

            for owner, expected in [(10, {33}), (20, {44}), (30, set()), (10, {33})]:
                self.assertEqual(expected, {r[0] for r in lookup(owner, original)})
                results = reranked.search(db, owner, original, "缓存穿透")
                self.assertEqual(expected, {r[0] for r in results})
                self.assertEqual(expected, {r[0] for r in multi(owner, original)})
                self.assertTrue(all(len(r) == 6 for r in results))
            self.assertIn("缓存穿透", lookup(10, original)[0][3])
            model.invoke.side_effect = TimeoutError()
            self.assertEqual(reranked.search(db, 10, original, "怎样选择算法？"), multi(10, original))
            model.invoke.side_effect = None
            with self.assertRaises(ValueError):
                lookup(0, original)
            with self.assertRaises(ValueError):
                lookup(10, original, " ")
            self.assertEqual({33}, {r[0] for r in search(db, 10, original, query)})
            self.assertEqual({44}, {r[0] for r in search(db, 20, original, query)})
            self.assertFalse(search(db, 30, original, query))
            changed = source(a | {"body": a["body"] + "方法"}, b)
            self.assertFalse(lookup(10, changed))
            self.assertFalse(multi(10, changed))
            self.assertFalse(reranked.search(db, 10, changed, "缓存穿透"))
            self.assertFalse(search(db, 10, changed, query))
            self.assertEqual(1, run(db, changed, factory=Broken)["errors"])
            self.assertFalse(lookup(10, original))
            self.assertFalse(multi(10, original))
            self.assertFalse(reranked.search(db, 10, original, "缓存穿透"))
            self.assertFalse(search(db, 10, original, query))
            self.assertEqual(0, run(db, changed)["done"])
            db.execute("update job set retry_at=now()")
            self.assertEqual(1, run(db, changed)["encoded"])
            self.assertIn("方法", lookup(10, changed, "索引优化方法")[0][3])
            self.assertIn("方法", reranked.search(db, 10, changed, "索引优化方法")[0][3])
            self.assertEqual(2, len(search(db, 10, changed, query)))
            labels = source(a | {"labels": ["新标签"]}, b)
            self.assertFalse(lookup(10, labels, "新标签"))
            self.assertFalse(lookup(10, source(b)))
            self.assertFalse(search(db, 10, labels, query))
            self.assertFalse(search(db, 10, source(b), query))
            self.assertEqual(1, run(db, source(b))["removed"])
            self.assertFalse(multi(10, changed))
            self.assertFalse(lookup(10, changed))
            self.assertFalse(reranked.search(db, 10, changed, "索引优化方法"))
            self.assertEqual(1, db.execute("select count(*) from passage").fetchone()[0])
            self.assertEqual(1, run(db, source(b | {"owner_id": 10}))["removed"])
            self.assertFalse(lookup(20, source(b)))


if __name__ == "__main__":
    unittest.main()
