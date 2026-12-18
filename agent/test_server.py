"""Local integration fixture. It runs in a separate process, never on the deployed path."""
import json
import os
import socket
import sys
from pathlib import Path

import uvicorn
from fastapi import Request, Response
from fastapi.responses import StreamingResponse

import graph_service as service
sys.path.append(str(Path(__file__).resolve().parent / "knowledge"))


@service.app.post("/chat/completions")
async def fixture(req: Request):
    data = await req.json()
    messages = data["messages"]
    if messages[0]["content"].startswith("只做意图分类"):
        question = messages[1]["content"].split("当前问题\n")[-1].strip()
        assert question in ("blank", "stillblank", "markup")
        assert req.headers["authorization"] == "Bearer fixture-" + question
        return dict(id="classification", object="chat.completion", model=data["model"], created=1,
                    choices=[dict(index=0, message={"role":"assistant","content":"knowledge"}, finish_reason="stop")],
                    usage=dict(prompt_tokens=10, completion_tokens=1, total_tokens=11))
    if req.headers["authorization"] in ("Bearer fixture-review", "Bearer fixture-review-pro", "Bearer fixture-skip"):
        if not data.get("tools"):
            assert data["model"] == "deepseek-flash"
            assert json.loads(messages[1]["content"])["draft"] == {"1":"这个结论一定会在运行时成立。"}
            assert data["response_format"] == {"type": "json_object"}
            correction = json.dumps({"facts":{"1":["?"]},"checks":{"1":"scope"},"edits":{"1":"这个结论通常会在运行时成立。"}})
            return dict(id="review", object="chat.completion", model=data["model"], created=1,
                        choices=[dict(index=0, message={"role":"assistant","content":correction}, finish_reason="stop")],
                        usage=dict(prompt_tokens=25, completion_tokens=10, total_tokens=35))
        prompt = req.headers["authorization"].split("fixture-")[1]
    else:
        prompt = messages[1]["content"].split("【本轮问题】")[-1].strip()
    prompt = prompt.removeprefix("创建笔记 ").removeprefix("修改笔记 ").removeprefix("原文 ")
    assert req.headers["authorization"] == "Bearer fixture-" + prompt
    assert data["model"] == ("deepseek-v4-pro" if prompt.endswith("pro") else "deepseek-flash")
    final = not data.get("tools")
    if final:
        assert "tool_choice" not in data and "直接" in messages[0]["content"]
        assert prompt in ("limit", "blank", "stillblank", "markup")
        assert all(m["role"] != "tool" and "tool_calls" not in m for m in messages)
        if prompt == "limit":
            rows = json.loads(messages[-1]["content"].splitlines()[1])
            assert len(rows) == 12 and rows[-1]["返回内容"] == "result-call11"
            assert rows[-1]["查询词"] == "测试" and rows[-1]["序号"] == 12
    else:
        assert data["tool_choice"] == "auto" and data["tools"][0]["function"]["name"] == "search_notes"
    if prompt == "error":
        return Response(status_code=401, content='{"error":{"message":"test"}}')
    prev = [m for m in messages if m["role"] == "tool"]
    if prev:
        for m in messages[2:]:
            if m["role"] == "assistant":
                assert m["reasoning_content"] == "fixture-only"
            elif prompt != "controller":
                assert m["content"] == "result-" + m["tool_call_id"]
    if prompt == "controller":
        assert "测试资料" in messages[1]["content"]
        if prev:
            assert "测试资料" in json.loads(prev[0]["content"])["results"][0]["excerpt"]
            assert "测试资料" in json.loads(prev[1]["content"])["body"]
        if len(prev) == 3:
            assert json.loads(prev[-1]["content"])["action"] == "update"
            assert "proposal_id" not in json.loads(prev[-1]["content"])
    tools = []
    if final:
        assert not prev
    elif prompt not in ("anchor", "review", "review-pro", "skip", "plain", "plain-pro", "blank", "stillblank", "markup") and (not prev or prompt == "limit"):
        tools = ["search_notes", "read_note"]
    elif len(prev) == 2:
        tools = ["update_note" if prompt == "controller" else "create_note"]
    params = {"query": "测试"}
    if prompt == "controller":
        params.update(slug="fixture", body="新草稿")
    calls = [{"id": "call" + str(i + len(prev)), "type": "function",
              "function": {"name": name, "arguments": json.dumps(params, ensure_ascii=False)}}
             for i, name in enumerate(tools)]
    finish = "tool_calls" if calls else "stop"
    usage = dict(prompt_tokens=10, completion_tokens=5, total_tokens=15)
    common = dict(id="fixture", model=data["model"], created=1)
    empty = prompt == "stillblank" or (prompt in ("blank", "markup") and not final)
    if not data.get("stream"):
        msg = {"role": "assistant", "content": "" if calls or empty else "回答" + prompt,
               "reasoning_content": "fixture-only", "tool_calls": calls}
        if prompt.startswith("review"):
            msg["content"] = "这个结论一定会在运行时成立。"
        if prompt == "anchor":
            msg["content"] = "依据〔1|测试资料〕〔2|无权引用〕。"
        if prompt == "markup" and final:
            msg["content"] = "<｜｜DSML｜｜ calls>do not show"
        return dict(**common, object="chat.completion", usage=usage,
                    choices=[dict(index=0, message=msg, finish_reason=finish)])

    assert data["stream_options"]["include_usage"]

    async def chunks():
        def frame(delta, end=None):
            choice = dict(index=0, delta=delta, finish_reason=end)
            event = dict(**common, object="chat.completion.chunk", choices=[choice])
            return "data: " + json.dumps(event) + "\n\n"
        yield frame({"role": "assistant", "reasoning_content": "fixture-only"})
        for i, call in enumerate(calls):
            fn = call["function"]
            args = fn["arguments"]
            yield frame({"tool_calls": [dict(index=i, id=call["id"], type="function",
                                             function=dict(name=fn["name"], arguments=args[:5]))]})
            if prompt != "invalid":
                yield frame({"tool_calls": [dict(index=i, function=dict(arguments=args[5:]))]})
        if prompt.startswith("review"):
            yield frame({"content":"这个结论一定会在运行时成立。"})
        elif prompt == "anchor":
            yield frame({"content":"依据〔1|测试"})
            yield frame({"content":"资料〕〔2|无权引用〕。"})
        elif not calls and not empty:
            yield frame({"content": "回答"})
            yield frame({"content": prompt})
        yield frame({}, finish)
        yield "data: " + json.dumps(dict(**common, object="chat.completion.chunk", choices=[], usage=usage)) + "\n\n"
        yield "data: [DONE]\n\n"
    return StreamingResponse(chunks(), media_type="text/event-stream")


if __name__ == "__main__":
    assert os.environ["NOTES_GRAPH_SECRET"]
    os.environ.pop("NOTES_RAG_DEV", None)
    # A stale deployment setting must never select Pro for review.
    os.environ["NOTES_REVIEW_PRO_OWNER"] = "92"
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    service.BASE = f"http://127.0.0.1:{port}"
    server = uvicorn.Server(uvicorn.Config(service.app, access_log=False, log_level="warning", ws="websockets-sansio"))
    async def ready():
        Path(sys.argv[1]).write_text(str(port))
    service.app.router.on_startup.append(ready)
    server.run(sockets=[sock])
