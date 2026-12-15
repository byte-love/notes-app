"""Export a local BAAI/bge-small-zh-v1.5 snapshot for the CPU classifier."""
import pathlib
import shutil
import sys

import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModel


class Encoder(torch.nn.Module):
    def __init__(self, path):
        super().__init__()
        self.model = AutoModel.from_pretrained(path, local_files_only=True, attn_implementation="eager")

    def forward(self, ids, mask):
        return self.model(input_ids=ids, attention_mask=mask).last_hidden_state[:, 0]


if __name__ == "__main__":
    src, dest = map(pathlib.Path, sys.argv[1:3])
    dest.mkdir(exist_ok=True, parents=True)
    sample = torch.ones((2, 16), dtype=torch.long)
    axes = {0: "batch", 1: "tokens"}
    with torch.no_grad():
        torch.onnx.export(Encoder(src).eval(), (sample, sample), str(dest / "base.onnx"),
                          opset_version=17, input_names=["ids", "mask"], output_names=["cls"],
                          dynamic_axes={"ids": axes, "mask": axes, "cls": {0: "batch"}}, dynamo=False)
    quantize_dynamic(str(dest / "base.onnx"), str(dest / "model.onnx"), weight_type=QuantType.QInt8)
    shutil.copyfile(src / "tokenizer.json", dest / "tokenizer.json")
