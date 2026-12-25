"""Resolve a note question inside this request, never from process-wide conversation state."""
from dataclasses import dataclass
import re

TITLE = re.compile(r"《([^《》\n]{1,160})》")
PERSONAL = re.compile(r"我的笔记|我(?:在|的|之前|以前|记录|写过|记过|做的|们).{0,10}(?:项目|笔记|写|记|配置)|"
                      r"笔记|项目(?:里|中|当时)|这个项目|原文|资料里|这篇|文中|本项目")
STRICT = re.compile(r"(?:仅|只|完全)(?:能|限|允许|可)?(?:按|据|依据|根据|参考|用|看|从|以|结合).{0,15}(?:材料|笔记|原文|资料|这篇|文中|项目|上文|《)|不要.{0,6}(?:外部|推测|猜|扩展|补充)")
MULTI = re.compile(r"多篇|几篇|两篇|跨篇|一共|分别|综合|对比|比较|异同|共同点|区别|各自|汇总|不同笔记")
REFERENCE = re.compile(r"^(?:请|那|再|那么|继续|刚才|上面|刚刚|接着|你说的|关于|按|根据|对比|比较|详细讲讲|展开说说|解释一下|只看|只按|说说|在|从|\s|[，,])*(?:这篇|那篇|前者|后者|[这那]几篇|[这那]两篇|第一篇|第二篇|第[三四五六七八九十\d]+篇|它们?|这[些个]|该篇|上(?:一)?篇|上面|上次|上一条|刚才的|刚才提到|前面)|^(?:那|继续|再说说|再讲讲|接着讲|展开讲|详细讲讲|为什么呢|具体呢|还有呢|依据呢|原文呢|出处呢|有什么依据|怎么做的|为什么这样|能举个例子)")
ORDINAL = re.compile(r"第([一二三四五六七八九十\d]+)篇|前者|后者")
RESET = re.compile(r"换个|换一|新问题|另一个问题|重新搜|重新查|所有笔记|全部笔记|不(?:要|用|参考|看|查).{0,5}笔记|一般来说|通常情况下|通用知识|不考虑上文")
EXCLUDE = re.compile(r"^(?:>|文件 |【)|知识广场|技术广场|联网|上网|不要?(?:搜索|查|用|参考)笔记")
CHECK = re.compile(r"核实|核对|验证|查证|正确吗|对吗|对不对|合理|是否正确|有错|有没有错|准确吗|靠谱吗|分析利弊|评价|改进建议")
ABOUT = re.compile(r"(?:关于|围绕|针对|提到了?|有没有|涉及|对于|(?<!针)对(?!比))((?![吗呢么的了呀啊])[\u4e00-\u9fff]|[^《》，。？?、\n]{2,42}?)(?:的(?:说法|记录|描述|理解|做法|处理|依据|原话|笔记|分析|区别|看法)|[？?]|$)")


@dataclass(frozen=True)
class Scope:
    query: str
    titles: tuple = ()
    slugs: tuple = ()
    strict: bool = False
    multiple: bool = False
    follow: bool = False
    unresolved: bool = False
    checking: bool = False

    @property
    def pinned(self):
        return bool(self.titles or self.slugs or self.unresolved)

    @property
    def frameworks(self):
        if not re.search(r"项目|框架|技术栈|架构|智能体", self.query):
            return ()
        return tuple(name for name in ("LangChain","LangGraph","Spring AI")
                     if re.search(r"(?<![a-z0-9_])" + name.replace(" ",r"\s*") + r"(?![a-z0-9_])",
                                  self.query, re.I))

    def instructions(self):
        text = ("按个人笔记回答。仅把本轮已授权且能直接支持结论的段落当作笔记依据。"
                "先说原文有记录的事实，保留原文中的条件、单位、否定和不确定性。逐项就近引用。"
                "问题中的假设、历史回复和旧编号均不能证明事实。未找到或没有说明的内容要明确说未能确认，"
                "不推断没有这篇笔记，也不编造原因、参数或项目经历。"
                "多项目回答优先使用项目名小标题和短段落，除非用户要求表格。记录使用了某个框架不能证明只用了它，也不能排除其他技术。"
                "标题只写项目名称。按项目逐一列出有依据的框架，不用‘只有前两个’或‘不是某框架’排除其余项目。每个事实用独立完整句，避免分号。"
                "没提及的框架写‘现有材料未说明是否使用’，不从检索的几篇推断所有项目。分开项目实做、课程示例、计划和已上线功能。"
                "区分主管分流到一个角色、固定流程节点和独立智能体之间移交控制权。"
                "问协作方式时，优先核对原文中的入口、分工与状态传递。项目摘要没有细节时按需用 read_note 补读已授权的对应项目。"
                "先核对版本、时间和环境，历史问题按对应时期回答。updatedAt 是编辑时间，不能单凭它推断上线时间。"
                "相互矛盾的记录注明时期或范围。只保留有依据的要点，缺项末尾统一说明一次。")
        if self.frameworks:
            text += ("本轮逐个项目核对用户点名的框架（" + "、".join(self.frameworks) +
                     "）。同一项目的多篇笔记合起来看，不要把另一个项目的结论挪过来。"
                     "先逐项交代是否使用、各自负责什么，再说明角色分流或交接。"
                     "原文只出现名称时不臆测用途。不要因另一个项目已介绍过同一框架而省略这一项。")
        if self.pinned:
            text += "只在指定篇目内回答；缺失的篇目说明缺失，不用其他文档代替。"
        if self.follow:
            text += "追问延续上轮主题。所指篇目已按上轮引用顺序解析，使用本轮新编号。"
        if self.multiple:
            text += ("逐篇概括各自依据并分别标注来源，再归纳共识与差异。矛盾之处并列说明，"
                     "一篇独有的事实不能写成共同结论。只找到一篇就不要假装完成了对比。")
        if self.strict:
            return text + "用户限定仅据原文。禁止推断、外部知识或建议，不够就直说。"
        if self.checking:
            text += "把笔记的说法与核实结论分别说明，公开资料不能证明项目实际设置。"
        return text + "如确实需要推测或通用补充，另起段落明确写出是推测或通用知识，不标为笔记出处。"


def _history(messages):
    # A short chain of adjacent user/assistant pairs only. Never use model text as a query.
    for j in range(len(messages)-3, max(-1, len(messages)-9), -2):
        previous = messages[j]
        if previous.get("role") != "user" or messages[j+1].get("role") != "assistant":
            break
        text = previous.get("content")
        if (not isinstance(text, str) or len(text) > 512 or EXCLUDE.search(TITLE.sub(" ",text))
                or text.startswith("我给助手取的昵称") or RESET.search(text)):
            break
        yield text
        if TITLE.search(text) or not REFERENCE.search(text):
            break


def scope(messages, prior=()):
    text = messages[-1].get("content")
    if not isinstance(text, str) or len(text) > 512 or EXCLUDE.search(TITLE.sub(" ",text)):
        return None
    text = text.strip()
    titles = tuple(dict.fromkeys(t.strip() for t in TITLE.findall(text) if t.strip()))
    explicit = bool(PERSONAL.search(TITLE.sub(" ",text)) or STRICT.search(text))
    prior = tuple(prior) if isinstance(prior, (list, tuple)) and len(prior) <= 6 else ()
    general_usage = not explicit and re.search(r"(?:平时|平常|通常|一般|日常).{0,8}说的", text)
    previous = [] if titles or general_usage or RESET.search(text) or not REFERENCE.search(text) else list(_history(messages))
    follow = bool(previous and (prior or PERSONAL.search(previous[-1]) or TITLE.search(previous[-1])))
    if not follow and not explicit and not (titles and re.search(r"笔记|文中|原文|我写|我的|这篇|对比|这两篇|》(?:中|里|这篇)",text)):
        return None
    strict = bool(STRICT.search(TITLE.sub("《》",text)))
    slugs = ()
    unresolved = False
    if follow:
        strict |= any(STRICT.search(t) for t in previous)
        slugs = prior
        if not slugs:
            titles = tuple(TITLE.findall(previous[-1]))
        ordinal = ORDINAL.search(text)
        if ordinal:
            raw = ordinal[1]
            n = (1 if ordinal[0] == "前者" else 2 if ordinal[0] == "后者" else
                 int(raw) if raw.isdecimal() else "一二三四五六七八九十".find(raw) + 1)
            if not 0 < n <= len(slugs or titles):
                unresolved = True
                titles = slugs = ()
            elif slugs:
                slugs = (slugs[n-1],)
            else:
                titles = (titles[n-1],)
    if len(titles) > 6:
        unresolved = True
    clean = TITLE.sub(" ", text).strip()
    about = ABOUT.search(clean)
    query = about[1].strip() if about else clean
    if "项目" in clean and re.search(r"[？?].+|[，,].*(?:怎么|如何|是否|有没有)",clean):
        # Preserve the technology names and follow-up clauses in compound questions.
        query = clean
    if follow and not about:
        # Carry the subject, never the previous answer or a title, into a vague
        # follow-up. In particular "为什么这样做" alone has no retrieval terms.
        antecedent = TITLE.sub(" ",previous[-1]).strip()
        topic = ABOUT.search(antecedent)
        query = (topic[1] if topic else antecedent[:160]) + " " + query
    multi = len(titles or slugs) > 1 or bool(MULTI.search(text))
    return Scope(query[:320] or text[:160], titles, slugs, strict, multi, follow,
                 unresolved, bool(CHECK.search(clean)) and not strict)
