"""Phase 9. Evidence-backed comparisons, policy history and graph retrieval.

The extractors deliberately cover a small, testable English policy vocabulary.
All output points back to the original chunks. No generated facts enter the index.
"""
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import date
import re


def key(p):
    return p["source"], p["page"], p["number"]


def result(status, summary, items=()):
    return {"status": status, "summary": summary, "items": list(items)}


def item(label, value, passage):
    return {"label": label, "value": value, "passage": passage}


@dataclass(frozen=True)
class Claim:
    topic: str
    value: int
    unit: str
    audience: str
    passage: dict
    start: date | None
    end: date | None
    version: int | None
    header: dict | None

    @property
    def scope(self):
        return self.topic, self.audience

    def row(self):
        audience = f" · {self.audience}" if self.audience else ""
        return item(self.topic + audience, f"{self.value} {self.unit}", self.passage)


EBOOK = r"\b(?:e[- ]?books?|digital (?:books?|loans?)|electronic (?:books?|titles?))\b"
BOOK = r"\b(?:books?|printed volumes?|physical titles?)\b"
LIMIT = re.compile(r"\b(?:borrow(?:ing)?(?: limit)?|check out|maximum(?: of)?|limit(?: of)?)"
                   r"(?: is|:)?\s+(?:up to |at most )?(\d{1,9})\s+"
                   r"(e[- ]?books?|(?:physical |printed |print |digital |electronic )?books?)\b", re.I)
DURATION = re.compile(r"\b(\d{1,9})\s*[- ]\s*(minutes?|hours?|days?)\b", re.I)
AUDIENCE = re.compile(r"\b(students?|staff|faculty|teachers?|children|adults?|guests?)\b", re.I)
DATE = r"(\d{4}-\d{2}-\d{2})\b"
START = re.compile(r"\b(?:effective|valid from)(?: date| from| on)?\s*:?\s*" + DATE, re.I)
END = re.compile(r"\b(?:expires?|valid (?:through|until)|effective until)(?: on)?\s*:?\s*" + DATE, re.I)
VERSION = re.compile(r"\b(?:version\s*:?\s*|v)(\d{1,9})\b(?!\.\d)", re.I)


def metadata(text):
    start, end, version = START.search(text), END.search(text), VERSION.search(text)
    if not end and re.search(r"\b(?:expires:|valid until|valid through|effective until)", text, re.I):
        return None, None, None
    try:
        since = date.fromisoformat(start[1]) if start else None
        until = date.fromisoformat(end[1]) if end else None
        if until and since and until < since:
            return None, None, None
    except ValueError:
        return None, None, None
    return since, until, int(version[1]) if version else None


def extract(passage, header):
    text = passage["text"]
    # A first-chunk header may date a whole PDF. An explicit local date wins.
    local = passage if START.search(text) else header
    since, until, version = metadata(local["text"]) if local else (None, None, None)
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if re.search(r"\b(?:not|cannot|never|no longer)\b", sentence, re.I):
            continue
        audience = AUDIENCE.search(sentence)
        scope = audience[1].casefold().removesuffix("s") if audience else ""

        def claim(topic, value, unit):
            return Claim(topic, int(value), unit, scope, passage, since, until, version, local)

        for match in LIMIT.finditer(sentence):
            digital = re.search(EBOOK, match[2], re.I)
            yield claim("E-book limit" if digital else "Book limit", match[1],
                        "e-books" if digital else "books")
        for match in DURATION.finditer(sentence):
            if re.search(r"\b(?:claim|pick up)\b", sentence, re.I):
                topic = "Claim window"
            elif re.search(r"\bstudy rooms?\b", sentence, re.I):
                topic = "Study room reservation"
            elif re.search(r"\b(?:loans?|due|checkout|return within)\b", sentence, re.I):
                topic = "Digital loan period" if re.search(EBOOK, sentence, re.I) else "Book loan period"
            else:
                continue
            unit = match[2].lower().rstrip("s") + "s"
            yield claim(topic, match[1], unit)


def topics(question):
    q = question.lower()
    if re.search(r"\b(?:parking|fees?|costs?|fines?|password|wi-?fi|opening|closing)\b", q):
        return set()
    if re.search(r"\b(?:claim|pick up)\b", q):
        return {"Claim window"}
    if "study room" in q:
        return {"Study room reservation"}
    digital = bool(re.search(EBOOK, q))
    printed = bool(re.search(BOOK, re.sub(EBOOK, "", q)) or re.search(r"\b(?:physical|printed|print)\b", q))
    if not (digital or printed or re.search(r"\b(?:borrow\w*|loans?|limits?|check out)\b", q)):
        return set()
    period = re.search(r"\b(?:how long|days?|due|periods?|durations?|expire)\b", q)
    book, ebook = ("Book loan period", "Digital loan period") if period else ("Book limit", "E-book limit")
    return {book, ebook} if digital == printed else {ebook if digital else book}


def comparable(claim):
    if claim.unit in ("days", "hours", "minutes"):
        return claim.value * {"days": 1440, "hours": 60, "minutes": 1}[claim.unit]
    return claim.value


def revisions(claims, as_of=None, version=None):
    """Latest effective revision per scope. Never resurrect an expired revision."""
    groups = defaultdict(list)
    for c in claims:
        if c.start and (not as_of or c.start <= as_of):
            groups[c.scope].append(c)
    for rows in groups.values():
        newest = max(c.start for c in rows)
        same_date = [c for c in rows if c.start == newest]
        if all(c.version is not None for c in same_date):
            highest = max(c.version for c in same_date)
            same_date = [c for c in same_date if c.version == highest]
        for c in same_date:
            if (not as_of or not c.end or as_of <= c.end) and (version is None or version == c.version):
                yield c


def conflicts(claims):
    values = defaultdict(set)
    for claim in claims:
        values[claim.scope].add(comparable(claim))
    return any(len(v) > 1 for v in values.values())


def verify(claims):
    rows = [c.row() for c in claims]
    for c, row in zip(claims, rows):
        if c.start:
            row.update(effective=c.start, expires=c.end, version=c.version)
            if c.header != c.passage:
                row["header"] = c.header
    if len(claims) < 2:
        return result("unknown", "I need at least two matching policy statements to compare.", rows)
    current = list(revisions(claims))
    undated = [c for c in claims if not c.start]
    if conflicts(current) or conflicts(undated):
        return result("conflict", "Different values for the same scope. Review the sources and their dates.", rows)
    if conflicts(claims):
        if not conflicts([c for c in claims if c.start]):
            return result("unknown", "A dated and an undated policy differ. Their order is unclear.", rows)
        return result("revision", "The values changed across policy revisions. Use Chronos to check a date.", rows)
    if len({c.scope for c in claims}) > 1:
        return result("distinct", "These rules cover different scopes. The values do not establish a conflict.", rows)
    return result("agreement", "The matching statements give the same value for this scope.", rows)


def history(claims, as_of, version):
    if not as_of:
        return result("unknown", "Choose an exact date. Semester dates vary by institution.")
    dated = [c for c in claims if c.start]
    if not dated:
        return result("unknown", "No matching policy has an effective date. Historical limits are unknown.",
                      [item(c.topic, "Undated", c.passage) for c in claims])
    selected = list(revisions(dated, as_of, version))
    rows = []
    for c in sorted(dated, key=lambda c: (c.start, c.version or 0), reverse=True):
        row = c.row()
        row.update(effective=c.start, expires=c.end, version=c.version, selected=c in selected)
        if c.header != c.passage:
            row["header"] = c.header
        rows.append(row)
    if not selected:
        return result("unknown", f"No matching revision covers {as_of}.", rows)
    if conflicts(selected):
        return result("conflict", "The effective revisions disagree. Review both sources.", rows)
    summary = f"On {as_of}, the dated records show " + "; ".join(
        dict.fromkeys(c.row()["label"] + " · " + c.row()["value"] for c in selected)) + "."
    if len(dated) < len(claims):
        summary += " Undated passages were excluded."
    return result("historical", summary, rows)


# Graph edges are extracted from explicit language or overlapping PDF chunks.
# Each directed edge retains its own source, even when a path crosses pages.
MEMBER, LOAN, BUSY, WAIT, CLAIM = "Membership", "Digital loans", "All copies on loan", "Waiting list", "Claim window"


def edges(p):
    text = p["text"]
    if re.search(EBOOK, text, re.I) and re.search(r"\bmembers? (?:can|may) borrow", text, re.I):
        yield MEMBER, LOAN, "Members can borrow digital titles."
    if re.search(EBOOK, text, re.I) and re.search(r"all copies (?:are )?on loan", text, re.I):
        yield LOAN, BUSY, "All copies may be in use."
    if re.search(r"all copies (?:are )?on loan,? join (?:the |a )?waiting list", text, re.I):
        yield BUSY, WAIT, "Join the waiting list."
    duration = re.search(r"(\d+ (?:hours?|days?)) to claim", text, re.I)
    if duration and "waiting list" in text.lower():
        yield WAIT, CLAIM, f"Claim the available copy within {duration[1]}."
    for left, relation, right in re.findall(
            r"\b([A-Z][\w-]*) (requires|depends on|uses) ([A-Z][\w-]*)\b", text):
        yield left, right, f"{left} {relation} {right}."


class Index:
    def __init__(self, passages):
        self.claims = []
        self.graph = defaultdict(list)
        headers = {}
        seen = set()
        for p in sorted(passages, key=key):
            header = headers.setdefault(p["source"], p)
            for claim in extract(p, header):
                identity = (p["source"], p["page"], claim.scope, claim.value,
                            claim.unit, claim.start, claim.version)
                if identity not in seen:
                    self.claims.append(claim)
                    seen.add(identity)
            for left, right, label in edges(p):
                self.graph[left].append((right, label, p))

    def path(self, question, ranked):
        q = question.lower()
        priorities = {key(p): i for i, (_, p) in enumerate(ranked)}
        nodes = set(self.graph) | {to for values in self.graph.values() for to, _, _ in values}
        named = sorted((q.find(n.lower()), n) for n in nodes if re.search(
            r"\b" + re.escape(n.lower()) + r"\b", q))
        if re.search(r"\b(?:fees?|parking|costs?|password|wifi)\b", q):
            return result("unknown", "No supported path for this topic.")
        if len(named) >= 2:
            start, target = named[0][1], named[-1][1]
        elif re.search(EBOOK, q) or "waiting list" in q or "copies" in q or "claim" in q:
            start = MEMBER if "member" in q else LOAN if re.search(EBOOK, q) else BUSY if "copies" in q else WAIT
            target = CLAIM
        else:
            return result("unknown", "Name a start and destination linked by the indexed passages.")
        queue = deque([(start, [])])
        visited = {start}
        while queue:
            node, path = queue.popleft()
            if node == target and path:
                return result("connected", " ".join(step["value"] for step in path), path)
            for dest, label, p in sorted(self.graph.get(node, ()),
                                         key=lambda e: priorities.get(key(e[2]), len(priorities))):
                if dest in visited:
                    continue
                visited.add(dest)
                queue.append((dest, path + [item(f"{node} → {dest}", label, p)]))
        return result("unknown", f"No supported path from {start} to {target}.")

    def analyze(self, mode, question, ranked, as_of=None, version=None):
        if mode == "neuron":
            return self.path(question, ranked)
        scopes = topics(question)
        audience = AUDIENCE.search(question)
        rows = [c for c in self.claims if c.topic in scopes and
                (not audience or c.audience == audience[1].lower().removesuffix("s"))]
        # Rank evidence with the existing hybrid retriever but retain all
        # matching claims, including contradictions outside its top three.
        priority = {key(p): i for i, (_, p) in enumerate(ranked)}
        rows.sort(key=lambda c: priority.get(key(c.passage), len(priority)))
        if not rows:
            return result("unknown", "No matching policy statements were found in the indexed documents.")
        if mode == "verity":
            return verify(rows)
        return history(rows, as_of, version)
