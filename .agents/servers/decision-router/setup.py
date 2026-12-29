import hashlib
import json
import sys
from pathlib import Path

import torch
from huggingface_hub import snapshot_download

from drivers.hf_seq_cls import Classifier

cfg = json.loads(sys.argv[1])
if not torch.cuda.is_available():
    raise RuntimeError("CUDA unavailable")
path = Path(snapshot_download(cfg["repo"], revision=cfg["revision"], allow_patterns=[
    "provenance.json", "*.safetensors", "*.json", "*.jinja"
]))
files = json.loads((path / "provenance.json").read_text())["files"]
for name in ("model.safetensors", "config.json", "tokenizer.json", "tokenizer_config.json"):
    if name not in files:
        raise ValueError(f"Missing checksum: {name}")
for name, checksum in files.items():
    if Path(name).name != name:
        raise ValueError("Invalid provenance filename")
    with (path / name).open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != checksum:
            raise ValueError(f"Checksum mismatch: {name}")
driver = Classifier(cfg, path)
driver.load()
scores = driver.score_batch([("A cat sleeps.", "An animal sleeps."), ("A cat sleeps.", "No animals sleep.")])
driver.unload()
if not 0 <= scores[1] < scores[0] <= 1:
    raise RuntimeError(f"Smoke failed: {scores}")
print(json.dumps({"path": str(path), "scores": scores}))
