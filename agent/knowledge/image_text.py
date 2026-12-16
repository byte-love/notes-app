"""Private OCR sidecar for a fixed, locally provisioned set of original notes."""
import json
import re
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "legacy"
REF = re.compile(r"!\[[^\]\n]*\]\(/app/media/((?:redis|mysql|java-ch7)/\d{2}(?:-clean)?\.(?:png|gif|webp))\)")


def load(folder=ROOT):
    index = {}
    sidecar = folder / "recognized.jsonl"
    if not sidecar.is_file():
        return index
    allowed = set((folder / "owners.tsv").read_text().splitlines())
    for line in sidecar.read_text().splitlines():
        row = json.loads(line)
        key = row["owner"], row["id"], row["slug"], row["file"]
        if "\t".join(map(str, key)) in allowed and len(row["text"].strip()) >= 6:
            index[key] = row["digest"], row["text"]
    return index


def attach(note, index, folder=ROOT):
    images = {}
    for path in REF.findall(note["body"] or ""):
        key = note["owner_id"], note["id"], note["slug"], path
        if key not in index:
            continue
        file = folder / path
        digest, text = index[key]
        if file.is_file() and file.resolve() == file and sha256(file.read_bytes()).hexdigest() == digest:
            images[path] = {"digest": digest, "text": text}
    if images:
        note["_images"] = images
