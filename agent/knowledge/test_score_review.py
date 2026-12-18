"""Offline-only regression checks for the anonymised comparison."""
import json
import unittest

from score_review import HERE, evaluate, rules, score


class ScoreTest(unittest.TestCase):
    def test_bank_order(self):
        topics = [line.split("\t")[0] for fn in ("baseline.tsv", "review-holdout.tsv")
                  for line in (HERE / fn).read_text().splitlines() if line]
        rubrics = [line.split("\t")[0] for line in (HERE / "review-criteria.tsv").read_text().splitlines()]
        self.assertEqual(topics, rubrics)
        self.assertEqual(len(rules()), 70)

    def test_compound_requirements(self):
        tests = ["需要", "!必定", "触发=>条件"]
        self.assertEqual(score("需要核对[1]。", tests), [])
        self.assertEqual(score("触发时必定如此。", tests), [1, 2, 3])
        self.assertEqual(score("需要满足条件才触发。", tests), [])

    def test_check_for_order_and_identity(self):
        self.assertFalse(score("栈后进先出，普通队列先进先出。", rules()[67]))
        self.assertTrue(score("栈后进先出。", rules()[67]))
        self.assertFalse(score("线程池复用工作线程，从队列中取任务。队列满后看最大线程数。", rules()[19]))
        self.assertTrue(score("线程池复用线程处理任务。队列满后创建线程。", rules()[19]))

    def test_reject_mismatched_response_and_pro_usage(self):
        report = dict(reviewModel="deepseek-v4-pro", highRisk=True, attempts=1,
                      usage=dict(prompt_tokens=40,completion_tokens=3),action="keep")
        row = dict(id="b1",initial="私有初稿",after="私有初稿",review=report,
                   models=[dict(input=40,output=3,requested="deepseek-v4-pro",received="deepseek-v4-pro")])
        data = dict(ok=True,drafts=0,engine="langgraph",intent="knowledge",elapsed=1,
                    reply="错位",billedPrompt=70,billedCompletion=30)
        with self.assertRaises(AssertionError):
            evaluate(1,["测试"],row,data)
        data["reply"] = row["after"]
        with self.assertRaises(AssertionError):
            evaluate(1,["测试"],row,data)
        data["proReview"] = dict(prompt=40,completion=3)
        result = evaluate(1,["测试"],row,data)
        self.assertEqual((result["a"],result["b"],result["verified"]), (0,0,1))
        self.assertNotIn("私有", json.dumps(result,ensure_ascii=False))
