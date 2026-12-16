"""Structure-aware source passages. All offsets are Unicode character offsets in a section."""
import json
import re
from image_text import REF

HEADING = re.compile(r"^ {0,3}(#{1,6})\s+(.+)")
FENCE = re.compile(r"^ {0,3}(\x60{3,}|~{3,})")
VIDEO = re.compile(r"\[(\d{1,3}:\d\d(?::\d\d)?)\]\((https://(?:www\.)?bilibili\.com/video/[\w/?=&.-]+)\)")
SIZE, OVERLAP, PARENT = 352, 48, 1500


def markdown(body):
    headings, lines = [], []
    fence = video = None

    def section():
        meta = {"source": "body", "heading": " / ".join(t for _, t in headings)}
        if video:
            meta.update(time=video[1], video=video[2])
        return meta, "".join(lines).strip()

    for line in body.splitlines(keepends=True):
        if fence:
            lines.append(line)
            if re.fullmatch(r" {0,3}" + fence[0] + "{%d,}" % len(fence) + r"\s*", line):
                fence = None
            continue
        marker = FENCE.match(line)
        if marker:
            fence = marker[1]
        heading = HEADING.match(line)
        timestamp = VIDEO.search(line) if not marker else None
        if heading or timestamp:
            if lines:
                yield section()
            lines = []
            if heading:
                level = len(heading[1])
                headings = [(n, h) for n, h in headings if n < level]
                headings.append((level, heading[2].strip()))
            video = timestamp
        lines.append(line)
    if lines:
        yield section()


def readable(value):
    if isinstance(value, list):
        return "\n".join(map(readable, value))
    if isinstance(value, dict):
        return "\n".join(f"{k} {readable(v)}" for k, v in value.items() if v)
    return str(value) if value is not None else ""


def sections(note):
    for meta, text in markdown(note["body"]):
        yield meta, text
        for path in REF.findall(text):
            image = note.get("_images", {}).get(path)
            if image:
                yield dict(meta, source="ocr", image=path, digest=image["digest"]), image["text"]
    if note["study_sheet"]:
        sheet = json.loads(note["study_sheet"])
        for i, q in enumerate(sheet["questions"], 1):
            number = str(q.get("number") or i)
            fields = ("topic", "stem", "options", "steps", "answer", "concepts", "studentWork", "review")
            yield ({"source": "question", "heading": "第" + number + "题", "question": i,
                    "number": number, "page": q.get("sourcePage")},
                   "\n".join(readable(q[k]) for k in fields if q.get(k)))
    doc = note["doc"] or {}
    for key in ("title", "subtitle", "short", "category", "role", "period", "stack",
                "problem", "action", "result", "docs", "notes"):
        if doc.get(key):
            yield {"source": "project", "heading": key}, readable(doc[key])
    for a in note["annotations"]:
        yield {"source": "annotation", "heading": "注释", "annotation": a["id"]}, (
            (a["quote"] or "") + "\n" + a["body"])


def windows(text, offsets):
    """Prefer paragraph/sentence breaks, preserving overlap even on unbroken lines."""
    n = len(offsets)
    start = 0
    while start < n:
        stop = min(n, start + SIZE)
        if stop < n:
            for i in range(stop, start + 255, -1):
                if re.search(r"[。！？；\n]", text[offsets[i-1][0]:offsets[i][0]]):
                    stop = i
                    break
        left = 0 if start == 0 else offsets[start][0]
        right = len(text) if stop == n else offsets[stop][0]
        parent_start = max(0, min(left - (PARENT - right + left) // 2, len(text) - PARENT))
        parent_end = max(right, parent_start + PARENT)
        yield left, right, text[parent_start:parent_end]
        if stop == n:
            return
        start = stop - OVERLAP


def passages(note, tokenize):
    props = {k: note[k] for k in ("title", "slug", "kind", "category_id", "parent_id",
                                   "tags", "labels", "domain", "visibility", "updated_at", "summary")}
    found = False
    for index, (meta, text) in enumerate(sections(note)):
        text = text.strip()
        if not text:
            continue
        found = True
        for left, right, context in windows(text, tokenize(text).offsets):
            yield (dict(props, **meta, section=index, start=left, end=right),
                   text[left:right], context)
    if not found:
        text = note["summary"] or note["title"]
        for left, right, context in windows(text, tokenize(text).offsets):
            yield dict(props, source="summary", heading="", start=left, end=right), text[left:right], context
