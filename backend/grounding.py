"""Conservative, citation-local checks on the final answer, not a truth score."""
import re

from lexical import keywords

NUMBER = re.compile(r"\d+(?:[.,:]\d+)*%?")
QUANTITY = re.compile(r"(\d+(?:[.,:]\d+)*)\s*(e-books?|books?|hours?|days?|minutes?|am|pm)\b")


def normalized(text):
    return " ".join(text.casefold().split())


def supported(claim, source):
    if not claim or not source:
        return False
    if claim in source:
        return True
    if not set(NUMBER.findall(claim)) <= set(NUMBER.findall(source)):
        return False
    def units(text):
        return {(n, unit.removesuffix("s")) for n, unit in QUANTITY.findall(text)}
    if not units(claim) <= units(source):
        return False
    terms = keywords(claim)
    return bool(terms & keywords(source))


def validate_answer(result):
    if result["status"] == "insufficient_evidence":
        return dict(result, support="insufficient", citations=[])
    citations = result["citations"]
    lines = re.split(r"\n(?=\[\d+\] )", result["answer"])
    exact = True
    if len(lines) == len(citations) and citations:
        for i, (line, citation) in enumerate(zip(lines, citations), 1):
            prefix = f"[{i}] "
            claim = normalized(line.removeprefix(prefix))
            source = normalized(citation["text"])
            if (citation["id"] != i or not line.startswith(prefix)
                    or not supported(claim, source)):
                break
            exact &= claim in source
        else:
            return dict(result, support="quoted" if exact else "partial")
    return dict(result, status="insufficient_evidence", support="insufficient",
                answer="I could not verify this answer against its cited passages.", citations=[])
