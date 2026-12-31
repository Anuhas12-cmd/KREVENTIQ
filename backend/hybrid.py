"""Phase 6. Fuse BM25 and vector candidates, then score question-passage pairs."""

from collections import Counter
import re

import numpy as np
import os
from tokenizers import Tokenizer

from lexical import BM25, keywords
from semantic import MIN_SCORE, MODELS, download, setup, inference_session

BASE = "https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2/resolve/233902d25c440f23af6f7d6e94d2946bac0bee0a/"
DIGEST = "5d3e70fd0c9ff14b9b5169a51e957b7a9c74897afd0a35ce4bd318150c1d4d4a"
MODEL = MODELS / "reranker.onnx"
POOL = 12


def key(chunk):
    return chunk["source"], chunk["page"], chunk["number"]


def fuse(*lists):
    """Reciprocal rank fusion. A passage receives one vote per list."""
    scores, passages = Counter(), {}
    for ranked in lists:
        seen = set()
        for rank, (_, chunk) in enumerate(ranked, 1):
            identity = key(chunk)
            if identity not in seen:
                scores[identity] += 1 / (10 + rank)
                passages[identity] = chunk
                seen.add(identity)
    return [(score, passages[k]) for k, score in scores.most_common(POOL)]


class Reranker:
    def __init__(self):
        # The two pinned models share the same tokenizer file.
        self.tokenizer = Tokenizer.from_file(str(MODELS / "tokenizer.json"))
        self.tokenizer.enable_padding()
        self.tokenizer.enable_truncation(max_length=512)
        self.session = inference_session(MODEL)

    def score(self, question, candidates):
        if os.getenv("KREVENTIQ_HOSTED") == "1" and len(candidates) > 1:
            return [self.score(question, [row])[0] for row in candidates]
        pairs = [(question, chunk["text"]) for _, chunk in candidates]
        batch = self.tokenizer.encode_batch(pairs)
        inputs = {
            "input_ids": np.array([t.ids for t in batch], dtype=np.int64),
            "attention_mask": np.array([t.attention_mask for t in batch], dtype=np.int64),
            "token_type_ids": np.array([t.type_ids for t in batch], dtype=np.int64),
        }
        return self.session.run(None, inputs)[0].ravel().tolist()


class HybridSearch:
    def __init__(self, dense, chunks):
        self.dense = dense
        self.bm25 = BM25(chunks)
        self.reranker = Reranker()

    def rank(self, question, *, sources=None, lexical_index=None):
        if not question.strip():
            return []
        if sources is None:
            dense = self.dense.rank(question, limit=POOL)
            lexical_index = self.bm25
        else:
            dense = self.dense.rank(question, limit=POOL, sources=sources)
            if lexical_index is None:
                lexical_index = BM25([c for c in self.bm25.chunks if c["source"] in sources])
        lexical = lexical_index.rank(question, limit=POOL)
        cosine = {key(c): value for value, c in dense}
        query = keywords(question)
        codes = {t for t in query if re.match(r"[a-z]", t) and re.search(r"\d", t)}
        if codes:
            lexical = [(s, c) for s, c in lexical if codes <= keywords(c["text"])]
            dense = [(s, c) for s, c in dense if codes <= keywords(c["text"])]
        candidates = []
        for vote, chunk in fuse(dense, lexical):
            terms = keywords(chunk["text"])
            if cosine.get(key(chunk), 0) >= MIN_SCORE or codes or (query and query <= terms):
                candidates.append((vote, chunk))
        if not candidates:
            return []
        logits = self.reranker.score(question, candidates)
        ranked = []
        for (vote, chunk), logit in zip(candidates, logits, strict=True):
            # Blend rank votes and pair relevance with the semantic baseline.
            # These are ordering scores, never probabilities or cosine values.
            similarity = max(MIN_SCORE, cosine.get(key(chunk), 0))
            # RRF chiefly controls the shortlist. Keep its tie-break small:
            # a rare but incidental word can otherwise outrank a paraphrase.
            score = similarity + 0.005 * vote * 5.5 + 0.014 * (logit + 6)
            if codes:
                score = max(score, MIN_SCORE)
            ranked.append((score, chunk))
        ranked.sort(key=lambda pair: -pair[0])
        # A shared one-word query offers too little evidence to resolve
        # a semantic tie. Preserve the original clarification path.
        if len(query) == 1 and len(ranked) > 1:
            a, b = (cosine.get(key(chunk), 0) for _, chunk in ranked[:2])
            if abs(a - b) < 0.01 and all(query <= keywords(c["text"]) for _, c in ranked[:2]):
                ranked[1] = (ranked[0][0], ranked[1][1])
        return ranked[:3]


if __name__ == "__main__":
    setup()
    download(BASE, "onnx/model.onnx", MODEL, DIGEST)
