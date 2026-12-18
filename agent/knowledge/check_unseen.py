"""Blind retrieval evaluation. Run on the isolated test server, single-owner JSON on stdin."""
import asyncio
from collections import Counter, defaultdict
from dataclasses import dataclass
from hashlib import sha256
import json
import re
import sys
from types import SimpleNamespace

import check_answer as old

# Only these public topic labels and the template indices may appear in the report.
TOPICS = """LangGraph MCP Agent RAG Skills Transformer 交叉验证 工具调用 子智能体 向量 模型 微调 提示词 检索 训练 分类 评估 推理 召回 上下文 注意力 线程池 分布式锁 缓存 索引 事务 幂等 重试 权限 日志 网络 认证 队列 堆栈 线程 刷新 回滚 延迟 过期 超时 回收 数据库 Redis MySQL Java TCP HTTP JVM Spring ThreadLocal Kafka HashMap ConcurrentHashMap AQS volatile synchronized InnoDB 单例 负载均衡 消息 中间件 反射 死锁 连接池 接口 异常 集群 进程 内存 序列化 防抖 跳表 并发 设计模式 策略模式 DNS 哈希 排序 二分 数组 链表 回溯 动态规划 二叉树 贪心 复杂度 哈希表 双指针 集合 循环 拷贝 SQL 线程安全 策略 容器 线程同步 资源 泛型 对象 事务隔离 事务传播 扩容 创建 响应 原子性 可见性 垃圾回收 多线程 请求 字符串 类加载 读写 路由 指针 算法 启动 序列 字段 映射 编码 协议 访问 分配 方法 参数 服务 类别 配置 部署 链路 数据结构 代理 校验 任务 文档 节点 大模型 检查 推送 用户 并行 设计 数据集 前端 后端 网络连接""".split()
FORMS = {
    "single": (
        "笔记《甲》里是怎么讲{t}的？给我原文依据。",
        "关于{t}，从我的笔记《甲》摘出有关的原句。",
        "帮我回顾笔记《甲》中提到的{t}，注明出处。",
    ),
    "pair": (
        "我在笔记《甲》和《乙》里都提到过{t}吗？分别列出处。",
        "请逐篇比较《甲》和《乙》两篇笔记里关于{t}的描述。",
        "笔记《甲》与《乙》里，{t}在各自的场景起什么作用？分开引用。",
    ),
    "follow": (
        "那后者提到的{t}是怎么说的？",
        "只看第一篇，帮我找一下{t}相关的原句。",
        "那第二篇中关于{t}的描述呢？",
    ),
    "amount": (
        "笔记《甲》中提到的{t}涉及什么数值？保留原来的单位。",
        "只按我的笔记《甲》，关于{t}的记录有哪些具体数字？",
    ),
    "limit": (
        "只依据笔记《甲》，{t}有哪些前提或限制？",
        "我的笔记《甲》是怎么限定{t}的适用范围的？",
    ),
}
SIZES = dict(single=18,pair=12,follow=10,amount=10,limit=10)


@dataclass
class Probe:
    i: int
    kind: str
    topic: str
    question: str
    targets: tuple
    prior: tuple
    occurrences: int


def freeze(notes, previous):
    """No index or production ranking inputs. Prefer ambiguous topics, new sentences and variety."""
    used = list(old.cases(notes))
    excluded = {n["id"] for c in used for n in c.notes+c.prior}
    excluded.update(n["id"] for c in previous for n in c.expected+c.prior)
    seen = {s for c in used for s in c.sentences}
    pool = defaultdict(list)
    patterns = {t:re.compile((r"(?<![A-Za-z])"+t+r"(?![A-Za-z])") if t.isascii() else t,re.I)
                for t in TOPICS}
    for n,s in old.corpus(notes):
        if n["id"] in excluded or not 16 <= len(s) <= 130 or s in seen:
            continue
        for t,p in patterns.items():
            if p.search(s):
                pool[t].append((n,s))
    counts = Counter((t,n["id"]) for t,items in pool.items() for n,_ in items)
    used_notes, used_terms = Counter(),Counter()
    start = {k:sum(list(SIZES.values())[:j]) for j,k in enumerate(SIZES)}
    selected = []
    for kind in ("amount","limit","pair","follow","single"):
        for j in range(SIZES[kind]):
            i = start[kind]+j+1
            def priority(row):
                t,n,s = row
                tie = sha256(f"blind-v1|{i}|{t}|{n['id']}|{s}".encode()).digest()
                return (used_terms[t],counts[t,n["id"]]<2,used_notes[n["id"]],
                        -min(8,counts[t,n["id"]]),tie)
            choices = []
            for t,rows in pool.items():
                for n,s in rows:
                    if s in seen:
                        continue
                    if kind == "amount" and not old.MEASURE.search(s):
                        continue
                    if kind == "limit" and not old.FLIP.search(s):
                        continue
                    choices.append((t,n,s))
            for t,a,s in sorted(choices,key=priority):
                other = None
                if kind in ("pair","follow"):
                    options = [(t,b,p) for b,p in pool[t] if a["id"]!=b["id"]
                               and p not in seen and p not in a["body"] and s not in b["body"]]
                    if not options:
                        continue
                    _,b,p = min(options,key=priority)
                    other = b,p
                break
            else:
                raise ValueError("insufficient material for fixed split")
            template = FORMS[kind][j%len(FORMS[kind])]
            question = template.format(t=t).replace("《甲》","《"+a["title"]+"》")
            targets, prior = ((a,s),),()
            if kind == "pair":
                targets += (other,)
                question = question.replace("《乙》","《"+other[0]["title"]+"》")
            if kind == "follow":
                prior = (a,other[0]) if "第一篇" in template else (other[0],a)
            for n,answer in targets:
                assert n["id"] not in excluded and answer in n["body"] and answer not in seen
                used_notes[n["id"]] += 1
                seen.add(answer)
            used_terms[t] += 1
            selected.append(Probe(i,kind,t,question,targets,prior,max(counts[t,n["id"]] for n,_ in targets)))
    assert len({c.question for c in selected}) == sum(SIZES.values())
    return sorted(selected,key=lambda c:c.i)


async def search(c, owner, raw, fixture, supervision, specialize, session):
    messages = [dict(role="system",content="离线验证")]
    if c.prior:
        messages.extend([dict(role="user",content="我之前的两篇笔记分别讲了什么？"),
                         dict(role="assistant",content="第一篇[1]，第二篇[2]。")])
    messages.append(dict(role="user",content=c.question))
    req = dict(owner=owner,messages=messages,priorNotes=[n["slug"] for n in c.prior],
               tools=[{"function":{"name":"list_notes"}}])
    queue = asyncio.Queue()
    fake = fixture(raw,queue)
    ctx = session(fake,queue,None,False,fake,req)
    runtime = SimpleNamespace(context=ctx)
    route = await supervision({},runtime)
    await specialize(route,runtime)
    prompt = messages[-1]["content"]
    rows = json.loads(prompt.splitlines()[1]) if prompt.startswith("【自动检索资料") else []
    expected = {n["slug"]:s for n,s in c.targets}
    assert all(str(i) in {str(k) for k in raw} for i in fake.registered)
    actual = {r["slug"] for r in rows}
    scope = bool(ctx.personal and ctx.personal.pinned and actual == set(expected))
    covered = {r["slug"] for r in rows if c.topic.casefold() in r["text"].casefold()}
    exact = {r["slug"] for r in rows if r["slug"] in expected and expected[r["slug"]] in r["text"]}
    links = 0
    if scope and exact == actual:
        for slug, sentence in expected.items():
            ref = next(r["source"] for r in rows if r["slug"]==slug)
            reply = ctx.citations.feed(sentence+old.citation(sentence,ref)+"。",True)
            links += int(sentence+"["+ref+"]" in reply)
    return (int(scope),int(scope and covered==actual),int(scope and exact==actual),
            int(links==len(expected)),sum(len(r["text"]) for r in rows))


async def run():
    # Import the existing no-network guard before the service or index.
    import check_personal as prior
    from graph_service import Session, supervise, specialize
    data = json.load(sys.stdin)
    assert data["database"]=="notes_test"
    notes = data["notes"]
    owner, = {n["owner_id"] for n in notes}
    raw = {n["id"]:json.dumps(n,ensure_ascii=False) for n in notes}
    assert owner>0 and len(raw)==len(notes)==len({n["slug"] for n in notes})
    cases = freeze(notes, prior.cases(notes))
    stamp = [(c.i,c.question,[(n["id"],s) for n,s in c.targets],[n["id"] for n in c.prior]) for c in cases]
    digest = sha256(json.dumps([stamp,sorted(raw.items())],sort_keys=True).encode()).hexdigest()
    print("signature",digest,flush=True)
    print("samples",len(cases),len({n["id"] for c in cases for n,s in c.targets}),
          sum(c.occurrences>1 for c in cases),flush=True)
    if "--seal" in sys.argv:
        return
    for c in cases:
        scores = await search(c,owner,raw,prior.Fixture,supervise,specialize,Session)
        print(c.i,c.kind,TOPICS.index(c.topic),*scores,flush=True)


if __name__ == "__main__":
    try:
        if not __debug__:
            raise RuntimeError("requires checks")
        asyncio.run(run())
    except Exception as error:
        print("failed",type(error).__name__)
        raise SystemExit(1)
