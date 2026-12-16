"""Local, single-threaded BGE. No network, truncation, tracking or shared model server."""
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "model.onnx"
TOKENIZER = ROOT / "tokenizer.json"


def digest(path):
    with path.open("rb") as f:
        h = sha256()
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
        return h.hexdigest()


# Bump when changing section boundaries, metadata or the input template.
VERSION = "bge-zh:1:" + digest(MODEL) + digest(TOKENIZER)


class Encoder:
    def __init__(self):
        from tokenizers import Tokenizer
        self.tok = Tokenizer.from_file(str(TOKENIZER))
        self.tok.no_truncation()
        self.tok.no_padding()
        self.session = None

    def tokenize(self, text):
        return self.tok.encode(text, add_special_tokens=False)

    def document(self, meta, excerpt):
        prefix = "\n".join([meta["title"], meta["heading"],
                            " ".join(meta["tags"] + meta["labels"])])
        offsets = self.tokenize(prefix).offsets
        if len(offsets) > 120:
            prefix = prefix[:offsets[120][0]]
        return prefix + "\n" + excerpt

    def query(self, text):
        if not text.strip():
            raise ValueError("empty query")
        return self.encode(["为这个句子生成表示以用于检索相关文章：" + text])[0]

    def encode(self, texts):
        import numpy as np
        if self.session is None:
            import onnxruntime as ort
            options = ort.SessionOptions()
            options.intra_op_num_threads = options.inter_op_num_threads = 1
            options.enable_cpu_mem_arena = False
            self.session = ort.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
        vectors = []
        for text in texts:
            item = self.tok.encode(text)
            if len(item.ids) > 512:
                raise ValueError("embedding would truncate")
            data = {"ids": np.asarray([item.ids], dtype=np.int64),
                    "mask": np.asarray([item.attention_mask], dtype=np.int64)}
            out = self.session.run(None, data)[0]
            out /= np.linalg.norm(out, axis=1, keepdims=True)
            if out.shape != (1, 512) or not np.isfinite(out).all():
                raise ValueError("bad embedding")
            vectors.extend(out.tolist())
        return vectors
