"""Local English embeddings and exact cosine search over the current passages."""

import hashlib
import os
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


MODELS = Path(__file__).resolve().parents[1] / ".models"
BASE = "https://huggingface.co/BAAI/bge-small-en-v1.5/resolve/5c38ec7c405ec4b44b94cc5a9bb96e735b38267a/"
FILES = {
    "tokenizer.json": "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
    "onnx/model.onnx": "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35",
}
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "
MIN_SCORE = 0.55
MIN_GAP = 0.01


def select(ranked):
    """Skip weak matches. Return multiple candidates when scores are too close."""
    if not ranked or ranked[0][0] < MIN_SCORE:
        return []
    return [chunk for score, chunk in ranked if ranked[0][0] - score < MIN_GAP]


def verified(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == digest


def download(base, remote, path, digest):
    if not verified(path, digest):
        temp = path.with_suffix(".part")
        print("Downloading", remote)
        urlretrieve(base + remote, temp)
        if not verified(temp, digest):
            raise ValueError(f"Download failed verification: {remote}")
        temp.replace(path)
    print("Verified", path.name)


def setup():
    MODELS.mkdir(exist_ok=True)
    for remote, digest in FILES.items():
        path = MODELS / Path(remote).name
        download(BASE, remote, path, digest)


def inference_session(path):
    options = ort.SessionOptions()
    if os.getenv("KREVENTIQ_HOSTED") == "1":
        options.intra_op_num_threads = 1
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False
    return ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])


class Encoder:
    def __init__(self):
        self.tokenizer = Tokenizer.from_file(str(MODELS / "tokenizer.json"))
        self.tokenizer.enable_padding()
        self.tokenizer.enable_truncation(max_length=512)
        self.model = inference_session(MODELS / "model.onnx")

    def encode(self, texts):
        """Read BGE's first token vector for each text and scale it to unit length."""
        batches = []
        size = 1 if os.getenv("KREVENTIQ_HOSTED") == "1" else 16
        for start in range(0, len(texts), size):
            tokens = self.tokenizer.encode_batch(texts[start:start + size])
            inputs = {
                "input_ids": np.array([t.ids for t in tokens], dtype=np.int64),
                "attention_mask": np.array([t.attention_mask for t in tokens], dtype=np.int64),
                "token_type_ids": np.array([t.type_ids for t in tokens], dtype=np.int64),
            }
            vectors = self.model.run(None, inputs)[0][:, 0, :]
            batches.append(vectors / np.linalg.norm(vectors, axis=1, keepdims=True))
        return np.vstack(batches)


class SemanticSearch:
    def __init__(self, chunks):
        if not chunks:
            raise ValueError("No passages to search")
        self.encoder = Encoder()
        self.chunks = chunks
        self.vectors = self.encoder.encode([c["text"] for c in chunks])

    def rank(self, question, limit=None):
        if not question.strip():
            return []
        query = self.encoder.encode([QUERY_PREFIX + question])[0]
        # For unit vectors, the dot product equals cosine similarity.
        scores = self.vectors @ query
        return sorted(zip(scores.tolist(), self.chunks), key=lambda item: -item[0])[:limit]


if __name__ == "__main__":
    setup()
