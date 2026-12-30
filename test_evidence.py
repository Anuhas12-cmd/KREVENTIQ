"""Phase 5 tests. Use actual sample PDF passages and a simulated generator."""

import unittest
from unittest.mock import Mock

from evidence import ANSWER_TOKENS, choose, pack, supported_lines
from pdf_chat import keywords
from process_documents import DOCUMENTS, process_pdf
from semantic import SemanticSearch


class EvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = process_pdf(DOCUMENTS / "moonleaf.pdf") + process_pdf(DOCUMENTS / "digital_guide.pdf")
        cls.search = SemanticSearch(cls.chunks)

    def find(self, question):
        return choose(question, self.search.rank(question), keywords)

    def test_both_policies_survive_bad_generation(self):
        chunks, reason = self.find("Compare the borrowing policies for physical books and e-books.")
        self.assertFalse(reason)
        self.assertEqual(len(chunks), 2)
        lines = supported_lines("Physical books: 3 books. E-books: 5 books.", chunks)
        quotes = {c["source"]: line for c, line in zip(chunks, lines)}
        self.assertIn("5 books", quotes["moonleaf.pdf"])
        self.assertIn("14 days", quotes["moonleaf.pdf"])
        self.assertIn("3 e-books", quotes["digital_guide.pdf"])
        self.assertIn("21 days", quotes["digital_guide.pdf"])
        for chunk, line in zip(chunks, lines):
            self.assertIn(line, chunk["text"])

    def test_same_pdf_two_pages(self):
        chunks, _ = self.find("What are the library hours and study room limits?")
        self.assertEqual({c["page"] for c in chunks}, {1, 3})

    def test_weak_ambiguous_and_missing_constraints(self):
        for q in ("What are the parking fees?", "borrow", "What are the library hours on Sunday?",
                  "What are the late fees for books?"):
            with self.subTest(q=q):
                chunks, reason = self.find(q)
                self.assertEqual(chunks, [])
                self.assertTrue(reason)

    def test_no_duplicate_evidence(self):
        chunk = self.chunks[1]
        result, _ = choose("books", [(0.9, chunk), (0.9, dict(chunk))], keywords)
        self.assertEqual(result, [chunk])

    def test_reject_invented_number_and_citation(self):
        for draft in ("You can borrow 95 books.", "[2] Up to 5 books.", "I don't know."):
            self.assertEqual(supported_lines(draft, [self.chunks[1]]), [])

    def test_context_limit(self):
        model = Mock()
        model.tokenize.side_effect = lambda text, **kwargs: list(text)
        model.n_ctx.return_value = 1024
        kept, tokens = pack(model, "How many books?", self.chunks[:2])
        self.assertEqual(len(kept), 2)
        self.assertLessEqual(len(tokens) + ANSWER_TOKENS, 1024)
        self.assertEqual(pack(model, "x" * 1024, self.chunks), ([], []))
