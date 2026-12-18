"""Validate citation anchors against the actual turn's excerpts before emitting links."""
import json
import re
import unicodedata


def compact(text):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())


def literal(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"\s+", "", text).replace("≤", "<=").replace("≥", ">=").replace("≠", "!=")


def literal_pattern(quote):
    # For numeric or comparative anchor text, punctuation can reverse a claim.
    text = literal(quote)
    if not re.search(r"[\d<>=!%+]", text):
        return None
    left = r"(?<![\d.+-])" if text[0].isdigit() else ""
    right = r"(?!\d|\.\d|%)" if text[-1].isdigit() else ""
    return re.compile(left + re.escape(text) + right)


def locator(phrase):
    # Navigation hint only. Never expose the quoted words in the URL or grant
    # access based on this value. Keep in sync with assistant.js.
    chars = unicodedata.normalize("NFKC", phrase).lower()
    chars = [c for c in chars if c.isalnum() or c in "<>!=+%.-"]
    if not 4 <= len(chars) <= 32:
        return None
    a, b = 2166136261, 5381
    for c in chars:
        a = ((a ^ ord(c)) * 16777619) & 0xffffffff
        b = ((b * 33) ^ ord(c)) & 0xffffffff
    return f"{len(chars)}-{a:08x}{b:08x}"


QUANTITY = re.compile(r"(?<![\d.])([+-]?\d+(?:\.\d+)?)(毫秒|秒钟?|分钟|小时|天|次|%|ms\b|[gmk]b\b)")


def conflict(clause, quote):
    # Reject only a direct, single measured value contradicted by the quote.
    # A comparison, negated claim or list can legitimately contain both values.
    stated = QUANTITY.findall(literal(clause))
    original = QUANTITY.findall(literal(quote))
    if len(stated) != 1 or len(original) != 1 or re.search(r"不|没|而非|误|对比|相比|假设|[?？]",clause):
        return False
    return stated[0][1] == original[0][1] and float(stated[0][0]) != float(original[0][0])


class Citations:
    def __init__(self, evidence, *, brief=False, personal=False):
        self.brief = brief
        self.personal = personal
        self.slugs = {row["slug"] for row in evidence if row.get("slug")}
        self.anchors = {}
        self.pending = ""
        self.contradicted = False
        self.texts = {}
        # Literal matching can ignore punctuation. Factual review must retain
        # operators and scope, and see the actual passage the citation matched.
        self.originals = {}
        self.matched = {}
        self.web = set()
        self.images = set()
        self.image_cited = False
        self.rejected = 0
        for row in evidence:
            # A bare heading or Markdown image URL cannot verify a claim.
            text = re.sub(r"(?m)^#{1,6} .*|!\[.*?\]\(.*?\)", "", row["text"])
            self.add(row["source"], text)
            if row.get("image"):
                self.images.add((str(row["source"]), compact(text)))
        self.buffer = ""
        self.previous = ""
        self.last_ref = ""

    def add(self, ref, text):
        if text:
            key = compact(text)
            self.texts.setdefault(str(ref), []).append(key)
            self.originals.setdefault((str(ref), key), []).append(text)

    def include_tools(self, results):
        for result in results:
            body = json.loads(result["content"])
            if not isinstance(body, dict):
                continue
            rows = body.get("results")
            for row in [body, *(rows if isinstance(rows, list) else [])]:
                if not isinstance(row, dict) or not isinstance(row.get("source"), dict):
                    continue
                source = row["source"]
                if not re.fullmatch(r"[1-9]\d{0,2}", str(source.get("id", ""))):
                    continue
                if source.get("url"):
                    self.web.add(source["id"])
                if source.get("path"):
                    for field in ("body", "excerpt", "projectDetails", "annotations"):
                        value = row.get(field)
                        if isinstance(value, str):
                            self.add(source["id"], value)

    def citation(self, ref, quote):
        if ref in self.web:
            return "[" + ref + "]"
        texts = self.texts.get(ref, ())
        if quote is not None:
            key = compact(quote)
            matches = [text for text in texts if 4 <= len(key) <= 32 and key in text]
            pattern = literal_pattern(quote)
        else:
            # Some models use the old [n] format. Require a shared literal phrase.
            clause = re.split(r"[。！？\n]", self.previous.rstrip(" 。！？\n"))[-1]
            words = compact(clause[-128:])
            matches = [text for text in texts if any(words[i:i+5] in text for i in range(len(words)-4))]
            key = next((words[i:i+5] for i in range(len(words)-5, -1, -1)
                        if any(words[i:i+5] in text for text in matches)), "")
            pattern = None
        if pattern:
            matches = [m for m in matches if any(pattern.search(literal(s)) for s in self.originals[ref, m])]
        if matches:
            if self.personal and quote and conflict(re.split(r"[。！？\n]",self.previous)[-1],quote):
                self.rejected += 1
                self.contradicted = True
                return ""
            anchor = locator(quote or key)
            if anchor and not all((ref, text) in self.images for text in matches):
                self.anchors.setdefault(ref, anchor)
            selected = self.matched.setdefault(ref, [])
            for match in matches:
                if len(selected) >= 2:
                    break
                for raw in self.originals[(ref, match)]:
                    if pattern and not pattern.search(literal(raw)):
                        continue
                    # A compact match may come late in a long paragraph. Map it
                    # back to the original character offsets without stripping signs.
                    start = 0
                    if len(raw) > 500:
                        # If the same words occur with opposite signs, locate the
                        # verified occurrence, not the first punctuation-free hit.
                        target = pattern.search(literal(raw)).start() if pattern else max(0, match.find(key))
                        normalize = literal if pattern else compact
                        offsets = [pos for pos, char in enumerate(raw) for _ in normalize(char)]
                        if offsets:
                            start = min(len(raw)-500, max(0, offsets[min(target,len(offsets)-1)]-220))
                    snippet = raw[start:start+500]
                    if snippet not in selected:
                        selected.append(snippet)
                    if len(selected) >= 2:
                        break
            self.image_cited |= all((ref, text) in self.images for text in matches)
            return "[" + ref + "]"
        self.rejected += 1
        return ""

    def feed(self, chunk, final=False):
        if not self.personal:
            return self._feed(chunk, final)
        # Keep at most one short sentence pending so a contradictory quantity
        # is never streamed to the browser before its source can be checked.
        self.pending += chunk
        out = []
        while self.pending:
            boundary = re.search(r"[。！？\n]", self.pending)
            if not boundary and not final and len(self.pending) < 768:
                break
            end = boundary.end() if boundary else len(self.pending)
            part, self.pending = self.pending[:end], self.pending[end:]
            self.contradicted = False
            verified = self._feed(part, final and not self.pending)
            if self.contradicted:
                verified = "这处数值与引用的原文不一致，暂时无法确认。" + ("\n" if part.endswith("\n") else "")
            out.append(verified)
        if final and self.buffer:
            out.append(self._feed("", True))
        return "".join(out)

    def _feed(self, chunk, final=False):
        self.buffer += chunk
        out = []
        while self.buffer:
            start = re.search(r"[〔\[]", self.buffer)
            if not start:
                self.last_ref = ""
                out.append(self.buffer)
                self.previous = (self.previous + self.buffer)[-200:]
                self.buffer = ""
                break
            prefix = self.buffer[:start.start()]
            if prefix:
                self.last_ref = ""
            out.append(prefix)
            self.previous = (self.previous + prefix)[-200:]
            self.buffer = self.buffer[start.start():]
            marker = self.buffer[0]
            end = self.buffer.find("〕" if marker == "〔" else "]")
            if end < 0 and not final and len(self.buffer) < 80 and "\n" not in self.buffer:
                break
            body = self.buffer[1:end]
            # Accept colon-style CJK references through the same quote verifier.
            # Never interpret Python slices such as [1:10] as references.
            if marker == "〔":
                body = re.sub(r"^([1-9]\d{0,2})[:：]", r"\1|", body)
            match = re.fullmatch(r"([1-9]\d{0,2})(?:[|｜]([^\n]*))?", body) if end > 0 else None
            # Preserve ordinary array accesses and code blocks.
            literal = marker == "[" and (self.previous.endswith(("]", ")")) or
                      re.search(r"[A-Za-z0-9_]$", self.previous) or self.previous.count("~~~") % 2
                      or self.previous.count("\x60") % 2)
            # A brief answer can accidentally quote an unnumbered public hint.
            # Discard only an empty-ID marker, never invent a note link.
            if (self.brief and marker == "〔" and end > 0
                    and re.fullmatch(r"\s*[|｜][^\n]{0,64}", body)
                    and not self.previous.count("\x60") % 2):
                self.rejected += 1
                self.buffer = self.buffer[end+1:]
                continue
            if match and not literal:
                link = self.citation(*match.groups())
                if link and link != self.last_ref:
                    out.append(link)
                    self.last_ref = link
                self.buffer = self.buffer[end+1:]
            else:
                self.last_ref = ""
                self.previous = (self.previous + marker)[-200:]
                out.append(marker)
                self.buffer = self.buffer[1:]
        return "".join(out)
