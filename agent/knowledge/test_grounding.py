import json
import unittest
from unittest.mock import AsyncMock, Mock, patch
from asyncio import Queue

from grounding import approved, eligible, ground, material
from test_index import note, source


class Grounding(unittest.IsolatedAsyncioTestCase):
    def test_images_match_multiple_topics_only_with_authorised_identity(self):
        from grounding import scan_passages, combine_scans
        from personal_notes import Scope
        plan = Scope("比较雨季降水和旱季蒸发的区别")
        body = "## 雨季降水\n![1](/app/media/redis/01.webp)\n## 旱季蒸发\n![2](/app/media/redis/02.webp)"
        item = note(1,2,body, _images={
             "redis/01.webp":dict(text="雨季降水通常更频繁，注意山洪风险。",digest="a"),
             "redis/02.webp":dict(text="旱季蒸发强，需要做好蓄水。",digest="b"),
             "redis/03.webp":dict(text="不再引用的降水图片",digest="c")})
        def get(obj, scope=plan):
            return scan_passages(scope,[self.row],{2:obj},1)
        rows = get(item)
        self.assertEqual({r[2]["image"] for r in rows},{"redis/01.webp","redis/02.webp"})
        self.assertFalse(material(rows,{}))
        self.assertEqual(len(material(combine_scans(rows,rows,plan),{"2":"1"})),2)
        for overrides in (dict(owner_id=2), dict(id=3), dict(slug="other"),dict(body="已删图")):
            self.assertFalse(get(item | overrides))
        for scope in (Scope("降水",titles=("别篇",)),Scope("降水",slugs=("other",)),Scope("降水",unresolved=True)):
            self.assertFalse(get(item,scope))

    def test_overview_cannot_displace_individual_definitions(self):
        from grounding import scan_passages
        from personal_notes import Scope
        topics = ["总览","水果苹果","水果梨子","水果香蕉","水果桃子","水果柚子"]
        paths = [f"redis/{i:02}.webp" for i in range(len(topics))]
        body = "".join(f"## {t}\n### 介绍\n![图](/app/media/{path})\n" for t,path in zip(topics,paths))
        images = {path:dict(digest="abc",text=t+"的特征包括颜色、产地及采摘季节。") for t,path in zip(topics,paths)}
        images[paths[0]]["text"] = "目录"+"。" * 100 + "水果柚子 水果桃子 水果香蕉 水果梨子 水果苹果"
        item = note(1,2,body,_images=images)
        rows = scan_passages(Scope("根据笔记比较水果桃子与柚子的区别"),[self.row],{2:item},1)
        self.assertEqual({r[2]["image"] for r in rows[:2]},set(paths[-2:]))

    def test_unique_named_scan_candidate_needs_current_revision(self):
        from grounding import named_scan
        db = Mock()
        row = self.row[:-1]+("v1",)
        for hits,expected in [([],0),([row,row],0),([row[:-1]+("old",)],0),([row],1)]:
            db.execute.return_value.fetchall.return_value=hits
            found = named_scan(db,1,{(1,2):("v1",None)},"从我的 abc 笔记中找资料",[])
            self.assertEqual(len(found),expected)
            self.assertEqual(db.execute.call_args.args[1],(1,"abc"))

    def test_project_history(self):
        from personal_notes import scope, Scope
        from grounding import personal_focus
        q = "我的笔记中的项目有没有涉及多智能体？如何交接？用了 LangGraph 吗？"
        self.assertEqual(scope([dict(role="user",content=q)]).query,q)
        rows = [(i,0,dict(updated_at=f"2026-12-0{i}"),"缓存版本 "+v,"",1)
                for i,v in enumerate(("1.1","1.2","1.3"),1)]
        self.assertEqual(personal_focus(Scope("缓存版本"), rows)[1][0],3)
        self.assertEqual(personal_focus(Scope("早期缓存版本"),rows)[1][0],2)
        self.assertEqual(personal_focus(Scope("缓存版本 1.2"), rows)[0][0],2)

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

    async def test_scoped_supplements_are_request_local(self):
        from asyncio import gather
        from personal_notes import Scope

        async def run(owner, stale=False, registered=True):
            mark = "甲组" if owner == 1 else "乙组"
            other = "乙组" if owner == 1 else "甲组"
            text = "缓存基础介绍。" + "常规文字。" * 500 + f"{mark}缓存更新时间为30秒。"
            item = note(owner,2,text,title="说明",slug="same")
            foreign = note(3-owner,2,other+"缓存存在保密条件。",title="说明",slug="same")
            live = dict(item,body="缓存已修改为60秒。") if stale else item
            q = Queue()
            q.put_nowait(list(map(json.dumps,[foreign,live])))
            q.put_nowait({"2":"1"} if registered else {})
            req = dict(owner=owner,messages=[{"content":"系统"},{"content":"第二篇中缓存时间呢？"}])
            links = await ground(AsyncMock(),q,req,Mock(),plan=Scope("缓存",slugs=("same",),follow=True))
            self.assertNotIn(other,str(req))
            self.assertNotIn(mark,req["messages"][0]["content"])
            if stale or not registered:
                self.assertFalse(links.slugs)
                self.assertNotIn(mark,str(req))
            else:
                self.assertIn(mark+"缓存更新时间为30秒",req["messages"][-1]["content"])
                self.assertEqual(links.citation("1",mark+"缓存更新时间"),"[1]")
                self.assertFalse(links.citation("1",other+"缓存更新时间"))

        def retrieve(owner, query, rewrite, *, plan):
            mark = "甲组" if owner == 1 else "乙组"
            text = "缓存基础介绍。" + "常规文字。" * 500 + f"{mark}缓存更新时间为30秒。"
            item = note(owner,2,text,title="说明",slug="same")
            row = (2,0,dict(title="说明",slug="same",heading=""),text[:7],text[:7],1)
            return [row], source(item), 1
        with patch("grounding.retrieve",side_effect=retrieve):
            await gather(run(1),run(2),run(1,stale=True),run(2,registered=False))

    async def test_framework_details_require_live_registered_project(self):
        from asyncio import gather
        from personal_notes import Scope
        plan = Scope("我的项目用 langchain 和 LangGraph 做什么？")
        self.assertEqual(plan.frameworks,("LangChain","LangGraph"))
        def project(owner):
            return note(owner,2,f"框架 LangChain 和 LangGraph。账号{owner}用 LangChain 绑定工具。"
                        "LangGraph 管理节点。",kind="PROJECT")
        def lookup(owner, query, rewrite, *, plan):
            row = (2,0,dict(title="笔记",slug="test",heading="",kind="PROJECT"),"框架 LangChain","框架 LangChain",1)
            return [row],source(project(owner)),1
        async def run(owner, stale=False, registered=True):
            queue = Queue()
            live = project(owner)
            if stale:
                live["updated_at"] = "changed"
            queue.put_nowait(list(map(json.dumps,[project(3-owner),live])))
            queue.put_nowait({"2":"1"} if registered else {})
            request = dict(owner=owner,messages=[{"content":"系统"},{"content":plan.query}])
            links = await ground(AsyncMock(),queue,request,Mock(),plan=plan)
            self.assertNotIn(f"账号{3-owner}",str(request))
            self.assertNotIn(f"账号{owner}",request["messages"][0]["content"])
            if stale or not registered:
                self.assertNotIn("绑定工具",str(request))
                self.assertFalse(links.texts)
            else:
                self.assertIn(f"账号{owner}用 LangChain 绑定工具",str(request))
                self.assertEqual(links.citation("1","LangGraph 管理节点"),"[1]")
        with patch("grounding.retrieve",side_effect=lookup):
            await gather(run(1),run(2),run(1,True),run(2,False,False))

    def test_scope_budget_and_nonmatching_identity(self):
        from personal_notes import Scope
        from grounding import complete_scoped
        plan = Scope("线程",slugs=("same",))
        body = "\n".join(f"线程池第{i}种策略，默认超时30秒。" for i in range(200))
        item = note(1,2,body,title="标题",slug="same")
        base = dict(source="1",text="线程介绍",slug="same",title="标题",image=None)
        def run(doc=item, ref="1", rows=None):
            return complete_scoped(rows or [base,base],{2:doc},{"2":ref},1,plan,"具体数值")
        result = run()
        self.assertEqual(len(result),2)
        self.assertLessEqual(len(result[1]["text"]),1200)
        self.assertLessEqual(len(result[1]["text"].splitlines()),24)
        self.assertNotIn("第199种",str(result))
        self.assertEqual(run(ref="2"),[base])
        for changed in ({"owner_id":7},{"id":3},{"slug":"other"}):
            self.assertEqual(run(dict(item,**changed)),[base])
        rows = [dict(base,text=str(i)*1500) for i in range(6)]
        self.assertEqual(run(rows=rows),rows)
        ocr = dict(base,image="picture")
        self.assertEqual(run(rows=[ocr]),[ocr])
        self.assertEqual(complete_scoped([base],{2:item},{"2":"1"},1,Scope("线程"),"线程"),[base])

    async def test_two_registered_notes_keep_distinct_topic_sentences(self):
        from personal_notes import scope
        question = "笔记《甲》与《乙》里，HTTP在各自的场景起什么作用？分开引用。"
        request = dict(owner=1, messages=[dict(role="system",content="规则"),
                                          dict(role="user",content=question)])
        plan = scope(request["messages"])
        rows, items = [], []
        for nid,title,target in [(1,"甲","客户端通过 HTTP 读取订单状态。"),
                                 (2,"乙","服务端通过 HTTP 推送物流变更。")]:
            intro = f"HTTP 的作用是连接{title}模块。"
            body = intro + "HTTPS 的作用另见附录。" + target
            items.append(note(1,nid,body,title=title,slug=str(nid)))
            rows.append((nid,0,dict(title=title,slug=str(nid),heading=""),intro,intro,1))
        queue = Queue()
        queue.put_nowait(list(map(json.dumps,items)))
        queue.put_nowait({"1":"3","2":"4"})
        with patch("grounding.retrieve",return_value=(rows,source(*items),2)):
            links = await ground(AsyncMock(),queue,request,Mock(),plan=plan)
        prompt = request["messages"][-1]["content"]
        self.assertNotIn("另见附录",prompt)
        for ref,other,span in [("3","4","读取订单状态"),("4","3","推送物流变更")]:
            self.assertIn(span,prompt)
            self.assertEqual(links.citation(ref,span),f"[{ref}]")
            self.assertFalse(links.citation(other,span))

    def test_named_comparison_rechecks_each_authorized_body_for_literal_topic(self):
        from grounding import complete_scoped
        from personal_notes import scope
        from citations import Citations
        question = "比较笔记《甲》和《乙》，Redis 分别用来做什么？"
        plan = scope([dict(role="user",content=question)])
        initial = "Redistribution 负责分发。"
        target = "本地 Redis 用于保存订单。"
        body = initial + target + "\npassword=Redis 测试值\n# Redis 标题"
        doc = note(1,2,body,title="乙",slug="second")
        row = dict(source="4",text=initial,slug="second",title="乙",image=None)
        def run(item=doc, refs=None):
            return complete_scoped([row],{2:item},{"2":"4"} if refs is None else refs,
                                   1,plan,question)
        rows = run()
        self.assertEqual([r["text"] for r in rows], [initial,target])
        links = Citations(rows,personal=True)
        self.assertEqual(links.citation("4","用于保存订单"),"[4]")
        self.assertFalse(links.citation("3","用于保存订单"))
        for changes in ({"owner_id":2},{"title":"丙"},{"body":body.replace(target,"")}):
            self.assertEqual(run(dict(doc,**changes)),[row])
        self.assertEqual(run(refs={}),[row])
