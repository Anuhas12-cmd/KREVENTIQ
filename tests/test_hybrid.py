"""Phase 6 retrieval checks against real and synthetic passages."""

import unittest
from unittest.mock import Mock

from evidence import choose
from hybrid import HybridSearch, fuse
from lexical import BM25, keywords
from process_documents import DOCUMENTS, process_pdf
from semantic import SemanticSearch


class HybridTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        chunks = process_pdf(DOCUMENTS / "moonleaf.pdf") + process_pdf(DOCUMENTS / "digital_guide.pdf")
        cls.search = HybridSearch(SemanticSearch(chunks), chunks)

    def test_bm25_prefers_rare_terms(self):
        index = BM25([{"text": t} for t in ["blue bird", "blue sky", "red fox"]])
        self.assertEqual(index.rank("blue fox")[0][1]["text"], "red fox")
        self.assertEqual(index.rank("unknown"), [])

    def test_fusion_votes_once_per_list(self):
        a, b = self.search.bm25.chunks[:2]
        results = fuse([(1,a), (1,a), (0,b)], [(1,b)])
        self.assertEqual(results[0][1], b)
        self.assertEqual(len(results), 2)

    def test_lexical_rescue_with_no_dense_hit(self):
        dense = Mock()
        dense.rank.return_value = []
        records = [dict(source="manual.pdf", page=i, number=1, text=f"{code} requires a green adapter.")
                   for i, code in enumerate(("KRV-7291", "KRV-7292"), 1)]
        search = HybridSearch(dense, records)
        self.assertEqual(search.rank("Adapter for KRV-7292?")[0][1]["page"], 2)
        self.assertFalse(search.rank("Adapter for KRV-7293?"))

    def test_paraphrase_and_abstentions(self):
        ranked = self.search.rank("How much time do I get to pick up a hold?")
        self.assertIn("48 hours", ranked[0][1]["text"])
        for q in ["borrow", "What are the parking fees?", ""]:
            self.assertFalse(choose(q, self.search.rank(q), keywords)[0])

    def test_comparison_preserved(self):
        q = "Compare the borrowing policies for physical books and e-books."
        matches, _ = choose(q, self.search.rank(q), keywords)
        self.assertEqual({c["source"] for c in matches}, {"moonleaf.pdf", "digital_guide.pdf"})
