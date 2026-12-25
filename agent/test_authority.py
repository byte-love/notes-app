"""Public review catalogue, including paraphrases outside the regression set."""
import unittest

import authority as a
from fact_check import audit_units


class ReviewSourcesTest(unittest.TestCase):
    def test_skills_scope(self):
        for q in ("Agent Skills 如何加载？", "大模型的 skill 怎么写", "SKILL.md 有哪些内容"):
            self.assertTrue(any("Agent Skills" in x for x in a.references(q)), q)
        for q in ("soft skills 是什么意思", "什么是 MCP", "如何训练智能体"):
            self.assertFalse(any("Agent Skills" in x for x in a.references(q)), q)

    def test_shared_catalogue_and_provenance(self):
        entries = a.SOURCES + a.REVIEW_SOURCES + a.CHECK_ONLY + a.REVIEW_GUIDES
        self.assertEqual(len({title for _, title, _, _ in entries}), len(entries))
        for pattern, title, summary, url in entries:
            self.assertTrue(pattern and title and summary and url.startswith("https://"), title)
        for query in ("为什么 hashCode 会碰撞", "Redis 日志 AOF", "深度讲解幂等", "线程池"):
            self.assertTrue(a.references(query))
            self.assertEqual(a.references(query), a.review_references(query, "")[:3])

    def test_generation_selects_the_right_context(self):
        for q, topic in [("K8s 的存活探针跟就绪探针的区别", "Kubernetes"),
                         ("Integer 是 null，转成 int 有风险吗", "装箱"),
                         ("Spring 默认代理下自调用的影响", "代理"),
                         ("InnoDB 加锁命中唯一键时呢", "锁"),
                         ("如何用类名查找方法并调用", "反射")]:
            self.assertTrue(any(topic in row.split("　")[0] for row in a.references(q)), q)
        for q, forbidden in [("用滑动窗口给 API 限流", "USACO"), ("Redis 事务", "Spring"),
                             ("PostgreSQL 全表扫描", "MySQL"), ("Java 的 Set 集合", "Redis"),
                             ("Redis 分布式锁过期", "Redis 过期机制")]:
            self.assertFalse(any(row.startswith(forbidden) for row in a.references(q)), q)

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

    def test_do_not_transfer_defaults_across_stacks(self):
        for query in ("Python 的线程池何时回收工作线程？", "Kafka 消费者确认消息后会重发吗？",
                      "JavaScript 的 finally 会返回什么？", "C++ 的反射机制？", "MySQL 事务如何回滚？"):
            self.assertFalse(a.references(query), query)
        self.assertTrue(a.references("比较 Java 和 Python 的线程池"))
        self.assertTrue(a.references("Kafka 和 RabbitMQ 的消费者确认对比"))
        self.assertTrue(a.references("K8s readinessProbe 怎么用？"))

    def test_version_and_isolation_scope(self):
        for question in ("InnoDB 读已提交的隔离级别", "MySQL READ COMMITTED 一致性读"):
            result = a.references(question)
            self.assertTrue(any("RC 每次" in row for row in result))
            self.assertFalse(any(row.startswith("InnoDB 8.4 隔离") for row in result))
        comparison = a.references("对比 InnoDB 可重复读和读已提交隔离级别下的锁定读")
        self.assertTrue(any(row.startswith("InnoDB 8.4 隔离") for row in comparison))
        self.assertFalse(any("7+ AOF" in row for row in a.references("Redis 6.2 的 AOF 文件")))
        self.assertTrue(any("7+ AOF" in row for row in a.references("Redis 6 与 Redis 7 的 AOF 文件")))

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
