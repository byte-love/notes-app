import unittest

from rerank import rerank


def row(nid, text, *, position=0, rrf=0.15, similarity=0.5, title="示例", heading=""):
    meta = dict(title=title, heading=heading, tags=[], labels=[], start=0, end=len(text))
    return (nid, position, meta, text, "前文 " + text + " 后文", rrf, similarity)


class RerankTest(unittest.TestCase):
    def test_exact_and_source_preservation(self):
        weak = row(1, "系统与协议简介", rrf=0.25, similarity=0.68)
        strong = row(2, "使用证书验证对方身份", heading="TLS 握手")
        candidates = [weak, strong]
        result = rerank("ＴＬＳ", candidates)
        self.assertEqual(strong[:5], result[0][:5])
        self.assertEqual(weak[:5], result[1][:5])
        self.assertEqual([weak, strong], candidates)

    def test_semantic_tie_and_short_title(self):
        rows = [row(1, "??", similarity=0.5), row(2, "摘要", title="数据库性能优化")]
        self.assertEqual(2, rerank("数据库如何优化", rows)[0][0])
        rows = [row(1, "外部资源", similarity=0.3), row(2, "内部资源", similarity=0.7)]
        self.assertEqual(2, rerank("怎么分配", rows)[0][0])

    def test_diversity_and_stable_order(self):
        rows = [row(1, "芯片架构和缓存层次", similarity=0.7),
                row(1, "并行计算", position=1, similarity=0.66),
                row(2, "芯片架构和缓存层次", similarity=0.65),
                row(3, "指令集设计", similarity=0.6)]
        result = rerank("处理器", rows)
        # Different sections can outrank a weaker source. Copied text is deferred.
        self.assertEqual([1, 1, 3, 2], [r[0] for r in result])
        tied = rows[:2] + [row(3, "指令集设计", similarity=0.66)]
        self.assertEqual([1, 3, 1], [r[0] for r in rerank("处理器", tied)])
        self.assertEqual(result[:2], rerank("处理器", rows, limit=2))
        self.assertEqual([9, 8], [r[0] for r in rerank("提问", [row(9, "演示"), row(8, "例子")])])

    def test_limits(self):
        self.assertEqual([], rerank("输入", []))
        rows = [row(i, "测试") for i in range(15)]
        self.assertEqual(5, len(rerank("输入", rows)))
        self.assertEqual(15, len(rerank("输入", rows, limit=15)))
        for q, data, limit in [(" ", rows, 1), ("词", rows, 0), ("词", rows + rows, 5)]:
            with self.assertRaises(ValueError):
                rerank(q, data, limit)


if __name__ == "__main__":
    unittest.main()
