"""Resolve short English follow-ups using live, revalidated passage references."""
from dataclasses import dataclass
import hashlib
import re
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from intelligence import EBOOK


class Reference(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: str = Field(min_length=1, max_length=180)
    page: int = Field(ge=1)
    number: int = Field(ge=1)
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")


class ChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["follow_up", "passage"]
    references: list[Reference] = Field(min_length=1, max_length=3)
    previous_question: str = Field(default="", max_length=1500)

    @model_validator(mode="after")
    def check_scope(self):
        if self.kind == "passage" and len(self.references) != 1:
            raise ValueError("Choose one passage.")
        return self


@dataclass
class Plan:
    question: str
    passage: dict | None = None
    label: str | None = None
    reason: str = ""


def lookup(ref, passages):
    for row in passages:
        if (row["source"], row["page"], row["number"]) == (ref.source, ref.page, ref.number):
            if hashlib.sha256(row["text"].encode()).hexdigest() == ref.digest:
                return row
            break
    raise HTTPException(409, "This passage has changed or was removed. Clear context or choose another source.")


def subject(text):
    if re.search(EBOOK, text, re.I):
        return "e-books"
    if re.search(r"\b(?:books|physical books?|printed volumes?)\b", text, re.I):
        return "books"
    if re.search(r"\bstudy rooms?\b", text, re.I):
        return "study rooms"
    if re.search(r"\blibrary (?:hours|close[sd]?|open[sd]?)\b", text, re.I):
        return "the library"
    return ""


REFERENCE = re.compile(r"\[(\d{1,4})\]")
SWITCH = re.compile(r"^(?:(?:and|but) )?(?:(?:what|how) about |and )(?:the )?"
                    r"(e[- ]?books?|digital (?:books?|loans?)|physical books?|printed books?|books?)\s*[?.!]*$", re.I)
FOLLOW = re.compile(r"\b(?:it|its|them|they|their|these|those|that|this|there|the same)\b|"
                    r"^(?:and |how (?:long|many)(?: can i (?:borrow|keep|reserve))?[?.!]*$|"
                    r"(?:what|how) about |when (?:are|is) (?:the |my )?(?:due|the deadline))", re.I)


def resolve(question, context, passages):
    if not context and REFERENCE.search(question):
        return Plan(question, reason="No citation is selected. Open a source and choose Ask about this passage.")
    if not context:
        return Plan(question)
    pinned = context.kind == "passage"
    numbers = set(REFERENCE.findall(question))
    shift = SWITCH.fullmatch(question)
    # A complete question should work even after a prior document is removed.
    if not pinned and not numbers and not shift:
        if not FOLLOW.search(question) or subject(question) or re.search(
                r"\b(?:parking|wi-?fi|password|airport|world cup)\b", question, re.I):
            return Plan(question)
    refs = context.references
    if len(numbers) > 1 or (numbers and not 1 <= int(next(iter(numbers))) <= len(refs)):
        return Plan(question, reason="Choose one citation from the previous answer, for example [1].")
    if shift and not pinned:
        # Copy the type of question, never an earlier answer or its numbers.
        old = context.previous_question
        target = subject(shift[1]) or "books"
        referenced = [lookup(ref, passages) for ref in refs]
        if any(subject(p["text"]) in ("books", "e-books") for p in referenced):
            if re.search(r"\b(?:due|long|days?|period|expire|duration)\b", old, re.I):
                return Plan(f"How long can I borrow {target}?", label="Loan period")
            if re.search(r"\b(?:many|limits?|maximum|borrow|check out)\b", old, re.I):
                return Plan(f"How many {target} can I borrow?", label="Borrowing limit")
        return Plan(question, reason="Which rule should I check for that format?")
    if len(refs) > 1 and not numbers:
        return Plan(question, reason="Which passage do you mean? Include a citation such as [1] or [2].")
    index = int(next(iter(numbers), "1")) - 1
    row = lookup(refs[index], passages)
    label = f'{row["source"]} · p. {row["page"]} · passage {row["number"]}'
    query = REFERENCE.sub("", question).strip()
    topic = subject(row["text"])
    if not query:
        return Plan(question, reason="Ask a question about the selected citation.")
    if topic and not subject(query):
        query = re.sub(r"\b(?:they|them|it|these|those)\b", topic, query, flags=re.I)
        query = re.sub(r"^and\s+", "", query, flags=re.I)
        if topic in ("books", "e-books"):
            if re.fullmatch(r"how long[?.!]*", query, re.I):
                query = f"How long can I borrow {topic}?"
            elif re.fullmatch(r"how many[?.!]*", query, re.I):
                query = f"How many {topic} can I borrow?"
        if topic not in query.lower():
            query = f"Regarding {topic}, {query}"
    return Plan(query, row, label)


def focused_quote(question, passage):
    """Quote the exact policy sentence when two different numbers share a chunk."""
    if subject(passage["text"]) not in ("books", "e-books"):
        return None
    if re.search(r"\b(?:and|or|why|compare|if|unless|except)\b", question, re.I):
        return None
    if re.search(r"\b(?:early|before the due date)\b", question, re.I):
        pattern = r"\breturn\b.*\bearly\b"
    elif re.search(r"\b(?:how long|due|how many days|expire|loan period)\b", question, re.I):
        pattern = r"\b(?:due|expire|loans?|checkout|borrow)\b.*\b\d+\s+days?\b"
    else:
        return None
    sentences = re.split(r"(?<=[.!?])\s+", passage["text"])
    hits = [s for s in sentences if re.search(pattern, s, re.I) and s.endswith((".", "!", "?"))]
    return hits[0] if len(hits) == 1 else None
