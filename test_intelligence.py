"""Small deterministic evaluation of the three Phase 9 evidence tools."""
import unittest
from datetime import date

from intelligence import Index


def analyze(mode, texts, question="How many books can I borrow?", day="2025-01-01", version=None):
    passages = [dict(source=f"p{i}.pdf", page=1, number=1, text=text)
                for i, text in enumerate(texts)]
    return Index(passages).analyze(mode, question, [], date.fromisoformat(day), version)


OLD = "Version 1 Effective: 2024-01-01. Members may borrow 4 books."
NEW = "Version 2 Effective: 2025-01-01. Members may borrow 7 books."


class BenchmarkTests(unittest.TestCase):
    def test_correct_status_cannot_hide_wrong_citations_or_reversed_path(self):
        from tool_benchmark import CASES, grade

        case = next(c for c in CASES if c.status == "connected")
        rows = [dict(passage=dict(source=s, page=p, number=n), value=v)
                for s, p, n, v, _ in case.evidence]
        answer = dict(status=case.status, items=rows)
        self.assertTrue(grade(case, answer)["evidence_ok"])
        self.assertFalse(grade(case, dict(answer, items=rows[::-1]))["evidence_ok"])
        rows[0]["passage"]["page"] = 999
        self.assertEqual(grade(case, answer), {"decision_ok": True, "evidence_ok": False})


class Verity(unittest.TestCase):
    def test_loan_periods_are_not_limits(self):
        rows = ["Borrow 5 books. Books are due in 14 days.",
                "Borrow 3 e-books. E-book loans last 21 days."]
        for word in ("period", "periods", "durations"):
            answer = analyze("verity", rows, f"Compare book and e-book loan {word}.")
            self.assertEqual({r["value"] for r in answer["items"]}, {"14 days", "21 days"})

    def test_same_value(self):
        rows = ["Borrow up to 5 books.", "Members may borrow 5 books."]
        self.assertEqual(analyze("verity", rows)["status"], "agreement")

    def test_scope(self):
        rows = ["Students may borrow 3 books.", "Staff may borrow 5 books."]
        self.assertEqual(analyze("verity", rows)["status"], "distinct")

    def test_conflict(self):
        rows = ["Borrow 3 books.", "Borrow 5 books."]
        self.assertEqual(analyze("verity", rows)["status"], "conflict")

    def test_conflict_outside_neural_shortlist(self):
        rows = [dict(source=str(i), page=1, number=1, text=f"Borrow {n} books.")
                for i, n in enumerate([4, 4, 4, 6])]
        answer = Index(rows).analyze("verity", "Check book limits", [(1, p) for p in rows[:3]])
        self.assertEqual(answer["status"], "conflict")
        self.assertEqual(len(answer["items"]), 4)

    def test_negation_and_missing_support(self):
        self.assertEqual(analyze("verity", ["Do not borrow 8 books.", OLD])["status"], "unknown")

    def test_revision(self):
        self.assertEqual(analyze("verity", [OLD, NEW])["status"], "revision")

    def test_time_conversion(self):
        rows = ["Study rooms for 1 hour.", "Study rooms for 60 minutes."]
        self.assertEqual(analyze("verity", rows, "Study rooms")["status"], "agreement")


class Chronos(unittest.TestCase):
    def test_future(self):
        self.assertEqual(analyze("chronos", [NEW], day="2024-12-31")["status"], "unknown")

    def test_boundary(self):
        for day, expected in [("2024-12-31", "4 books"), ("2025-01-01", "7 books")]:
            answer = analyze("chronos", [OLD, NEW], day=day)
            self.assertEqual([r["value"] for r in answer["items"] if r["selected"]], [expected])

    def test_version(self):
        self.assertEqual(analyze("chronos", [OLD, NEW], version=1)["status"], "unknown")
        self.assertEqual(analyze("chronos", [OLD, NEW], version=2)["status"], "historical")

    def test_expiry_does_not_resurrect_old_version(self):
        rows = [OLD, NEW + " Expires: 2025-03-31."]
        self.assertEqual(analyze("chronos", rows, day="2025-04-01")["status"], "unknown")

    def test_bad_date(self):
        self.assertEqual(analyze("chronos", [OLD.replace("01-01", "02-31")])["status"], "unknown")

    def test_concurrent_conflict(self):
        rows = [NEW, NEW.replace("7 books", "8 books")]
        self.assertEqual(analyze("chronos", rows)["status"], "conflict")

    def test_header_across_pages(self):
        rows = [dict(source="a.pdf", page=i, number=1, text=text) for i, text in enumerate(
            ["Effective 2024-01-01", "Borrow 9 books."], 1)]
        answer = Index(rows).analyze("chronos", "Book limit", [], date(2024, 3, 1))
        self.assertEqual(answer["items"][0]["header"]["page"], 1)
        self.assertEqual(answer["items"][0]["passage"]["page"], 2)


class Neuron(unittest.TestCase):
    def test_directed_path_and_cycle(self):
        rows = ["Alpha requires Beta.", "Beta depends on Alpha.", "Beta uses Gamma."]
        answer = analyze("neuron", rows, "How does Alpha connect to Gamma?")
        self.assertEqual([r["passage"]["source"] for r in answer["items"]], ["p0.pdf", "p2.pdf"])
        self.assertEqual(analyze("neuron", rows, "Gamma to Alpha")["status"], "unknown")

    def test_shortest_path(self):
        rows = ["Alpha requires Beta.", "Beta requires Gamma.", "Alpha uses Gamma."]
        self.assertEqual(len(analyze("neuron", rows, "Alpha to Gamma")["items"]), 1)

    def test_missing_edge(self):
        rows = ["Members can borrow e-books. If all copies are on loan, join the waiting list."]
        self.assertEqual(analyze("neuron", rows, "How to claim an e-book?")["status"], "unknown")
