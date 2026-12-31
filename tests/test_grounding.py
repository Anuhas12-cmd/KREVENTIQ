import unittest

from grounding import validate_answer
from lexical import keywords


class GroundingTests(unittest.TestCase):
    def check(self, claim):
        return validate_answer(dict(status="answered", answer=claim,
            citations=[dict(id=1, text="Members may borrow 5 books for 14 days.")]))

    def test_exact_and_partial(self):
        self.assertEqual(self.check("[1] 5 books")["support"], "quoted")
        self.assertEqual(self.check("[1] You may borrow 5 books.")["support"], "partial")

    def test_reject_misattribution(self):
        for claim in ["[1] 14 books", "[1] 5 hours", "[1] 8 books", "[2] 5 books", "[1] Free parking"]:
            self.assertEqual(self.check(claim)["citations"], [], claim)

    def test_unicode_search(self):
        self.assertEqual(keywords("E\u2011books"), keywords("e-books"))
