"""Offline import of reviewed legacy image manifests. Never read a URL from note text."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path


def extract(raw, mode):
    result = subprocess.run(["tesseract", "stdin", "stdout", "-l", "chi_sim+eng", "--psm", mode],
                            input=raw, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            check=True, timeout=40)
    return re.sub(r"(?<=[\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])", "",
                  result.stdout.decode("utf8")).strip()[:12000]


def recognize(folder, previous=()):
    cache = {row["digest"]: row["text"] for row in previous}
    seen = set()
    for line in (folder / "owners.tsv").read_text().splitlines():
        uid, nid, slug, name = line.split("\t")
        if not re.fullmatch(r"(redis|mysql|java-ch7)/\d{2}(-clean)?\.(png|gif|webp)", name):
            raise ValueError("unapproved path")
        path = folder / name
        if path.is_symlink() or path.resolve() != path or name in seen:
            raise ValueError("invalid image")
        seen.add(name)
        raw = path.read_bytes()
        if not 0 < len(raw) <= 8 * 1024 * 1024:
            raise ValueError("image size")
        digest = hashlib.sha256(raw).hexdigest()
        text = cache[digest] if digest in cache else extract(raw, "6")
        if len(text) < 6:
            text = max(text, extract(raw, "11"), key=len)
        yield dict(owner=int(uid), id=int(nid), slug=slug, file=name,
                   digest=digest, text=text)


if __name__ == "__main__":
    previous = map(json.loads, sys.stdin) if sys.argv[2:] == ["--resume"] else ()
    for record in recognize(Path(sys.argv[1]).resolve(), previous):
        print(json.dumps(record, ensure_ascii=False), flush=True)
