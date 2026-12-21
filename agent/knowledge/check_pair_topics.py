"""Repeatable, offline check of second-pass sentence selection, using a local lesson Markdown file."""
import argparse
from collections import defaultdict
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path
import re

from check_answer import citation, corpus

TOPICS = """Agent MCP RAG LangGraph LangChain Python Java Redis SSE Skills API GPU JSON HTTP SQL
向量 检索 召回 上下文 提示词 记忆 状态 工具调用 排序 代码 文档 模型 工作流 规划 评估 分块
并发 权限 任务 训练 微调 推理 接口 参数 智能体 缓存 重试 反馈 消息 路由 数据库""".split()
FORMS = (
    "我的笔记《甲》和《乙》中，{t} 分别负责什么？请给出各自的依据。",
    "对比笔记《甲》和《乙》，{t}在两篇中分别用来做什么？",
    "请按笔记《甲》与《乙》回答，{t} 在不同场景下有哪些用途？",
    "笔记《甲》和《乙》里关于{t}的描述有什么不同？",
)


def freeze(text, excluded=()):
    chapters = re.split(r"^### [0-9]+\s+", text, flags=re.M)[1:]
    notes = [dict(id=i, title=f"章节{i}", body=body.partition("\n")[2], study_sheet=None)
             for i, body in enumerate(chapters, 1)]
    pool = defaultdict(lambda: defaultdict(list))
    patterns = {t: re.compile(r"(?<![a-z0-9])"+re.escape(t)+r"(?![a-z0-9])" if t.isascii()
                              else re.escape(t), re.I) for t in TOPICS}
    for note, sentence in corpus(notes):
        if note["body"] in excluded:
            continue
        for topic, pattern in patterns.items():
            lines = pool[topic][note["id"]]
            if pattern.search(sentence) and sentence not in lines:
                lines.append(sentence)
    # Require a known initial hit and a different later target on each side.
    # Select before loading any production code. Never print the course material.
    pairs = []
    for topic in TOPICS:
        eligible = [idx for idx, lines in pool[topic].items() if len(lines) >= 2
                    and lines[-1] not in lines[0]]
        for a,b in combinations(eligible, 2):
            tie = sha256(f"topics-v1|{topic}|{a}|{b}".encode()).digest()
            pairs.append((tie, topic, a, b))
    used, targets, cases = set(), set(), []
    for _,topic,a,b in sorted(pairs):
        sides = [pool[topic][i] for i in (a,b)]
        if topic in used or any(s[-1] in targets for s in sides) or sides[0][-1] == sides[1][-1]:
            continue
        used.add(topic)
        targets.update(s[-1] for s in sides)
        question = FORMS[len(cases) % len(FORMS)].format(t=topic)
        cases.append((question,topic,[(notes[i-1]["body"],s[0],s[-1]) for i,s in zip((a,b),sides)]))
    if not cases:
        raise ValueError("no eligible pairs")
    return cases


def score(question, topic, sides):
    from personal_notes import scope
    from note_facts import extra_sentences
    from citations import Citations
    plan = scope([dict(role="user",content=question)])
    assert plan.titles == ("甲","乙")
    rows, exact, off_topic = [], 0, 0
    for ref,(body, initial, target) in enumerate(sides, 1):
        selected = extra_sentences(body,plan.query,question,[initial],1200)
        lines = [s for s,code in selected if not code]
        assert len(selected) <= 24 and len("\n".join(s for s,_ in selected)) <= 1200
        assert all(s in body for s,_ in selected)
        rows.append(dict(source=str(ref),text="\n".join(lines),separate=True))
        exact += int(any(target in s for s in lines))
        off_topic += sum(topic.casefold() not in s.casefold() for s in lines)
    links = Citations(rows, personal=True)
    cited = crossed = shared = 0
    for ref,(_,_,target) in enumerate(sides,1):
        tag = citation(target,ref)
        reply = links.feed(target+tag+"。",True)
        if target+f"[{ref}]" not in reply:
            continue
        cited += 1
        # Shared phrases cannot distinguish two sources. Use a fresh validator
        # for swapped references so a rejection cannot affect the next case.
        span = tag.split("|",1)[1][:-1]
        other = 3-ref
        if span in rows[other-1]["text"]:
            shared += 1
        else:
            crossed += bool(Citations(rows,personal=True).citation(str(other),span))
    return [int(exact==2), int(exact==2 and cited==2), off_topic,
            sum(len(r["text"]) for r in rows), cited-shared, crossed, shared]


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("requires checks")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--seal", action="store_true")
    parser.add_argument("--holdout", action="store_true", help="exclude all chapters used by the first set")
    args = parser.parse_args()
    text = args.file.read_text(encoding="utf-8")
    cases = freeze(text)
    if args.holdout:
        used = {body for _,_,sides in cases for body,_,_ in sides}
        seen = {target for _,_,sides in cases for _,_,target in sides}
        cases = freeze(text, used)
        assert all(body not in used and target not in seen for _,_,sides in cases for body,_,target in sides)
    print("signature", sha256(json.dumps(cases).encode()).hexdigest(), "pairs", len(cases))
    if not args.seal:
        for i,item in enumerate(cases,1):
            print(i, *score(*item))
