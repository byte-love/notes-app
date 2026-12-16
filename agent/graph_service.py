"""One authenticated, loopback-only WebSocket per Java chat request."""
import asyncio
import hmac
import json
import logging
import os
import re
from dataclasses import dataclass
from typing import TypedDict

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from langchain.messages import AIMessage, ToolMessage
from langchain_core.messages import convert_to_messages, message_chunk_to_message
from langchain_deepseek import ChatDeepSeek
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from openai import APIStatusError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
BASE = "https://api.deepseek.com"
MODELS = {"deepseek-flash", "deepseek-v4-pro"}


class DeepSeekChat(ChatDeepSeek):
    # The pinned adapter reads reasoning_content but drops it on tool follow-ups.
    def _get_request_payload(self, input_, **kwargs):
        payload = super()._get_request_payload(input_, **kwargs)
        messages = self._convert_input(input_).to_messages()
        for src, dst in zip(messages, payload["messages"], strict=True):
            if isinstance(src, AIMessage) and src.tool_calls:
                if "reasoning_content" in src.additional_kwargs:
                    dst["reasoning_content"] = src.additional_kwargs["reasoning_content"]
                dst["content"] = dst["content"] or ""
        return payload


class State(TypedDict):
    messages: list
    rounds: int
    limit: int


@dataclass
class Session:
    socket: WebSocket
    incoming: asyncio.Queue
    model: object
    streaming: bool
    citations: object = None


async def completion(state: State, runtime: Runtime[Session]):
    ctx = runtime.context
    messages = state["messages"]
    async with asyncio.timeout(120):
        if ctx.streaming:
            chunks = []
            thinking = False
            async for chunk in ctx.model.astream(messages):
                if not thinking and chunk.additional_kwargs.get("reasoning_content"):
                    await ctx.socket.send_json({"type": "status", "value": "正在思考…"})
                    thinking = True
                text = ctx.citations.feed(chunk.text) if ctx.citations and chunk.text else chunk.text
                if text:
                    await ctx.socket.send_json({"type": "delta", "value": text})
                chunks.append(chunk)
                if len(chunks) == 128:
                    chunks = [chunks[0] + chunks[1:]]
            if not chunks:
                raise ValueError("empty stream")
            total = chunks[0] + chunks[1:]
            answer = message_chunk_to_message(total)
            if ctx.citations:
                tail = ctx.citations.feed("", final=True)
                if tail:
                    await ctx.socket.send_json({"type": "delta", "value": tail})
        else:
            answer = await ctx.model.ainvoke(messages)
            if ctx.citations and answer.text:
                answer = answer.model_copy(update={"content": ctx.citations.feed(answer.text, final=True)})

    finish = answer.response_metadata.get("finish_reason")
    if not finish or answer.invalid_tool_calls or bool(answer.tool_calls) != (finish == "tool_calls"):
        raise ValueError("incomplete completion")
    # Never dispatch a partially parsed JSON object as a write-capable tool.
    calls = answer.tool_calls
    if calls:
        if not all(c["id"] and c["name"] for c in calls) or len({c["id"] for c in calls}) != len(calls):
            raise ValueError("invalid tool calls")
        if ctx.streaming:
            for item, call in zip(total.tool_call_chunks, calls, strict=True):
                if json.loads(item["args"] or "{}") != call["args"]:
                    raise ValueError("incomplete tool")
    usage = answer.usage_metadata
    await ctx.socket.send_json({
        "type": "round", "text": answer.text if not ctx.streaming else "",
        "usage": None if not usage else {
            "prompt_tokens": usage["input_tokens"], "completion_tokens": usage["output_tokens"],
            "total_tokens": usage["total_tokens"],
        },
    })
    return {"messages": messages + [answer], "rounds": state["rounds"] + 1}


async def tools(state: State, runtime: Runtime[Session]):
    ctx = runtime.context
    calls = [{"id": c["id"], "function": {"name": c["name"], "arguments": json.dumps(c["args"], ensure_ascii=False)}}
             for c in state["messages"][-1].tool_calls]
    # Keep parallel calls in one batch. Java owns the search scope and all mutations.
    await ctx.socket.send_json({"type": "tools", "calls": calls})
    results = await asyncio.wait_for(ctx.incoming.get(), timeout=120)
    if [c["id"] for c in calls] != [m["tool_call_id"] for m in results]:
        raise ValueError("mismatched tool results")
    if ctx.citations:
        ctx.citations.include_tools(results)
    added = [ToolMessage(content=m["content"], tool_call_id=m["tool_call_id"]) for m in results]
    return {"messages": state["messages"] + added}


def route(state: State):
    return "tools" if state["messages"][-1].tool_calls else END


def after_tools(state: State):
    return "model" if state["rounds"] < state["limit"] else END


builder = StateGraph(State, context_schema=Session)
builder.add_node("model", completion)
builder.add_node("tools", tools)
builder.add_edge(START, "model")
builder.add_conditional_edges("model", route, ["tools", END])
builder.add_conditional_edges("tools", after_tools, ["model", END])
graph = builder.compile()  # No checkpoint store, tracing or shared conversation state.


async def run_turn(ws: WebSocket, request: dict, incoming: asyncio.Queue):
    if request["model"] not in MODELS or not 1 <= request["limit"] <= 6:
        raise ValueError("unexpected request")
    model = DeepSeekChat(model=request["model"], api_key=request.pop("key"), base_url=BASE,
                         max_retries=0, timeout=60, stream_usage=True)
    try:
        citations = None
        if request.get("owner", 0) > 0 and os.environ.get("NOTES_RAG_DEV") == "1":
            from grounding import ground
            citations = await ground(ws, incoming, request, model)
        ctx = Session(ws, incoming, model.bind_tools(request["tools"], tool_choice="auto"), request["stream"], citations)
        state = {"messages": convert_to_messages(request["messages"]), "rounds": 0, "limit": request["limit"]}
        await graph.ainvoke(state, context=ctx)
        if citations:
            logging.getLogger("uvicorn.error").info("Evidence ocr=%d cited=%d rejected=%d",
                                                    len(citations.images), citations.image_cited, citations.rejected)
        await ws.send_json({"type": "done"})
    finally:
        await model.root_async_client.close()
        model.root_client.close()


async def receive(ws, incoming):
    while True:
        incoming.put_nowait(await ws.receive_json())


async def serve(ws):
    request = await asyncio.wait_for(ws.receive_json(), timeout=10)
    incoming = asyncio.Queue(maxsize=1)
    # Cancel an in-flight model stream if the Java caller disconnects.
    tasks = [asyncio.create_task(receive(ws, incoming)),
             asyncio.create_task(run_turn(ws, request, incoming))]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


@app.get("/health")
async def health():
    return {"ready": len(os.environ.get("NOTES_GRAPH_SECRET", "")) >= 32}


@app.websocket("/chat")
async def chat(ws: WebSocket):
    token = os.environ.get("NOTES_GRAPH_SECRET", "").encode()
    nonce = ws.headers.get("x-turn", "")
    proof = ws.headers.get("x-proof", "").encode()
    if (len(token) < 32 or not re.fullmatch("[a-f0-9]{32}", nonce)
            or not hmac.compare_digest(proof, hmac.digest(token, ("java:" + nonce).encode(), "sha256").hex().encode())):
        await ws.close(code=1008)
        return
    await ws.accept()
    try:
        await ws.send_json({"type": "ready", "proof": hmac.digest(token, ("graph:" + nonce).encode(), "sha256").hex()})
        await serve(ws)
    except WebSocketDisconnect:
        return
    except Exception as error:
        # Do not put prompts, credentials, upstream responses or tool arguments in logs.
        status = error.status_code if isinstance(error, APIStatusError) else 0
        try:
            await ws.send_json({"type": "error", "status": status})
        except (RuntimeError, WebSocketDisconnect, OSError):
            return
    try:
        await ws.close()
    except (RuntimeError, WebSocketDisconnect, OSError):
        pass
