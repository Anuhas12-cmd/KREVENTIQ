"""Small, fixed decision and citation checks for the three evidence tools."""

from dataclasses import dataclass
from datetime import date
from pathlib import Path
import logging

from intelligence import Index, key
from process_documents import process_pdf

BOOKS = "moonleaf.pdf"
DIGITAL = "digital_guide.pdf"
SOURCES = [BOOKS, DIGITAL]
VERSIONS = ["moonleaf-policy-v1.pdf", "moonleaf-policy-v2.pdf"]
SAMPLES = Path(__file__).resolve().parents[1] / "docs" / "samples"


@dataclass(frozen=True)
class Case:
    mode: str
    question: str
    status: str
    evidence: tuple = ()
    day: str | None = None
    version: int | None = None
    dated: bool = False


def policies(selected):
    return tuple((name, 1, 1, value, selected == i) for i, (name, value) in
                 enumerate(zip(VERSIONS, ("4 books", "7 books")), start=1))


HISTORY = "How many books could I borrow?"
CASES = (
    Case("verity", "Do the book and e-book borrowing limits conflict?", "distinct",
         ((BOOKS, 2, 1, "5 books", False), (DIGITAL, 1, 1, "3 e-books", False))),
    Case("verity", "Do the book and e-book loan periods conflict?", "distinct",
         ((BOOKS, 2, 1, "14 days", False), (DIGITAL, 1, 1, "21 days", False))),
    Case("verity", "Did the book borrowing limit change?", "revision", policies(None), dated=True),
    Case("chronos", HISTORY, "unknown", ((BOOKS, 2, 1, "Undated", False),), "2024-05-01"),
    Case("chronos", HISTORY, "historical", policies(1), "2024-12-31", dated=True),
    Case("chronos", HISTORY, "historical", policies(2), "2025-01-01", dated=True),
    Case("chronos", HISTORY, "unknown", policies(None), "2025-01-01", 1, True),
    Case("neuron", "How does a member get an e-book when all copies are on loan?", "connected",
         ((DIGITAL, 1, 1, "Members can borrow digital titles.", False),
          (DIGITAL, 1, 1, "All copies may be in use.", False),
          (DIGITAL, 1, 2, "Join the waiting list.", False),
          (DIGITAL, 1, 2, "Claim the available copy within 48 hours.", False))),
    Case("neuron", "How do I renew a parking permit?", "unknown"),
)


def grade(case, answer):
    actual = [(*key(row["passage"]), row["value"], bool(row.get("selected")))
              for row in answer["items"]]
    # Only a graph path has a required traversal order.
    evidence_ok = (actual == list(case.evidence) if case.mode == "neuron"
                   else sorted(actual) == sorted(case.evidence))
    return {"decision_ok": answer["status"] == case.status, "evidence_ok": evidence_ok}


def benchmark_tools(library):
    rows = []
    dated = None
    for case in CASES:
        row = dict(mode=case.mode, question=case.question, expected=case.status,
                   as_of=case.day, version=case.version, dated=case.dated,
                   expected_items=[dict(source=s, page=p, number=n, value=v, selected=sel)
                                   for s, p, n, v, sel in case.evidence])
        try:
            if case.dated:
                # Keep training policies out of the user's index, even during evaluation.
                if dated is None:
                    dated = Index([chunk for name in VERSIONS for chunk in process_pdf(SAMPLES / name)])
                index, ranked = dated, []
            else:
                _, _, index = library.scope(SOURCES)
                ranked = library.rank(case.question, SOURCES)
            answer = index.analyze(case.mode, case.question, ranked,
                                   date.fromisoformat(case.day) if case.day else None, case.version)
            checks = grade(case, answer)
            row.update(checks, answer=answer, status="pass" if all(checks.values()) else "miss")
        except Exception:
            logging.exception("Tool benchmark failed for %s", case.mode)
            row.update(status="error", detail="Could not run this check. Verify the sample PDFs and retry.")
        rows.append(row)
    return {"passed": sum(r["status"] == "pass" for r in rows),
            "errors": sum(r["status"] == "error" for r in rows), "total": len(rows), "results": rows}
