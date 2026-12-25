"""Turn-local extraction and conservative checks for personal note answers. No model or I/O."""
from dataclasses import dataclass
from decimal import Decimal
import re
import unicodedata

from ranking import terms

# Keep the original sentence and scope together. These are hints, not a second source.
SCENES = {
    "生产": ("正式环境", "生产环境", "线上环境", "线上配置", "线上", "生产库", "生产部署"),
    "压测": ("压测环境", "压力测试", "压测"),
    "预发": ("预发布环境", "预发环境", "预发布"),
    "测试": ("测试环境", "测试库", "测试站"),
    "开发": ("开发环境", "开发库", "开发站"),
    "本地": ("本地环境", "本机环境", "本地调试"),
    "训练": ("训练阶段", "训练时", "训练集"),
    "推理": ("推理阶段", "推理时"),
    "验证": ("验证集",),
    "实验": ("实验环境", "实验组", "模拟环境"),
}
CONDITION = re.compile(r"(?:仅当|如果|除非|只要|只有|假设|当|仅在|前提是|在)[^，。；！？\n]{2,36}?(?:时|下|后|之前|之后|才|(?=[，,]))")
UNCERTAIN = re.compile(r"待定|尚未|还未|未确定|未明确|不确定|没(?:有)?说明|未记录|有待|未知|未确认|待确认|暂未|未设置")
GENERAL = re.compile(r"一般知识|通用知识|个人推测|推测|假设|建议值|举例|例如|比如|假如|示例|假定|不代表|不等于|可能是")
DISCLAIM = re.compile(r"无法确认|无法判断|无法确定|不能确定|未提及|未说明|没有说明|未给出|没(?:有)?写明|没有记录|无法从|不能据此|不支持.{0,6}说法|并非|不是|有误|错误|不成立|不一定|不应理解")
COMMON = re.compile(r"(?:多篇|[两二]篇|各篇|所有(?:笔记|记录|资料)|两份(?:记录|笔记|资料)|二者|两者).{0,6}(?:均|都|一致|共同|同样)|共同(?:认为|指出|结论)")
OFFICIAL = re.compile(r"(?:官方|公开资料|通用知识|通用规则|行业标准|外部资料)(?:文档|资料|也|明确|中|已经|同样|可|已)*(?:表明|说|证实|认为|指出|确认|要求|规定|证明|建议|保证|支持)")
PERSONAL = re.compile(r"(?:笔记|文中|原文|项目|记录|资料|我们|实际|当时|我的).{0,12}(?:设为|配(?:置)?为|启用|写[明的]|用了|使用|就是|采用|确定|明确|规定|必须|表示|记录|配置|设定|设置|部署|上线)")
BOUND = {
    "至多": ("至多","最多","不超过","不高于","不大于","上限为","最高为","<="),
    "至少": ("至少","不低于","不小于","下限为","最低为",">="),
    "大于": ("大于","高于","超过",">"),
    "小于": ("小于","低于","不足","<"),
    "约": ("大约","约为","约","接近"),
}
LIMITS = {word:kind for kind,words in BOUND.items() for word in words}
BOUNDARY = "|".join(sorted(map(re.escape,LIMITS),key=len,reverse=True))
VALUE = re.compile(r"(?:("+BOUNDARY+r")\s*(?:重试|重复|执行|允许|等待|保留|返回|支持|使用|设置为|设置|达到|并发|发送|延迟|持续|限制为|为)?\s*)?(?<![\d.])([+-]?\d+(?:\.\d+)?)\s*"
                   r"(毫秒|微秒|秒钟?|分钟|小时|天|次|%|ms|[tgmk]i?b|个|轮|层|条|字节|位|台|万次|页|倍|人|并发|连接|线程|tokens?)(?![a-z])")
UNITS = {"ms": "毫秒", "秒钟": "秒", "tokens":"token"}
# Preserve different kinds of modality. A necessary condition is not sufficient.
MODAL = {
    "否定": ("不能","不会","不可以","无法","不支持","没有","不允许","禁止","不可","未开启","未启用","不是"),
    "免除": ("无需","无须","不用","不需要","不必","不要求"),
    "必要": ("需要","必须","务必","应当","要求"),
    "可选": ("允许","可以","建议","可选","能够"),
    "或然": ("通常","可能","一般","有时","往往","多数","有可能","大多","也许","不一定"),
    "肯定": ("会","能","支持","是","开启","启用","有"),
    "绝对": ("始终","一定","必然","必定","永远","一律","总是","无条件","任何情况","绝对"),
    "必要条件": ("只有","仅当"),
    "充分条件": ("只要","一旦"),
    "默认": ("默认",),
}
MODES = {word:kind for kind,words in MODAL.items() for word in words}
MODIFIER = re.compile("|".join(sorted(MODES,key=len,reverse=True)))
MARK = re.compile(r"〔[0-9]+[|｜:：][^\n〕]*〕|\[\d{1,3}\]")
SENTENCE = re.compile(r"[。！？；\n]")
CLOSE = re.compile(r"^(?:[-*•>]\s*|\d+[.、]\s*)")
IGNORED = {"关于","说法","记录","笔记","我的","原文","项目","内容","明确","说明","这个","我们","实际","根据","资料","写明","原句"}


def normalize(s):
    s = unicodedata.normalize("NFKC",s).casefold()
    return s.replace("≤","<=").replace("≥",">=").replace("≠","!=")


def clean(s):
    return re.sub(r"[^\w+%<>!=.-]+", "", normalize(s))


def scenes(s):
    return {name for name, hints in SCENES.items() if any(hint in s for hint in hints)}


@dataclass(frozen=True)
class Measure:
    bound: str
    value: Decimal
    unit: str


def measures(s):
    return [Measure(LIMITS.get(m[1],""),Decimal(m[2]),UNITS.get(m[3],m[3]))
            for m in VALUE.finditer(normalize(s)) if len(m[2]) <= 20]


def extract(text, query, limit=1):
    """Short verbatim hints only, selected after authorisation, never for logging."""
    focus = set(terms(query[:320])) - IGNORED
    one_char = len(query) == 1 and not query.isascii()
    ranked = []
    for raw in SENTENCE.split(text[:12000]):
        s = CLOSE.sub("",raw.strip())
        if not 6 <= len(s) <= 180 or s.startswith(("#","![","~~~","```")) or "://" in s:
            continue
        relevant = int(query in s) if one_char else len(focus & set(terms(s)))
        if focus and not relevant:
            continue
        qualifiers = [m[0] for m in MODIFIER.finditer(s) if len(m[0]) >= 2]
        qualifiers.extend(m[0] for m in UNCERTAIN.finditer(s))
        scopes = [hint for hints in SCENES.values() for hint in hints if hint in s]
        scopes.extend(m[0] for m in CONDITION.finditer(s))
        measured = list(VALUE.finditer(normalize(s)))
        values = [m[0].strip() for m in measured]
        qualifiers.extend(m[1] for m in measured if m[1])
        hint = {"原句": s}
        for key, group in (("适用范围",scopes),("限定词",qualifiers),("量值",values)):
            if group:
                hint[key] = list(dict.fromkeys(group))[:3]
        score = 4 * relevant + len(hint) + int(len(s) < 100)
        ranked.append((score,hint))
    return [hint for _,hint in sorted(ranked,key=lambda p:-p[0])[:limit]]


def _changed_mode(claim, source):
    # Look for a substitution in the same predicate, not two unrelated modal
    # words elsewhere in an excerpt. Limit the work on long pasted text.
    alternatives = list(MODIFIER.finditer(claim))
    for m in MODIFIER.finditer(source[:500]):
        before = source[max(0,m.start()-6):m.start()]
        after = source[m.end():m.end()+8]
        if len(before+after) < 4 or before+m[0]+after in claim:
            continue
        for alt in alternatives:
            if m[0] == alt[0]:
                continue
            # Truncated extracts may omit a list number or introductory clause.
            # Require a shared predicate on both available sides of the edit.
            left = min(len(before),alt.start())
            right = min(len(after),len(claim)-alt.end())
            if left+right < 4 or (left and before[-left:] != claim[alt.start()-left:alt.start()]):
                continue
            if after[:right] != claim[alt.end():alt.end()+right]:
                continue
            new = MODES[alt[0]]
            old = MODES[m[0]]
            if new == old:
                continue
            if new in {"必要条件","充分条件"} or old in {"必要条件","充分条件"}:
                return True
            if {new,old} & {"否定","免除"} and not {new,old} <= {"否定","免除"}:
                return True
            if (old in {"或然","可选","默认"} and new in {"绝对","必要"}
                    or old == "必要" and new == "可选"):
                return True
    return False


def _lost_qualifier(claim, source):
    # Guard a copied conclusion whose conditional prefix was dropped entirely.
    # A reformulated premise is acceptable when it retains the subject.
    first = re.match(r"(?:如果|只有|仅在|当|在)(.{2,36}?)(?:时|后|下|才)?[，,](.{5,})",source)
    if not first or clean(first[2]) not in clean(claim):
        return False
    subject = set(terms(first[1])) - IGNORED
    return bool(subject and subject.isdisjoint(terms(claim)))


def _quantities(claim, source):
    ours, theirs = measures(claim), measures(source)
    if not ours:
        return ""
    for value in ours:
        if value in theirs:
            # Two correct numbers can still be assigned to the wrong fields.
            if len(theirs) > 1:
                for field in ("读取超时","写入超时","连接超时","请求超时","等待时间","有效期","重试次数","过期时间"):
                    if field not in claim or field not in source:
                        continue
                    left = re.split(r"[，,；;。]",claim.split(field,1)[1])[0]
                    right = re.split(r"[，,；;。]",source.split(field,1)[1])[0]
                    candidates = measures(right)
                    if candidates and measures(left)[:1] == [value] and value not in candidates:
                        return "value"
            continue
        # Allow known exact conversions even when a different field uses the same unit.
        factors = {"毫秒":1, "秒":1000, "分钟":60000, "小时":3600000, "天":86400000}
        if value.unit in factors and any(v.unit in factors and value.bound == v.bound
                and value.value*factors[value.unit] == v.value*factors[v.unit] for v in theirs):
            continue
        return "value"
    return ""


def _reversed(claim, source):
    for link in ("导致","引起","造成","依赖于"):
        if source.count(link) == claim.count(link) == 1:
            left, right = source.split(link)
            a,b = claim.split(link)
            if min(len(left),len(right)) >= 2 and right in a and left in b and left != right:
                return True
    return False


def _issue(claim, line):
    a, b = clean(claim), clean(line)
    if not b:
        return "unsupported"
    if not a or a == b:
        return ""
    if len(b) >= 6 and a.endswith(b) and a[:-len(b)] in {
            "笔记写的是","原文","文中提到","原文写道","记录为","笔记中","原文是"}:
        return ""
    # An environment anywhere else in a paragraph cannot establish where a
    # particular measured value was used.
    target, origin = scenes(claim), scenes(line)
    if target and not target <= origin and (origin or PERSONAL.search(claim) or measures(claim)):
        return "scope"
    if (origin and not target and measures(claim) and PERSONAL.search(claim)
            and not GENERAL.search(claim) and not DISCLAIM.search(claim)):
        return "scope"
    if len(origin) > 1 and len(target) == 1:
        pieces = re.split(r"[，,；;。]",line)
        related = [part for part in pieces if scenes(part) & target]
        if related:
            line = "，".join(related)
    if UNCERTAIN.search(line) and not UNCERTAIN.search(claim) and (target or PERSONAL.search(claim)):
        return "scope"
    if _lost_qualifier(claim,line) or _changed_mode(a,b) or _reversed(a,b):
        return "condition"
    if a in b and len(a) >= 4:
        # A truncated suffix can turn “不能删除数据” into “能删除数据”.
        if re.search(r"(?:不|无|没|非)"+re.escape(a), b):
            return "condition"
        if not measures(claim):
            return ""
    if re.search(r"一定|必定|必然|总是|无条件|永远|始终|任何情况|都能",a) and not re.search(
            r"一定|必定|必然|总是|无条件|永远|始终|任何情况|都能",b):
        if CONDITION.search(line) or re.search(r"默认|通常|可能|有时|一般|仅|除非|前提|建议|只在",b):
            return "condition"
    if not re.search(r"不是|并非|而非|假设|举例|不等于|不能说|未必|有误", claim):
        error = _quantities(claim,line)
        if error:
            return error
    return ""


def _nearest(words, lines):
    # An ambiguous four-character quote can appear under different subjects.
    # Do not let an unrelated occurrence cancel a direct contradiction.
    if len(lines) < 2:
        return lines
    wanted = set(terms(words)) - IGNORED
    scores = [len(wanted & set(terms(s))) for s in lines]
    best = max(scores)
    return [s for s,n in zip(lines,scores) if n == best]


ABSENCE = re.compile(r"(?:没有|未曾?|没|不曾?|从未)(?:使用|用到|用过|采用|接入|引入|实现|集成|部署|涉及|支持|启用|上线|配置|依赖|包含|用)")
TECH_TARGET = re.compile(r"\s*([A-Za-z][\w.+-]+(?:\s*[/／、]\s*[A-Za-z][\w.+-]+)*)", re.ASCII)
EXCLUSIVE = re.compile(r"(?:不是|而非|并非|非|纯|仅用|只用|只采用|只有)\s*"
                       r"[A-Za-z][\w.+-]{1,35}(?:\s*[/／、]\s*[A-Za-z][\w.+-]{1,35})*"
                       r"|(?:只有|仅有)(?:前|后|第)[一二两三四五六七八九十\d]+(?:个|项|篇)", re.ASCII)


def unsupported_absence(words, support):
    """An ordinary implementation detail is not proof that an alternative is absent."""
    if GENERAL.search(words) or re.search(r"不能|不代表|不等于|无法|不意味着|不确定|不宜|没法", words):
        return False
    if re.search(r"(?:笔记|资料).{0,8}(?:没有|未)(?:记录|提到|提及).{0,4}任何项目", words):
        return True
    # Formatting in a heading must not hide a claim from the same check as body text.
    words = re.sub(r"[*`]|__", "", words)
    lines = [line for _, group in support for line in group]
    for claim in EXCLUSIVE.finditer(words):
        if (claim[0].startswith(("不是","并非","而非"))
                and not re.search(r"项目|架构|系统|框架|技术栈|平台|本站|实现|使用|智能体|^#|^[-*]?\s*(?:不是|并非)|[/／]", words)):
            continue
        if not any(clean(claim[0]) in clean(line) for line in lines):
            return True
    if not ABSENCE.search(words):
        return False
    if not re.search(r"项目|本站|系统|助手|智能体|网站|平台|[A-Za-z]{2,}",words):
        return False
    for match in ABSENCE.finditer(words):
        target = TECH_TARGET.match(words, match.end())
        if target:
            # The negation has to apply to this target, not a different
            # framework mentioned in the same sentence.
            if not any(clean(match[0] + target[1]) in clean(line) for line in lines):
                return True
        elif match[0].startswith("不") or match[0].endswith(("依赖", "包含")):
            continue
        elif not any(ABSENCE.search(line) for line in lines):
            return True
    return False


def problem(clause, support, rejected, strict):
    """Reject a contradicted clause before release. Returns a reason code only.

    Each support entry is one validated source and the nearby sentences for
    that quote. A copied phrase can match multiple sentences in one note.
    """
    words = MARK.sub("",clause).strip(" \n。；")
    if (not words or words.endswith(("？","?")) or words.startswith(("~~~","```"))
            or not re.search(r"[\u4e00-\u9fffA-Za-z]",words)):
        return ""
    if unsupported_absence(words, support):
        return "unsupported"
    if DISCLAIM.match(words):
        return ""
    if not support:
        if rejected and len(clean(words)) >= 5:
            return "source"
        if not GENERAL.search(words) and not DISCLAIM.search(words):
            if (strict or PERSONAL.search(words)) and measures(words):
                return "unsupported"
            if PERSONAL.search(words) and scenes(words) and not UNCERTAIN.search(words):
                return "unsupported"
        return ""
    if OFFICIAL.search(words) and not re.search(r"笔记中引用|笔记(?:写道|声称|认为|提到)", words):
        return "attribution"
    support = [(ref, _nearest(words, lines)) for ref, lines in support]
    if COMMON.search(words):
        if len({ref for ref,_ in support}) < 2:
            return "source"
        # A shared conclusion needs support from each side independently.
        for _, lines in support:
            if lines and all(_issue(words,s) for s in lines):
                return "conflict"
    errors = [_issue(words,s) for _,lines in support for s in lines]
    return errors[0] if errors and all(errors) else ""


# Only used for an explicitly scoped note that has already passed live checks.
# Answering a short query in a long note can require evidence from several
# sections, even when the highest ranked passages all mention the same topic.
REQUEST_TERMS = IGNORED | set("引用 相关 有关 问题 分别 比较 对比 摘出 一下 总结 "
                              "依据 描述 条件 参数 具体 场景 前提 限制 做法 内容".split())
BREAK = re.compile(r"(?<=[。！？；])")
NUMERIC_QUERY = re.compile(r"数值|数字|参数|量化|单位|多少|阈值|上限|下限|次数|时长|期限|指标")
CONDITIONAL_QUERY = re.compile(r"限[制定]|前提|条件|适用|例外|场景|何时|情况下|对吗")


SENSITIVE = re.compile(r"(?:access[_-]?key|api[_-]?key|secret|password|token|私钥|密码)\s*[=:：]|"
                       r"-----BEGIN|\bBearer\s+|\bsk-[a-z0-9_-]{12,}", re.I)


def _body_sentences(body):
    fence = None
    for line in body.splitlines():
        line = line.strip()
        if line.startswith(("```","~~~")):
            if not fence:
                fence = line[:3]
            elif line.startswith(fence):
                fence = None
            continue
        if (not fence and line.startswith(("#","![","<!--","|"))) or SENSITIVE.search(line):
            continue
        # Technical constraints often live in a comment or a code example.
        # Keep the physical line intact and label it separately from prose.
        parts = [line] if fence else BREAK.split(line)
        for part in parts:
            part = part.strip()
            if 5 <= len(part) <= 320 and not re.search(r"!\[|://|<[^>]*>",part):
                yield part, bool(fence)


# A role question can score incidental words ("作用", "各自") above the
# subject. Only take a self-contained subject followed by a generic predicate.
ROLE_SUBJECT = re.compile(
    r"(?:(?:请)?(?:按|对比|比较|只看)?(?:我的)?(?:笔记)?\s*(?:与|和|、)?\s*"
    r"(?:两篇笔记|两篇|笔记)?(?:里|中|回答)?[,;:]\s*)?"
    r"([a-z][a-z0-9.#+_/-]{0,47}|[\u3400-\u9fff]{2,16}?)\s*"
    r"(?:在(?:各自|不同|两篇|各篇)(?:的)?(?:场景|笔记|环境)?(?:中|下|里)?\s*)?"
    r"(?:分别|各自|都)?(?:起什么作用|有什么作用|有何作用|负责什么|用来做什么|"
    r"有哪些用途|有什么用途|扮演什么角色|承担什么职责)\s*[?,;。!]?\s*"
    r"(?:请?(?:分开|分别|逐篇)?(?:引用|给出|列出|注明)(?:各自的)?(?:依据|出处|原文)?[。!]?)?"
)


def _literal_match(phrase):
    if phrase.isascii():
        token = re.compile(r"(?<![a-z0-9])"+re.escape(phrase)+r"(?![a-z0-9])")
        return lambda text: bool(token.search(text))
    return lambda text: phrase in text


def extra_sentences(body, query, question, covered, budget, *, named_comparison=False):
    """Find disjoint literal sentences. Never pull in a neighbouring note or rewrite a quote."""
    phrase = normalize(query.strip())
    if not phrase or budget < 5 or phrase in REQUEST_TERMS:
        return []
    literal = len(phrase) <= 48 and phrase in normalize(body)
    subject = ROLE_SUBJECT.fullmatch(phrase) if not literal else None
    if literal:
        match = _literal_match(phrase)
    elif subject:
        # Generic request terms such as 参数 can be the explicit subject here.
        # Keep ignoring the framing words used to refer to a note or source.
        topic = subject[1]
        if topic in IGNORED or topic in {"引用", "依据", "各自", "分别", "它们"}:
            return []
        match = _literal_match(topic)
        # A verified, explicitly named comparison can prove the exact subject
        # in this note's safe body lines even if the first excerpts missed it.
        # Keep the excerpt gate for inferred scopes and follow-ups.
        if not named_comparison and not any(match(normalize(text)) for text in covered):
            return []
    else:
        # For a conversational question, require overlap with the question AND
        # already selected evidence. Do not scan for uncorroborated new topics.
        wanted = set(terms(query)) - REQUEST_TERMS
        wanted.intersection_update(terms("\n".join(covered)))
        if not wanted:
            return []
        match = lambda text: len(wanted.intersection(terms(text)))
    numbers = NUMERIC_QUERY.search(question)
    conditions = CONDITIONAL_QUERY.search(question)
    best = 0
    seen, ranked = set(), []
    for pos,(line,code) in enumerate(_body_sentences(body)):
        text = normalize(line)
        score = int(match(text))
        if not score:
            continue
        best = max(best,score)
        if text in seen or any(line.rstrip("。！？；") in existing for existing in covered):
            continue
        seen.add(text)
        priority = int(bool(numbers and VALUE.search(text))) + int(bool(
            conditions and (CONDITION.search(text) or UNCERTAIN.search(text)
                            or any(len(m[0]) > 1 for m in MODIFIER.finditer(text)))))
        ranked.append((-score,-priority,pos,line,code))
    chosen = []
    for score,_,pos,line,code in sorted(ranked):
        if -score < best or len(chosen) >= 24:
            break
        size = len(line) + (1 if chosen else 0)
        if size <= budget:
            chosen.append((pos,line,code))
            budget -= size
    return [(line,code) for _,line,code in sorted(chosen)]
