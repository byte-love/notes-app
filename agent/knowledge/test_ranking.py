import unittest

from ranking import LexicalIndex, fuse, terms


class Ranking(unittest.TestCase):
    def test_terms(self):
        self.assertEqual(list(terms("恢复数据")), ["恢复", "复数", "数据"])
        self.assertNotIn("如何", list(terms("如何恢复数据")))
        self.assertIn("dns", list(terms("parseDNSRecord")))
        self.assertIn("mysql", list(terms("MySQL-8.0")))
        self.assertIn("c++", list(terms("Ｃ＋＋")))
        self.assertIn("redis", list(terms("redis.client")))

    def test_bm25_and_fields(self):
        meta = dict(title="云服务", heading="连接故障", tags=["MySQL"], labels=["面试"])
        other = dict(title="本地服务", heading="", tags=[], labels=[])
        idx = LexicalIndex([(1, 1, meta, "存储引擎 存储引擎"), (1, 2, meta, "备份"),
                            (2, 1, other, "存储引擎 其他主题")])
        bm = idx.bm25("存储引擎")
        self.assertGreater(bm[1, 1], bm[2, 1])
        self.assertNotIn((1, 2), bm)
        for query in ("mysql", "面试", "连接故障", "云服务"):
            self.assertEqual(([(1, 1)], {(1, 1)}), idx.exact(query, bm))
        self.assertEqual(([(1, 1)], set()), idx.exact("如何备份 MySQL？", bm))
        self.assertFalse(idx.bm25("找不到内容"))
        self.assertFalse(LexicalIndex([]).bm25("备份"))

    def test_fusion(self):
        a, b, c, d = (1, 0), (1, 1), (1, 2), (2, 0)
        self.assertEqual([a, b, d, c], [key for key, _ in fuse([a, b, c, d], [], [], set(), 4)])
        self.assertEqual(b, fuse([a, b], [b], [], set(), 1)[0][0])
        self.assertEqual(d, fuse([a, b], [], [d], {d}, 1)[0][0])
        self.assertEqual(a, fuse([a, b], [], [d], set(), 1)[0][0])
        self.assertEqual(fuse([a, a, b], [], [], set(), 2), fuse([a, b], [], [], set(), 2))
        self.assertEqual([], fuse([], [], [], set(), 10))


if __name__ == "__main__":
    unittest.main()
