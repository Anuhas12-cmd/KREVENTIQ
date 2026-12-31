"""Shared English tokenization and an in-memory BM25 inverted index."""

from collections import Counter, defaultdict
from math import log1p
import re
from unicodedata import normalize


STOP_WORDS = set("""
    a an the and or is are was were be do does did how what when where who
    which why many much long i my you your we our can could may would should
    to at for of in on from with by there it please tell me about
""".split())


def terms(text):
    # Keep hyphenated words together so "e-books" and "books" stay distinct.
    words = re.findall(r"\w+(?:-\w+)*", normalize("NFKC", text).casefold().replace("\u2010", "-").replace("ebooks", "e-books"))
    return [word for word in words if word not in STOP_WORDS]


def keywords(text):
    return set(terms(text))


class BM25:
    def __init__(self, chunks):
        self.chunks = chunks
        self.lengths = []
        self.postings = defaultdict(list)
        for i, chunk in enumerate(chunks):
            words = terms(chunk["text"])
            self.lengths.append(len(words))
            for term, count in Counter(words).items():
                self.postings[term].append((i, count))
        self.average = sum(self.lengths) / max(len(chunks), 1) or 1

    def rank(self, question, limit=12):
        k1, b = 1.2, 0.75
        scores = Counter()
        for term in sorted(keywords(question)):
            hits = self.postings.get(term, [])
            idf = log1p((len(self.chunks) - len(hits) + 0.5) / (len(hits) + 0.5))
            for i, frequency in hits:
                norm = 1 - b + b * self.lengths[i] / self.average
                scores[i] += idf * frequency * (k1 + 1) / (frequency + k1 * norm)
        return [(score, self.chunks[i]) for i, score in scores.most_common(limit)]
