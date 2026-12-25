"""Validate citation anchors against the actual turn's excerpts before emitting links."""
import json
import re
import unicodedata

from note_facts import problem, SENTENCE

# Some models substitute another CJK bracket pair. Accept only numbered
# quotations, never an ordinary label such as 【版本说明】 or 【1】.
ALT_QUOTE = re.compile(r"【([1-9]\d{0,2}[|｜][^】\n]{1,74})】")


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


class Citations:
    def __init__(self, evidence, *, brief=False, personal=False, strict=False):
        self.brief = brief
        self.personal = personal
        self.slugs = {row["slug"] for row in evidence if row.get("slug")}
        self.anchors = {}
        self.pending = ""
        self.joiner = ""
        self.strict = strict
        self.support = []
        self.blocked = 0
        self.omitted = False
        self.fence = ""
        self.texts = {}
        # Literal matching can ignore punctuation. Factual review must retain
        # operators and scope, and see the actual passage the citation matched.
        self.originals = {}
        self.matched = {}
        self.web = set()
        self.images = set()
        self.image_cited = False
        self.rejected = 0
        self.titles = set()
        self.team = False
        for row in evidence:
            if row.get("title"):
                self.titles.add((row["title"].strip(), str(row["source"])))
            # A bare heading or Markdown image URL cannot verify a claim.
            text = row["text"]
            if not row.get("code"):  # A fenced comment can start with "# ".
                text = re.sub(r"(?m)^#{1,6} .*|!\[.*?\]\(.*?\)", "", text)
            # Non-adjacent sentences are independent proof, even with the same source id.
            for part in (text.splitlines() if row.get("separate") else [text]):
                self.add(row["source"], part)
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
            if self.personal:
                # The short quoted words can omit a negation, environment or limit.
                # Compare against the original sentence, scoped to that same source.
                lines = []
                for m in matches:
                    for raw in self.originals[ref,m]:
                        for line in SENTENCE.split(raw):
                            if key in compact(line) and (not pattern or pattern.search(literal(line))):
                                if line not in lines:
                                    lines.append(line)
                            if len(lines) >= 8:
                                break
                        if len(lines) >= 8:
                            break
                    if len(lines) >= 8:
                        break
                self.support.append((ref,lines or [quote or key]))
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

    def _sentence(self, part, final):
        # Commit locators and matching evidence only for text that will be
        # delivered. A rejected sentence must not become a future source.
        old = (self.anchors.copy(), {k:v[:] for k,v in self.matched.items()}, self.image_cited)
        failures = self.rejected
        self.support = []
        verified = self._feed(ALT_QUOTE.sub(r"〔\1〕",part), final)
        reason = problem(verified, self.support, self.rejected > failures, self.strict)
        if not reason:
            return verified
        self.anchors, self.matched, self.image_cited = old
        self.last_ref = ""
        self.blocked += 1
        self.rejected += len(self.support)
        self.omitted = True
        if self.team:
            # Keep structural labels, never the rejected fact, quote or source.
            day = re.match(r"^[ \t#>*-]*(day[ \t]*\d{1,2}|第[一二三四五六七八九十\d]{1,2}天)(?=[：:（( \t*])", part, re.I)
            if day:
                return day[1] + "\n"
        return "\n" if part.endswith("\n") else ""

    def _release(self, part, final):
        # A streamed separator cannot be recalled after a later clause fails.
        # Retain only the separator, never delay the whole preceding sentence.
        blocked = self.blocked
        text = self._sentence(part, final)
        prefix, self.joiner = self.joiner, ""
        if prefix and self.blocked != blocked:
            prefix = "。"
        if text.endswith(("，", ",", "；")):
            self.joiner, text = text[-1], text[:-1]
        return prefix + text

    def feed(self, chunk, final=False):
        if not self.personal:
            return self._feed(chunk, final)
        # Keep a short sentence pending. Do not split a marker or send a false
        # claim first and a correction later. Keep the previous stream bound.
        self.pending += chunk
        out = []
        while self.pending:
            fence = re.match(r"[ \t]*(```|~~~)", self.pending)
            if fence or self.fence:
                if self.joiner:
                    out.append(self.joiner)
                    self.joiner = ""
                br = self.pending.find("\n")
                if br < 0 and not final and len(self.pending) < 4096:
                    break
                end = br+1 if br >= 0 else len(self.pending)
                out.append(self.pending[:end])
                self.pending = self.pending[end:]
                if fence:
                    self.fence = "" if self.fence == fence[1] else fence[1]
                continue
            # Keep table delimiters outside the checked clauses. Never let a
            # rejected claim erase another column or consume a citation's pipe.
            if self.pending.lstrip(" \t").startswith("|"):
                newline = self.pending.find("\n")
                if newline < 0 and not final and len(self.pending) < 4096:
                    break
                if newline >= 0 or final:
                    if self.joiner:
                        out.append(self.joiner)
                        self.joiner = ""
                    end = newline+1 if newline >= 0 else len(self.pending)
                    line, self.pending = self.pending[:end], self.pending[end:]
                    start = 0
                    for token in re.finditer(r"〔[^〕\n]{0,78}〕|【[1-9]\d{0,2}[|｜][^】\n]{1,74}】|\\\||\||$", line.rstrip("\n")):
                        if token[0] not in ("|",""):
                            continue
                        cell = line[start:token.start()]
                        checked = self._sentence(cell, True)
                        out.append((checked if checked or not cell.strip() else "—") + token[0])
                        start = token.end()
                    if newline >= 0:
                        out.append("\n")
                    continue
            boundary = next((m for m in re.finditer(
                r"〔[^〕\n]{0,78}(?:〕|$)|【[1-9]\d{0,2}[|｜][^】\n]{0,74}(?:】|$)|[。！？；\n]|(?<=[〕】\]])[，,]",self.pending)
                if not m[0].startswith(("〔","【"))), None)
            if not boundary and not final and len(self.pending) < 768:
                break
            end = boundary.end() if boundary else len(self.pending)
            if boundary and boundary[0] in "。！？；":
                # Some answers put the marker immediately after punctuation.
                # Wait for just enough look-ahead to attach it to that sentence.
                tail = self.pending[end:]
                link = re.match(r"[ \t]*(?:〔[1-9][^〕\n]{0,78}〕|【[1-9]\d{0,2}[|｜][^】\n]{1,74}】|\[\d{1,3}\])",tail)
                if link:
                    end += link.end()
                elif not final and len(tail) < 80 and re.fullmatch(r"[ \t]*(?:[〔【\[][^〕】\]\n]*)?",tail):
                    break
            part, self.pending = self.pending[:end], self.pending[end:]
            out.append(self._release(part, final and not self.pending))
        if final and self.buffer:
            out.append(self._release("", True))
        if final and self.joiner:
            out.append(self.joiner)
            self.joiner = ""
        if final and self.omitted:
            self.omitted = False
            out.append("\n\n部分说法无法确认，已略去。")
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
                named = re.fullmatch(r"([^|｜\n]{2,55})[|｜]([^\n]+)", body) if self.team and end > 0 else None
                if named and not named[1].strip().isdigit() and not self.previous.count("\x60") % 2:
                    title = named[1].strip().strip("《》")
                    ids = {ref for name, ref in self.titles if title and title in (name, name.split("·")[0].strip())}
                    if len(ids) != 1:
                        self.rejected += 1
                        self.buffer = self.buffer[end+1:]
                        continue
                    body = ids.pop() + "|" + named[2]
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
