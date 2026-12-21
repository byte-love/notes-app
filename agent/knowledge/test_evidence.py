import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from citations import Citations
from image_text import attach, load
from chunks import sections
from multi_query import parse_rewrites
from test_index import note


class Evidence(unittest.TestCase):
    def test_single_query_formats(self):
        for variant in ['{"term":"术语","alternate":"另一种说法"}',
                        '[1,"术语","另一种说法"]', '[[1,"术语","另一种说法"]]']:
            self.assertEqual(parse_rewrites(variant, 1), [["术语", "另一种说法"]])
            with self.assertRaises(ValueError):
                parse_rewrites(variant, 2)
        with self.assertRaises(ValueError):
            parse_rewrites('{"term":"术语","alternate":"词","owner":1}', 1)

    def test_stream(self):
        for step in [1, 2, 8, 1000]:
            check = Citations([dict(source="1", text="# 不能用标题\n分布式任务依靠共享锁"),
                               dict(source="2", text="完全不相关的另一篇")])
            raw = "共享锁〔1|分布式任务〕〔2|分布式任务〕〔1|不能用标题〕〔4|不存在〕。list[1]"
            result = "".join(check.feed(raw[i:i+step]) for i in range(0, len(raw), step))
            self.assertEqual(result + check.feed("", final=True), "共享锁[1]。list[1]")

    def test_colon_references_still_require_matching_quotes(self):
        for step in (1, 5, 128):
            check = Citations([dict(source="1", text="已核对的原文片段")])
            raw = "答案〔1：原文片段〕〔2:原文片段〕〔1：没有依据〕。x[1:10]"
            text = "".join(check.feed(raw[i:i+step]) for i in range(0, len(raw), step))
            self.assertEqual(text + check.feed("", final=True), "答案[1]。x[1:10]")
            self.assertEqual(check.rejected, 2)

    def test_empty_brief_anchor(self):
        raw = "答复〔|没有编号〕〔1|支持该结论〕。保留〔注〕和 `〔|示例〕`"
        for step in (1, 3, 128):
            check = Citations([dict(source="1",text="支持该结论")],brief=True)
            text = "".join(check.feed(raw[i:i+step]) for i in range(0,len(raw),step))
            self.assertEqual(text+check.feed("", final=True), "答复[1]。保留〔注〕和 `〔|示例〕`")
            self.assertEqual(check.rejected,1)
        self.assertEqual(Citations([]).feed("〔|原样〕",final=True),"〔|原样〕")

    def test_tool_evidence(self):
        check = Citations([])
        check.include_tools([dict(content=json.dumps({"results": [
            {"source":{"id":"2", "path":"/notes/a"}, "title":"只提到标题"}]}))])
        self.assertEqual(check.feed("重复只提到标题[2]"), "重复只提到标题")
        check.include_tools([dict(content=json.dumps(
            {"source":{"id":"2","path":"/notes/a"}, "body":"来自正文的内容"}))])
        self.assertEqual(check.feed("来自正文的内容[2]"), "来自正文的内容[2]")

    def test_consecutive_citations(self):
        check = Citations([dict(source="1", text="原文片段一和原文片段二"),
                           dict(source="2", text="另一条资料")])
        chunks = ["解释〔1|原文片段一〕", "〔1|原文", "片段二〕〔2|另一条资料〕",
                  "。再引用〔1|原文片段一〕", "〔1|原文片段一〕"]
        self.assertEqual("".join(check.feed(chunk) for chunk in chunks), "解释[1][2]。再引用[1]")

    def test_ocr_binding(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp).resolve()
            (folder / "redis").mkdir()
            file = folder / "redis/01.webp"
            file.write_bytes(b"data")
            row = dict(owner=1, id=2, slug="test", file="redis/01.webp",
                       digest=hashlib.sha256(b"data").hexdigest(), text="识别出的中文内容")
            (folder / "owners.tsv").write_text("1\t2\ttest\tredis/01.webp\n")
            (folder / "recognized.jsonl").write_text(json.dumps(row))
            sidecar = load(folder)
            raw = "# 标题\n![1](/app/media/redis/01.webp)"
            for item in (note(2,2,raw), note(1,3,raw), note(1,2,"已删除链接")):
                attach(item, sidecar, folder)
                self.assertNotIn("_images", item)
            item = note(1,2,raw)
            attach(item, sidecar, folder)
            meta, text = list(sections(item))[-1]
            self.assertEqual((meta["source"], meta["heading"], text), ("ocr","标题",row["text"]))
            self.assertEqual(item["body"], raw)
            file.write_bytes(b"changed")
            item = note(1,2,raw)
            attach(item, sidecar, folder)
            self.assertNotIn("_images", item)
