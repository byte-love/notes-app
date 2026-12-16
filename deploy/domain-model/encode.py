"""One bounded inference batch on stdin. No network, no data or model downloads."""
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(root / "lib"))
import numpy as np
import onnxruntime as rt
from tokenizers import Tokenizer

texts = json.load(sys.stdin)
if not 1 <= len(texts) <= 80:
    raise ValueError("invalid batch")
tok = Tokenizer.from_file(str(root / "tokenizer.json"))
tok.enable_truncation(max_length=192)
tok.enable_padding()
options = rt.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1
options.enable_cpu_mem_arena = False
session = rt.InferenceSession(str(root / "model.onnx"), options, providers=["CPUExecutionProvider"])
out = []
for off in range(0, len(texts), 4):
    batch = tok.encode_batch(texts[off:off + 4])
    data = {"ids": np.asarray([x.ids for x in batch], dtype=np.int64),
            "mask": np.asarray([x.attention_mask for x in batch], dtype=np.int64)}
    vectors = session.run(None, data)[0]
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    out.extend(vectors.tolist())
json.dump(out, sys.stdout, allow_nan=False)
