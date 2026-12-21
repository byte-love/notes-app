"""Public documents only. Neither the question bank nor grading rules are used at runtime."""
import unittest
from unittest.mock import patch

from check_coverage import criteria, evaluate
from authority import references
from score_review import rules, score


class Coverage(unittest.TestCase):
    def test_old_rules_are_identical_and_extra_rules_fail_closed(self):
        specs = criteria()
        self.assertEqual([tests for _, _, tests in specs[:70]], rules())
        self.assertEqual(len(specs), 100)
        for topic, _, tests in specs:
            self.assertTrue(score("", tests), topic)
        # Broad but incomplete statements must not pass on a title alone.
        for i, weak in ((71, "释放锁前要核对持有者。"), (73, "SET NX 仅允许不存在的键。"),
                        (86, "默认核心线程不会超时，可以配置 allowCoreThreadTimeOut。"),
                        (99, "KFold 默认不打乱。"), (100, "二分查找比较中点。")):
            self.assertTrue(score(weak, specs[i-1][2]), i)

    def test_content_coverage(self):
        results = evaluate()
        self.assertEqual([r["number"] for r in results if r["missing"]], [])
        self.assertEqual([r["number"] for r in results if r["body_missing"]], [])

    def test_misaligned_grading_file_is_rejected(self):
        with patch("check_coverage.Path.read_text", return_value="错行\t范围\t条件"):
            with self.assertRaises(ValueError):
                criteria()

    def test_evidence_on_related_questions(self):
        for query, expected in [
            ("ThreadPoolExecutor 如何处理新任务？", ("复用", "队列", "上限")),
            ("TCP 正常建连和关闭流程", ("SYN", "ACK", "FIN", "TIME-WAIT")),
            ("分布式锁的解锁风险", ("原子", "误删")),
            ("Java HashMap 为什么需要树化？", ("红黑树", "扩容")),
            ("RabbitMQ 未路由的消息也会确认吗？", ("mandatory", "basic.return")),
            ("交叉验证里的 KFold 怎么用？", ("shuffle", "验证", "平均")),
        ]:
            text = "".join(references(query))
            for term in expected:
                self.assertIn(term, text, query)
