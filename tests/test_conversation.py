"""Follow-up resolution without model downloads or mutable shared session state."""
import hashlib
import unittest

from fastapi import HTTPException
from pydantic import ValidationError

from conversation import ChatContext, focused_quote, resolve


def ref(row):
    return {k: row[k] for k in ("source", "page", "number")} | {
        "digest": hashlib.sha256(row["text"].encode()).hexdigest()}


book = dict(source="rules.pdf", page=1, number=1, text="Borrow 5 books. Books are due after 14 days.")
digital = dict(source="rules.pdf", page=2, number=1, text="Borrow 3 e-books. Digital loans expire after 21 days.")
rows = [book, digital]


def context(*items, question="How many books can I borrow?"):
    return ChatContext(kind="follow_up", references=[ref(row) for row in items],
                       previous_question=question)


class ConversationTests(unittest.TestCase):
    def test_standalone(self):
        self.assertIsNone(resolve("What are the library hours?", context(book), []).passage)
        self.assertIsNone(resolve("How long can I keep them?", None, rows).passage)

    def test_stale_or_missing_reference(self):
        for current in ([], [dict(book, text="Replaced.")]):
            with self.assertRaises(HTTPException) as caught:
                resolve("When are they due?", context(book), current)
            self.assertEqual(caught.exception.status_code, 409)

    def test_scope(self):
        first = resolve("How long can I keep them?", context(book), rows)
        second = resolve("How long can I keep them?", context(digital), rows)
        self.assertEqual(first.question, "How long can I keep books?")
        self.assertIs(first.passage, book)
        self.assertIs(second.passage, digital)
        self.assertEqual(focused_quote(second.question, digital), "Digital loans expire after 21 days.")

    def test_citation_clarification(self):
        for q in ("How long?", "How long [3]?", "Compare [1] with [2]"):
            self.assertTrue(resolve(q, context(*rows), rows).reason)
        self.assertIs(resolve("When are they due? [2]", context(*rows), rows).passage, digital)
        self.assertTrue(resolve("[1]", None, []).reason)

    def test_shift(self):
        for old, query in [("How many books?", "How many e-books can I borrow?"),
                           ("When are they due?", "How long can I borrow e-books?")]:
            plan = resolve("What about e-books?", context(book, question=old), rows)
            self.assertEqual(plan.question, query)
            self.assertIsNone(plan.passage)

    def test_context_limits(self):
        for references in [[], [ref(book)]*4, [dict(ref(book), text="user supplied")]]:
            with self.assertRaises(ValidationError):
                ChatContext(kind="follow_up", references=references)
        with self.assertRaises(ValidationError):
            ChatContext(kind="passage", references=[ref(book), ref(digital)])

    def test_priority(self):
        plan = resolve("What about parking?", context(book), rows)
        self.assertIsNone(plan.passage)
        self.assertIsNone(focused_quote("How long and how many?", book))
