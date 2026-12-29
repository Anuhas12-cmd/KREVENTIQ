"""Phase 3 checks against the two sample PDFs. Run after python semantic.py."""

import unittest

import numpy as np

from pdf_chat import retrieve
from process_documents import DOCUMENTS, process_pdf
from semantic import SemanticSearch, select


class SearchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = process_pdf(DOCUMENTS / "moonleaf.pdf")
        cls.chunks.extend(process_pdf(DOCUMENTS / "digital_guide.pdf"))
        cls.search = SemanticSearch(cls.chunks)

    def test_unit_vectors(self):
        vectors = self.search.vectors
        self.assertEqual(vectors.shape, (5, 384))
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5)
        self.assertAlmostEqual(float(vectors[0] @ vectors[0]), 1, places=5)

    def test_paraphrase(self):
        question = "What is the maximum number of printed volumes I can take home?"
        self.assertEqual(retrieve(question, self.chunks), [])
        result, = select(self.search.rank(question))
        self.assertEqual((result["source"], result["page"]), ("moonleaf.pdf", 2))

    def test_digital_source(self):
        result, = select(self.search.rank("How many e-books can I borrow?"))
        self.assertEqual(result["source"], "digital_guide.pdf")
        self.assertIn("3 e-books", result["text"])

    def test_unrelated_or_empty(self):
        for q in ("", "What are the parking fees?"):
            self.assertEqual(select(self.search.rank(q)), [])

    def test_close_scores_request_clarification(self):
        self.assertEqual(select([(0.7, "first"), (0.695, "second")]), ["first", "second"])

    def test_batches_keep_order(self):
        texts = [c["text"] for c in self.chunks] * 4
        actual = self.search.encoder.encode(texts)
        np.testing.assert_allclose(actual, np.tile(self.search.vectors, (4, 1)), atol=1e-5)
