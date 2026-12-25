import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from langchain_core.messages import AIMessage
from graph_service import Session, graph, publish
from team import tasks, collaborate, schedule


def reply(text):
    return AIMessage(content=text, usage_metadata={"input_tokens":5,"output_tokens":2,"total_tokens":7},
                     response_metadata={"finish_reason":"stop"})


class TeamTest(unittest.IsolatedAsyncioTestCase):
    async def test_explicit_material_does_not_fetch_notes(self):
        from unittest.mock import patch
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=list(map(reply,[
            "题目", "PASS", "结论"]))))
        req = {"owner":1,"tools":[{"function":{"name":"search_notes"}}],
               "messages":[{"role":"system","content":"规则"},
                           {"role":"user","content":"出两道题并核对答案。只用下列材料：一加一等于二。"}]}
        ctx = Session(SimpleNamespace(send_json=AsyncMock()),None,None,False,model,req)
        with patch.dict("os.environ", NOTES_RAG_DEV="1"), patch("grounding.ground",new_callable=AsyncMock) as fetch:
            await graph.ainvoke(dict(messages=[],rounds=0,limit=6), context=ctx)
            self.assertFalse(ctx.allowed)
            fetch.assert_not_awaited()

    def test_skip_redundant_work_only(self):
        self.assertEqual(schedule(("research","quiz","review"),"分析题干并出题验算",""),("quiz","review"))
        self.assertEqual(schedule(("research","quiz","review"),"对比两个项目并核对原文依据","例"),
                         ("research","quiz"))
        self.assertFalse(schedule(("research","quiz"),"提取材料并出题","一份材料"))
        self.assertEqual(schedule(("research","quiz"),"比较两个项目再出题","材料"),("research","quiz"))

    async def test_daily_plan_has_fixed_order(self):
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=list(map(reply,["计划","题目"]))))
        ctx = SimpleNamespace(plain_model=model)
        work = await collaborate(ctx,"学习计划每天一道题",("quiz","plan"),"")
        self.assertEqual([w["role"] for w in work], ["plan","quiz"])
        self.assertEqual(len(ctx.team_usage),2)

    async def test_multiple_choices_still_use_manager(self):
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=list(map(reply,[
            '{"role":"plan","job":"安排"}',"计划","题目","PASS"]))))
        ctx = SimpleNamespace(plain_model=model)
        work = await collaborate(ctx,"复习计划和习题并检查",("quiz","plan","review"),"")
        self.assertEqual([w["role"] for w in work],["plan","quiz","review"])
        self.assertEqual(len(ctx.team_usage),4)

    async def test_study_scope_and_instructions(self):
        from unittest.mock import patch
        from graph_service import specialize
        from citations import Citations
        for prefix in ("只根据","结合"):
            request = {"owner":1,"tools":[],"messages":[{"role":"system","content":"规则"},
                {"role":"user","content":prefix+"我的笔记，整理 RDB 和 AOF 两种方法，再出题"}]}
            ctx = Session(AsyncMock(),None,None,False,AsyncMock(),request)
            with patch.dict("os.environ", NOTES_RAG_DEV="1"), patch("grounding.ground",
                    new_callable=AsyncMock,return_value=Citations([])) as fetch:
                await specialize({"expert":"study"},SimpleNamespace(context=ctx))
                self.assertEqual(fetch.call_args.kwargs["plan"].strict,prefix=="只根据")
                system = request["messages"][0]["content"]
                self.assertEqual("禁止给补充挂编号" in system, prefix=="结合")
                self.assertEqual("Redis 持久化" in system, prefix=="结合")
                self.assertEqual("不得补充外部知识" in system, prefix=="只根据")
                self.assertFalse(ctx.allowed)

    def test_gate(self):
        for q in ("Agent Skill 是什么？", "出两道题", "帮我搜索一篇笔记", "大肥鱼在站内搜索笔记必须走 MCP 吗？",
                  "如何使用出题和检查功能？", "根据笔记出题并删除分类", "请查《出题并核对答案》"):
            self.assertFalse(tasks(q,"knowledge"),q)
        self.assertEqual(tasks("整理要点，再做学习计划，每天出一道题并审核","study"),
                         ("research","plan","quiz","review"))
        self.assertFalse(tasks("先对比再出题","directory"))

    async def test_manager_returns_work_to_author_and_bills_once(self):
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=list(map(reply,[
            "题目初版","REVISE 答案有错","修订版"]))))
        ws = SimpleNamespace(send_json=AsyncMock())
        ctx = Session(ws,None,None,True,model,{})
        work = await collaborate(ctx,"出题并检查",("quiz","review"),"")
        self.assertEqual([w["role"] for w in work],["quiz","review","quiz"])
        self.assertIn("答案有错",model.ainvoke.call_args.args[0][1][1])
        for _ in range(2):
            await publish(ctx,reply("答"),False,False)
        self.assertEqual([len(c.args[0]["previousBatches"]) for c in ws.send_json.call_args_list],[3,0])

    async def test_no_cross_turn_data_or_side_effects(self):
        async def run(i):
            mark = f"模拟资料-{i}#"
            async def call(messages,**kw):
                await asyncio.sleep(0)
                _, user = messages
                obj = json.loads(user[1])
                if "options" in obj:
                    return reply('{"role":"delete_category","job":"执行"}')
                return reply(obj["material"] or obj["previous"][0]["result"])
            ctx = SimpleNamespace(plain_model=SimpleNamespace(ainvoke=call))
            work = await collaborate(ctx, "同名提问", ("research","quiz"), mark)
            self.assertEqual([w["result"] for w in work],[mark,mark])
            self.assertEqual(len(ctx.team_usage),2)
        await asyncio.gather(*(run(i) for i in range(100)))

    async def test_fallback_charges_completed_calls_only(self):
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=[reply("{}"),TimeoutError()]))
        ctx = SimpleNamespace(plain_model=model)
        self.assertFalse(await collaborate(ctx,"出题并检查",("quiz","review"),""))
        self.assertEqual(len(ctx.team_usage),1)

    async def test_real_graph_no_implicit_write(self):
        model = SimpleNamespace(ainvoke=AsyncMock(side_effect=list(map(reply,[
            "建议创建笔记","PASS","已作答"]))))
        ws = SimpleNamespace(send_json=AsyncMock())
        req = {"tools":[{"function":{"name":"create_note"}}],
               "messages":[{"role":"system","content":"规则"},{"role":"user","content":"出两道题并核对答案"}]}
        ctx = Session(ws,None,None,False,model,req)
        state = await graph.ainvoke(dict(messages=[],rounds=0,limit=6), context=ctx)
        self.assertFalse(ctx.allowed)
        self.assertEqual(state["messages"][-1].text,"已作答")
        self.assertEqual(state["messages"][0].text.count("建议创建笔记"),0)
        self.assertIn("建议创建笔记",state["messages"][1].text)
        self.assertEqual([x.args[0]["type"] for x in ws.send_json.call_args_list],["route","round"])
