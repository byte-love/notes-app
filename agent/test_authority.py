"""Public review catalogue, including paraphrases outside the regression set."""
import unittest

import authority as a
from fact_check import audit_units


class ReviewSourcesTest(unittest.TestCase):
    def test_review_only_and_provenance(self):
        entries = a.SOURCES + a.REVIEW_SOURCES + a.CHECK_ONLY + a.REVIEW_GUIDES
        self.assertEqual(len({title for _, title, _, _ in entries}), len(entries))
        for pattern, title, summary, url in entries:
            self.assertTrue(pattern and title and summary and url.startswith("https://"), title)
        self.assertFalse(a.references("为什么 hashCode 会碰撞"))
        self.assertTrue(a.review_references("为什么 hashCode 会碰撞", ""))

    def test_normalization_and_aliases(self):
        for question, subject in [
                ("ＨＴＴＰＯＮＬＹ 有什么影响？", "Cookie"),
                ("SYN-ACK 是哪一步？", "9293"),
                ("怎么解释 long_query_time ？", "慢查询"),
                ("如何用 Idempotency-Key 重试？", "Stripe"),
                ("读未提交能看到未完成的事务吗", "未提交读"),
                ("The ArrayS.asList view", "Arrays.asList")]:
            rows = a.review_references(question, "")
            self.assertTrue(any(subject in row for row in rows), (subject, rows))

    def test_specific_question_precedes_incidental_topics(self):
        rows = a.review_references("InnoDB 的聚簇索引", "可能遇到回表、全表扫描、索引失效或间隙锁。"
                                  "若是慢查询要对照慢日志。")
        self.assertIn("聚簇", rows[0])
        self.assertEqual(len(rows), 4)
        self.assertEqual(len(set(rows)), 4)

    def test_domain_and_negative_controls(self):
        for q, draft in [("redis 的事务怎么用", "把 MySQL 隔离级别作为例子"),
                         ("谈谈 Redis", "PostgreSQL 的 B+树和全表扫描")]:
            self.assertFalse(any(s.startswith(("MySQL","InnoDB","PostgreSQL"))
                                 for s in a.review_references(q, draft)))
        self.assertFalse(any(s.startswith("Redis") for s in a.review_references(
            "MySQL 提交事务怎么用？", "Redis 事务与过期键")))
        self.assertEqual(a.review_references("什么时间出发？", "建议尽快预约。"), [])

    def test_alias_unlocks_only_public_entry(self):
        row = a.review_references("浏览器 CORS", "")[0]
        units = audit_units("Access-Control-Allow-Origin？", {"P1":row,"N1":row})
        self.assertEqual(units[0][1], ["P1"])

    def test_already_retrieved_material_never_becomes_new_source(self):
        a.review_references("订单超时", "随机私有标识-99999999")
        self.assertFalse(a.review_references("随机私有标识-99999999", ""))
        self.assertTrue(all("99999999" not in item for item in a._TOPICS))
