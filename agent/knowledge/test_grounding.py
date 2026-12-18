import json
import unittest
from unittest.mock import AsyncMock, Mock, patch
from asyncio import Queue

from grounding import approved, eligible, ground, material
from test_index import note, source


class Grounding(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.note = note(1, 2, "原文")
        self.row = (2, 0, dict(title="标题", slug="test", heading="节"), "原文", "上下文", 1)

    def test_scope_and_revision(self):
        current = source(self.note)
        for stale in ([], [note(2, 2, "原文")], [note(1, 2, "已修改")],
                      [self.note | {"labels": ["新"]}], [self.note | {"annotations": [{"body": "改"}]}]):
            self.assertFalse(approved([self.row], 1, current, list(map(json.dumps, stale))))
        self.assertFalse(material([self.row], {}))
        self.assertFalse(approved([self.row], 2, current, [json.dumps(self.note)]))

    def test_scope_exclusions(self):
        for value in ["你好", "> 引用\n怎么做？", "文件 a：\n为什么？", "帮我联网查一下？",
                      "帮我创建笔记", "知识广场里有哪些题？", None]:
            self.assertFalse(eligible(value))
        self.assertTrue(eligible("Java 怎样实现线程复用？"))

    async def test_brief_is_only_for_generation(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(self.note)])
        incoming.put_nowait({"2": "1"})
        query = "为什么要用连接池？"
        req = dict(owner=1, messages=[{"content": "规则"}, {"content": query}])
        with patch("grounding.retrieve", return_value=([self.row], source(self.note), 3)) as retrieve:
            await ground(ws, incoming, req, Mock(), brief=True)
        self.assertEqual(retrieve.call_args.args[1], query)
        text = req["messages"][-1]["content"]
        self.assertLess(text.index("上下文"), text.index("【答复要求】"))
        self.assertTrue(text.endswith("【本轮问题】\n" + query))

    async def test_turn(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(self.note)])
        incoming.put_nowait({"2": "1"})
        req = dict(owner=1, messages=[{"content": "规则"}, {"content": "怎样查？"}])
        with patch("grounding.retrieve", return_value=([self.row], source(self.note), 3)):
            await ground(ws, incoming, req, Mock())
        self.assertEqual(ws.send_json.await_args.args[0]["ids"], [2])
        self.assertIn("上下文", req["messages"][1]["content"])
        self.assertNotIn("【答复要求】", req["messages"][1]["content"])
        self.assertIn('"source": "1"', req["messages"][1]["content"])
        self.assertNotIn("owner_id", req["messages"][1]["content"])

    def test_brief_ranks_direct_hits_and_preserves_context(self):
        from grounding import focus
        def row(i, heading, text, **meta):
            return (i,0,dict(title="例子",slug=str(i),heading=heading,**meta),text,text+"。但只限默认配置。",1)
        weak = row(1,"周报","下周开会")
        direct = row(2,"连接池回收","连接池回收时检查空闲时间")
        scan = row(3,"连接池回收","连接池回收时检查空闲时间",image="p.jpg")
        other = row(4,"软件","常用快捷键")
        rows = [weak,scan,other,direct]
        chosen = focus("连接池怎么回收？",rows)
        self.assertIs(chosen[0],direct)
        self.assertNotIn(weak, chosen)
        self.assertNotIn(scan, chosen)
        self.assertNotIn(other, chosen)
        self.assertIn("默认配置",material(chosen,{"2":"8"})[0]["text"])
        self.assertEqual(len(rows),4)
        self.assertEqual(focus("什么时候释放资源？", [weak]),[weak])
        self.assertEqual(focus("空",[]),[])

    async def test_filter_runs_after_owner_and_revision_check(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(self.note),json.dumps(note(2, 4,"连接池的秘密"))])
        incoming.put_nowait({"2":"1","4":"2"})
        request = dict(owner=1,messages=[{"content":"系统"},{"content":"连接池是什么？"}])
        foreign = (4,0,dict(title="连接池",slug="x",heading="连接池"),"连接池的秘密","",1)
        with patch("grounding.retrieve",return_value=([foreign,self.row],source(self.note),3)):
            await ground(ws,incoming,request,Mock(),brief=True)
        self.assertEqual(ws.send_json.await_args.args[0]["ids"], [2])
        self.assertNotIn("秘密",str(request))

    def test_public_facts_can_support_a_paraphrase_but_not_an_unrelated_excerpt(self):
        from grounding import focus
        facts = ["Kubernetes 探测　就绪检查判断实例能否接收流量。"]
        query = "K8s 的 readinessProbe 是什么？"
        other = (*self.row[:3], "猫咪吃饭了", "", 1)
        synonym = (*self.row[:3], "判断服务是否就绪并接收流量", "", 1)
        self.assertEqual(focus(query, [other], facts), [])
        self.assertEqual(focus(query, [other, synonym], facts), [synonym])
        self.assertEqual(focus(query, [other]), [other])
        same_platform = (*self.row[:3], "Redis 集群配置", "", 1)
        self.assertEqual(focus("Redis 事务是什么？", [same_platform], ["Redis 事务　命令入队"]), [])

    async def test_empty_approved_list_cannot_invent_a_note_id(self):
        ws, incoming = AsyncMock(), Queue()
        incoming.put_nowait([json.dumps(note(2, 2, "其他账号"))])
        incoming.put_nowait({"2": "1"})
        req = dict(owner=1, messages=[{"content":"规则"}, {"content":"什么是 Redis 事务？"}])
        with patch("grounding.retrieve",return_value=([self.row], source(self.note), 3)):
            links = await ground(ws,incoming,req,Mock(),brief=True,public_facts=("Redis 事务",))
        self.assertEqual(ws.send_json.await_args.args[0]["ids"], [])
        self.assertEqual(links.feed("回答〔1|其他账号〕",final=True), "回答")
        self.assertNotIn("其他账号", str(req))
        links.include_tools([dict(content=json.dumps({"source":{"id":"2","path":"/notes/x"},"body":"已授权正文"}))])
        self.assertEqual(links.feed("引用〔2|已授权正文〕",final=True), "引用[2]")
