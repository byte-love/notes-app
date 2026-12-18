import json
import sys
import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent / "knowledge"))
import image_text
from citations import Citations
from fact_check import evidence_for
from authority import references, SOURCES
from directory_text import batches, enrich
from fact_check import needs_review, verify


class ReadingTest(unittest.IsolatedAsyncioTestCase):
    def test_matched_excerpt_preserves_conditions(self):
        passage = "仅当长度 >= 8 且 x != 0 时触发。"
        citations = Citations([{"source":"1","text":"同篇无关的段落"},
                               {"source":"1","text":"前文"*600 + passage},
                               {"source":"2","text":"未引用的另一篇"}])
        draft = citations.feed("按条件触发〔1|仅当长度〕。",final=True)
        fragments = evidence_for(draft, citations)
        self.assertEqual(list(fragments), ["1"])
        self.assertIn(passage, fragments["1"][0])
        self.assertLessEqual(len(fragments["1"][0]),500)
        self.assertNotIn("无关", str(fragments))
        self.assertFalse(evidence_for(draft, Citations([])))

    def test_isolated_ocr(self):
        with TemporaryDirectory() as d:
            root = Path(d).resolve()
            f = root / "redis" / "11.png"
            f.parent.mkdir()
            f.write_bytes(b"approved")
            entry = (1, 9, "example", "redis/11.png")
            index = {entry:(sha256(f.read_bytes()).hexdigest(), "图片里的测试文字")}
            def note(owner=1, key=9, slug="example", path="redis/11.png"):
                return {"slug":slug,"_ocr":dict(owner_id=owner, id=key, body=f"![](/app/media/{path})")}
            attach = image_text.attach
            with patch.object(image_text, "load", return_value=index), patch.object(
                    image_text, "attach", side_effect=lambda n, i: attach(n, i, root)):
                rows = [note(),note(2),note(key=4),note(slug="copy"),note(path="../redis/11.png")]
                enrich(rows,"测试")
                self.assertIn("测试文字",str(rows[0]))
                self.assertNotIn("测试文字",str(rows[1:]))
                self.assertNotIn("_ocr",str(rows))
                f.write_bytes(b"changed")
                rows = [note()]
                enrich(rows,"测试")
                self.assertEqual(rows, [{"slug":"example"}])
            with patch.object(image_text, "load", side_effect=OSError):
                rows = [note()]
                enrich(rows,"测试")
                self.assertEqual(rows, [{"slug":"example"}])

    def test_following_diagram_keeps_its_number(self):
        def attach(note, index):
            note["_images"] = {f"redis/{i:02}.png": {"text":"范围扫描" if i % 2 else f"续图{i}"}
                               for i in range(1,15)}
        rows = [{"slug":"example", "_ocr":{"owner_id":1}}]
        with patch.object(image_text, "load", return_value={}), patch.object(image_text, "attach", side_effect=attach):
            enrich(rows,"范围扫描")
        self.assertIn("图02　续图2",rows[0]["图片识别摘录（可能有误）"])
        self.assertNotIn("图14",str(rows))

    async def test_batches(self):
        model, socket = AsyncMock(), AsyncMock()
        model.ainvoke.side_effect = [
            SimpleNamespace(usage_metadata={"total_tokens":4}, text='{"2":"测试内容[99]","88":"越界"}',
                            response_metadata={"finish_reason":"stop"}), TimeoutError()]
        ctx = SimpleNamespace(plain_model=model, socket=socket, streaming=True)
        page = {"total":40,"results":[dict(source={"id":str(i)},title=f"练习{i}",excerpt=f"原始内容{i}")
                                      for i in range(1,25)]}
        result, usage = await batches(ctx,page,"分别概括")
        self.assertEqual(result,"".join(c.args[0]["value"] for c in socket.send_json.call_args_list
                                        if c.args[0]["type"] == "delta"))
        self.assertEqual(usage,[{"total_tokens":4}])
        self.assertIn("还有 16 篇",result)
        self.assertIn("原始内容24",result)
        self.assertNotIn("越界",result)
        self.assertNotIn("[99]",result)
        self.assertEqual([result.count(f"[{i}]") for i in range(1,25)], [1]*24)
        self.assertEqual(model.ainvoke.await_count,2)
        self.assertNotIn("原始内容13",str(model.ainvoke.await_args_list[0]))
        self.assertNotIn("原始内容12",str(model.ainvoke.await_args_list[1]))

    async def test_risk_and_local_references(self):
        self.assertTrue(all(url.startswith("https://") for _,_,_,url in SOURCES))
        self.assertTrue(references("ZSET 的编码条件"))
        self.assertFalse(needs_review("栈的含义","栈通常后进先出。",None))
        self.assertFalse(needs_review("如何处理","一定成功",None))
        self.assertFalse(needs_review("怎么做","信息",SimpleNamespace(rejected=1)))
        model = AsyncMock()
        model.ainvoke.side_effect = TimeoutError
        self.assertEqual((await verify(model,"混淆矩阵达到阈值了吗？","关于混淆矩阵的说法",None))[0],"关于混淆矩阵的说法")
        args, kw = model.ainvoke.call_args
        self.assertIn("真实类别",json.loads(args[0][1][1])["evidence"]["P1"])
        self.assertEqual(kw["extra_body"]["thinking"]["type"], "disabled")

    def test_simple_explanations_are_not_high_risk_just_for_length(self):
        draft = "栈按后进先出读取，队列按先进先出读取，二者的访问顺序不同。"
        self.assertFalse(needs_review("什么是栈和队列？",draft,None))
        self.assertFalse(needs_review("ThreadLocal 是什么？","不同线程有各自的变量副本。",None))
        for question, answer in [
            ("处理需要满足两个条件，是否有例外？","有。"),
            ("软件 3.2 兼容吗？","可以。"),
            ("资源何时释放？","仅当计数达到 8 时释放。"),
            ("恢复流程","先重放写入，随后写入（含时间，版本号）；检查状态。"),
            ("如何撤销授权？","按设置操作。")]:
            self.assertTrue(needs_review(question,answer,None),question)
        self.assertTrue(needs_review("栈","后进先出",SimpleNamespace(rejected=0,image_cited=True)))

    def test_generation_uses_only_matching_local_constraints(self):
        self.assertTrue(any("有效期" in row for row in references("分布式锁的限制")))
        self.assertFalse(any("MySQL" in row for row in references("Redis 有序集合全表扫描")))
        self.assertFalse(references("今天天气怎样"))
