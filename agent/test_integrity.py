"""Offline contracts reconstructed from the 12 previous case descriptions.
No private drafts, note contents, conversation IDs or real model clients.
"""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from langchain_core.messages import AIMessage, AIMessageChunk
from authority import references
from citations import Citations
from graph_service import Session, generate
from team import complete_answer, tasks


class Integrity(unittest.IsolatedAsyncioTestCase):
    def test_twelve_contracts(self):
        cases = [
            ("Agent Skill 只有一段提示词吗？80字内回答。", "还可包含脚本和参考资料。"),
            ("大肥鱼在站内搜索笔记必须走 MCP 吗？80字内回答。", "不需要，站内可直接调用工具。"),
            ("根据我的项目笔记，对比甲和乙的技术框架，再出两道判断题，附答案和依据。限300字。",
             "甲与乙的框架对照[1][2]。\n1.甲使用甲框架。答：正确[1]。\n2.乙使用乙框架。答：正确[2]。"),
            ("根据我的 Redis 笔记，整理缓存穿透与击穿的区别，再做两天复习计划，每天一道题附答案，核对原文依据。限300字。",
             "穿透访问不存在的数据；击穿是热点键失效，大量请求并发回源[1]。\n第一天\n问：哪个数据不存在？答：穿透。\n第二天\n问：哪个是热点键？答：击穿。"),
            ("请纠错并出题。材料说一袋有3红2蓝，随机不放回抽2球。有人说两红概率是9/25。先指出错因，再出一道求一红一蓝概率的变式题，附答案并验算。限200字。",
             "不放回第二次分母是4。两红为3/10。一红一蓝？答：3/5，验算为2×3/5×2/4。"),
            ("先整理要点，再出两道判断题并核对答案。严格只用下列材料：甲班40人，参加围棋的18人，参加合唱的16人，两项都参加的6人。第一题考至少一项，第二题考都没参加的人数，写算式。限180字。",
             "至少一项28人？答：对，18+16-6=28。都没参加12人？答：对，40-28=12。"),
            ("结合我的 Redis 笔记，比较缓存击穿和缓存雪崩的触发条件，分别给出一个对策，再出一道情景判断题附答案，标明原文依据。限260字。",
             "触发条件\n缓存击穿：给一个 key 设置过期时间。\n缓存雪崩：很多键集中失效[1]。\n对策：分别用逻辑过期和随机 TTL[1]。\n判断题：大量键同时过期是雪崩？答：对[1]。\n\n部分说法无法确认，已略去。"),
            ("根据我的 MySQL 笔记，整理慢查询日志和 EXPLAIN 各解决什么问题，再出一道判断题并核对答案，区分笔记依据和通用补充。限240字。",
             "慢查询日志用于定位慢语句[1]。通用补充：EXPLAIN 看执行计划。判断题：二者用途相同？答：错。\n\n部分说法无法确认，已略去。"),
            ("严格只用下列材料：某商品原价200元，先打八折，再在折后价上减20元。整理计算步骤，再出一道判断题检查“相当于打六折”并给出理由。限150字。",
             "200×0.8-20=140。六折？答：错，140/200=0.7。"),
            ("只根据以下材料：A组12人平均80分，B组8人平均90分。请分析“全班平均85分”的错因，再出一道变式题，把两组人数对调后求平均分，附答案并验算。限180字。",
             "人数不同要加权，原平均84。交换后呢？答：86，验算为(8×80+12×90)/20。"),
            ("请结合我的 Redis 笔记，梳理 RDB 和 AOF 的记录内容及恢复差异，再做两天复习计划，每天15分钟、一道自测题附答案。笔记没写的标为通用补充。限300字。",
             "记录内容\n重启读取快照[1]。\nAOF：记录每次执行的命令，同一键会重复记录[1]。\n恢复差异\n优先用 AOF[1]。\nDay1（15 分钟）\n复习两种方式。\n自测：AOF 默认开启吗？答：否[1]。\n自测：两者同时开启优先用什么？答：AOF。\n\n部分说法无法确认，已略去。"),
            ("严格只用下列材料：甲车2小时走了120公里，乙车3小时走了150公里。比较平均速度，出两道判断题并核对答案，一题考谁更快，另一题考哪车耗油更少，无法确定就明确指出。限190字。",
             "甲60，乙50公里/时。甲快？答：对。谁耗油少？答：无法确定。"),
        ]
        for n, (q, old) in enumerate(cases, 1):
            with self.subTest(n=n):
                required = tasks(q, "study", check=True)
                if n <= 2:
                    self.assertFalse(required)
                else:
                    self.assertIn("quiz",required)
                out = complete_answer(q if required else "", old, references(q))
                if n == 7:
                    self.assertTrue(all(x in out for x in ("热点键","并发","回源","通用补充","逻辑过期","雪崩")))
                    self.assertNotIn("设置过期时间",out)
                elif n == 11:
                    self.assertTrue(all(x in out for x in ("写操作","重放","快照","Day2（15 分钟）","通用补充")))
                    self.assertNotIn("每次执行的命令",out)
                else:
                    self.assertEqual(out,old)
                self.assertNotIn("未能完整核实",out)
                self.assertLessEqual(out.count("[1]"),old.count("[1]"))

    def test_no_invented_content(self):
        q = "只根据我的笔记，梳理 RDB 与 AOF 的恢复区别，安排两天复习计划，每天一道题。"
        x = "Day1\n自测：能恢复吗？答：资料不足。"
        for question, rows in ((q,references(q)),(q[3:],())):
            out = complete_answer(question,x,rows)
            self.assertNotIn("重放",out)
            self.assertIn("第2天安排",out)
            self.assertNotIn("通用补充",out)
        self.assertIn("完整答案",complete_answer("出三道判断题并核对答案","判断题：甲？答：是。"))
        self.assertIn("完整答案",complete_answer("出两道判断题并核对答案","判断题：甲？答案：正确。"))
        self.assertEqual(complete_answer(q,"~~~\ncode\n~~~"),"~~~\ncode\n~~~")

    def test_rejected_day_keeps_only_label(self):
        for size in (1,5,100):
            c = Citations([],personal=True)
            c.team = True
            raw = "第二天：未授权的材料数字是99〔7|不应匹配的文本〕。\n自测：哪一天？答：今天。"
            out = "".join(c.feed(raw[i:i+size]) for i in range(0,len(raw),size)) + c.feed("",True)
            self.assertIn("第二天",out)
            self.assertNotIn("99",out)
            self.assertNotIn("[7]",out)
            self.assertFalse(c.anchors)

    async def test_same_final_and_stream_no_unchecked_deltas(self):
        from langchain_core.messages import SystemMessage, HumanMessage
        q = "比较缓存击穿的触发条件，再出一道判断题。"
        flawed = "缓存击穿：设置过期时间。\n判断题：热点键过期一定击穿吗？答：否。"
        async def chunks(messages):
            yield AIMessageChunk(content=flawed[:7])
            yield AIMessageChunk(content=flawed[7:], response_metadata={"finish_reason":"stop"})
        model = SimpleNamespace(astream=chunks,ainvoke=AsyncMock(return_value=AIMessage(
            content=flawed,response_metadata={"finish_reason":"stop"})))
        results = []
        for streaming,final in [(False,False),(True,False),(True,True)]:
            socket = SimpleNamespace(send_json=AsyncMock())
            ctx = Session(socket,None,model,streaming,model,{},check_goal=q,check_facts=references(q))
            state = await generate({"messages":[SystemMessage(content="规则"),HumanMessage(content=q)],"rounds":0},ctx,final=final)
            result = state["messages"][-1].text
            results.append(result)
            self.assertNotIn("设置过期时间",result)
            if streaming:
                self.assertEqual([m.args[0]["value"] for m in socket.send_json.call_args_list
                                  if m.args[0]["type"]=="delta"],[result])
        self.assertEqual(len(set(results)),1)

    async def test_end_to_end_preparation(self):
        import os
        from unittest.mock import patch
        from graph_service import specialize
        for suffix, title in [
            ("比较缓存击穿和缓存雪崩的触发条件，分别给出一个对策，再出一道情景判断题附答案，标明原文依据。","缓存回源与降载"),
            ("梳理 RDB 和 AOF 的记录内容及恢复差异，再做两天复习计划，每天15分钟、一道自测题附答案。","Redis 持久化")]:
            for prefix in ("结合","只根据"):
                q = prefix + "我的 Redis 笔记，" + suffix
                req = dict(owner=1,tools=[],messages=[dict(role="system",content="规则"),dict(role="user",content=q)])
                ctx = Session(AsyncMock(),None,None,False,AsyncMock(),req)
                with patch.dict(os.environ, NOTES_RAG_DEV="1"), patch("grounding.ground",
                        new_callable=AsyncMock,return_value=Citations([],personal=True)), patch(
                        "graph_service.collaborate",new_callable=AsyncMock,return_value=[]):
                    await specialize({"expert":"study"},SimpleNamespace(context=ctx))
                self.assertEqual(ctx.check_goal,q)
                self.assertEqual(any(row.startswith(title) for row in ctx.check_facts),prefix=="结合")
                self.assertFalse(ctx.allowed)
