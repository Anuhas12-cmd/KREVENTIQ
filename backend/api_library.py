"""Shared retrieval state for the single-user local API."""

from collections import OrderedDict
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import pymupdf
from fastapi import HTTPException
from local_postgres import HOSTED

from conversation import focused_quote, resolve, subject
from evidence import choose, comparison_preview, generate_draft, pack, stream_draft, supported_lines
from hybrid import HybridSearch
from intelligence import Index, topics
from lexical import BM25, keywords
from process_documents import FOLDER, process_document
from semantic import Encoder, QUERY_PREFIX
from vector_store import VectorSearch, sync

MAX_BYTES = 10 * 1024 * 1024


def digest(data):
    return hashlib.sha256(data).hexdigest()


def parse_document(path, ocr_pages):
    try:
        if path.suffix.lower() == ".pdf":
            with pymupdf.open(path) as pdf:
                if not pdf.is_pdf or pdf.needs_pass:
                    raise ValueError
                if len(pdf) > 200:
                    raise HTTPException(413, "Limit uploads to 200 pages.")
        chunks = process_document(path, ocr_pages=ocr_pages)
    except (ValueError, RuntimeError, pymupdf.FileDataError, OSError, OverflowError) as exc:
        if "setup_ocr.py" in str(exc):
            raise HTTPException(422, str(exc)) from exc
        raise HTTPException(422, "Provide a readable PDF, DOCX, or UTF-8 text or Markdown file.") from exc
    if not chunks:
        raise HTTPException(422, "No readable text. Scanned pages may need OCR.")
    return chunks


class Library:
    def __init__(self, db, folder, snapshot):
        self.db, self.folder, self.snapshot = db, folder, snapshot
        self.encoder = Encoder()
        if not db.execute("SELECT to_regclass('passages')").fetchone()[0]:
            sync(db, json.loads(snapshot.read_text(encoding="utf-8")), self.encoder)
        db.execute("CREATE TABLE IF NOT EXISTS api_uploads (source text PRIMARY KEY, digest text NOT NULL)")
        db.execute("ALTER TABLE api_uploads ADD COLUMN IF NOT EXISTS ocr_pages integer NOT NULL DEFAULT 0")
        dense = VectorSearch(db, self.encoder)
        self.chunks = dense.passages()
        if HOSTED:
            self.restore_uploads()
        self.intelligence = Index(self.chunks)
        self._selection = None
        self.search = HybridSearch(dense, self.chunks)
        self.model = None
        self._ranked = OrderedDict()

    def restore_uploads(self):
        """Rebuild disposable hosted files from the same transaction as the vectors."""
        self.db.execute("ALTER TABLE api_uploads ADD COLUMN IF NOT EXISTS original bytea")
        for name, checksum, data in self.db.execute("SELECT source, digest, original FROM api_uploads"):
            if (Path(name).name != name or name.startswith(".") or not data
                    or digest(data) != checksum):
                raise ValueError("Invalid stored original")
            (self.folder / name).write_bytes(data)
        self.snapshot.write_text(json.dumps(self.chunks, ensure_ascii=False), encoding="utf-8")

    def documents(self):
        managed = dict(self.db.execute("SELECT source,ocr_pages FROM api_uploads"))
        pages = {}
        for c in self.chunks:
            pages.setdefault(c["source"], []).append(c["page"])
        return [dict(source=name, indexed_pages=len(set(numbers)), chunks=len(numbers), ocr_pages=managed.get(name,0),
                     removable=name in managed and len(pages) > 1)
                for name, numbers in sorted(pages.items())]

    def lookup(self, name):
        rows = [c for c in self.chunks if c["source"] == name]
        if not rows:
            raise HTTPException(404, "Document not indexed.")
        return rows

    def change(self, name, data=None):
        """Stage the original and JSON beside their destinations and roll back on errors."""
        target = self.folder / name
        original = self.snapshot.read_bytes()
        def ordered(rows):
            return sorted(rows, key=lambda c: (c["source"], c["page"], c["number"]))
        if ordered(json.loads(original)) != ordered(self.chunks):
            raise HTTPException(409, "JSON and database differ. Sync the index before editing.")
        with TemporaryDirectory(dir=self.folder) as work:
            staged = Path(work) / name
            if data is not None:
                if target.exists() or any(c["source"].casefold() == name.casefold() for c in self.chunks):
                    raise HTTPException(409, "This name is already in use.")
                staged.write_bytes(data)
                ocr_pages = []
                rows = self.chunks + parse_document(staged, ocr_pages)
            else:
                self.lookup(name)
                saved = self.db.execute("SELECT digest FROM api_uploads WHERE source=%s", (name,)).fetchone()
                if not saved:
                    raise HTTPException(403, "Only API uploads can be removed.")
                if target.is_symlink() or not target.is_file() or digest(target.read_bytes()) != saved[0]:
                    raise HTTPException(409, "The file changed outside the API.")
                rows = [c for c in self.chunks if c["source"] != name]
                if not rows:
                    raise HTTPException(409, "The index needs at least one document.")
            rows = ordered(rows)
            lexical = BM25(rows)
            intelligence = Index(rows)
            pending = Path(work) / "chunks.json"
            pending.write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
            moved = replaced = False
            try:
                with self.db.transaction():
                    sync(self.db, rows, self.encoder)
                    if data is not None:
                        self.db.execute("INSERT INTO api_uploads (source,digest,ocr_pages) VALUES (%s,%s,%s)",
                                        (name, digest(data), len(ocr_pages)))
                        if HOSTED:
                            self.db.execute("UPDATE api_uploads SET original=%s WHERE source=%s", (data, name))
                        staged.rename(target)
                    else:
                        self.db.execute("DELETE FROM api_uploads WHERE source=%s", (name,))
                        target.rename(staged)
                    moved = True
                    pending.replace(self.snapshot)
                    replaced = True
            except Exception:
                if moved:
                    if data is None:
                        staged.rename(target)
                    else:
                        target.rename(staged)
                if replaced:
                    self.snapshot.write_bytes(original)
                raise
            self._ranked.clear()
            self.chunks = rows
            self.intelligence = intelligence
            self._selection = None
            self.search.bm25 = lexical
            self.search.dense.count = len(rows)

    def scope(self, sources):
        """Cache one selected view under the API lock. Never widen a stale selection."""
        if sources is None:
            return self.chunks, self.search.bm25, self.intelligence
        names = frozenset(sources)
        if self._selection is None or self._selection[0] != names:
            rows = [c for c in self.chunks if c["source"] in names]
            if not rows or names != {c["source"] for c in rows}:
                raise HTTPException(409, "A selected document is unavailable. Update your sources to continue.")
            self._selection = (names, (rows, BM25(rows), Index(rows)))
        return self._selection[1]

    def rank(self, question, sources=None):
        _, lexical, _ = self.scope(sources)
        # One library instance per worker. The API lock serializes edits and reads.
        key = (question, frozenset(sources) if sources is not None else None)
        if key not in self._ranked:
            ranked = self.search.rank(question, sources=sources, lexical_index=lexical)
            self._ranked[key] = tuple(ranked)
            if len(self._ranked) > 128:
                self._ranked.popitem(last=False)
        self._ranked.move_to_end(key)
        return [(score, dict(passage)) for score, passage in self._ranked[key]]

    def ask(self, question, on_word=None, cancelled=lambda: False, *, context=None, sources=None):
        from grounding import validate_answer

        result = self._answer(question, on_word, cancelled, context=context, sources=sources)
        return validate_answer(result) if result is not None else None

    def _answer(self, question, on_word, cancelled, *, context, sources):
        passages, _, _ = self.scope(sources)
        if context and sources is not None and any(r.source not in sources for r in context.references):
            raise HTTPException(409, "The previous citation is outside your selected sources.")
        plan = resolve(question, context, passages)
        if plan.reason:
            return dict(status="insufficient_evidence", answer=plan.reason, citations=[])
        question = plan.question
        if plan.passage is None:
            ranked = self.rank(question, sources)
            if sources and len(topics(question)) == 1 and subject(question) in ("books", "e-books"):
                ranked = [(score, p) for score, p in ranked if subject(p["text"]) == subject(question)]
            if plan.label:
                ranked = [(score, p) for score, p in ranked
                          if subject(p["text"]) == subject(question)]
        else:
            # Evaluate only the chosen passage, even outside the global top three.
            text = plan.passage["text"]
            query, vector = self.encoder.encode([QUERY_PREFIX + question, text])
            ranked = [(float(query @ vector), plan.passage)]
            if subject(question) and subject(text) and subject(question) != subject(text):
                ranked = []
        matches, reason = choose(question, ranked, keywords)
        info = dict(context_label=plan.label, resolved_question=question) if plan.label else {}
        if cancelled():
            return
        if reason:
            return dict(status="insufficient_evidence", answer=reason, citations=[], **info)
        if plan.label and len(matches) == 1:
            quote = focused_quote(question, matches[0])
            if quote:
                return dict(status="answered", answer=f"[1] {quote}",
                            citations=[dict(id=1, **matches[0])], **info)
        if HOSTED:
            from hosted import generate
            kept = matches
            words = generate(question, kept, cancelled)
        else:
            if self.model is None:
                from llama_cpp import Llama
                self.model = Llama(model_path=str(FOLDER / ".models/model.gguf"), n_ctx=1024, verbose=False)
            kept, tokens = pack(self.model, question, matches)
            if len(kept) != len(matches):
                raise HTTPException(422, "Question and evidence exceed the context window.")
            words = stream_draft(self.model, tokens, cancelled) if on_word else None
        if on_word is None:
            draft = "".join(words) if HOSTED else generate_draft(self.model, tokens)
        else:
            draft = ""
            preview = True
            quote = comparison_preview(kept) if len(kept) > 1 else None
            for word in words:
                draft += word
                # Never preview invented numbers or model-generated citations.
                # For comparisons only show text copied in source order.
                if quote:
                    excerpt = quote(word, draft)
                    if excerpt:
                        on_word(excerpt)
                elif preview:
                    preview = bool(supported_lines(draft.strip(), kept))
                    if preview:
                        on_word(word)
            if cancelled():
                return
        lines = supported_lines(draft.strip(), kept)
        if not lines:
            return dict(status="insufficient_evidence", answer="I could not verify an answer.", citations=[], **info)
        return dict(status="comparison" if len(lines) > 1 else "answered",
                    answer="\n".join(f"[{i}] {line}" for i, line in enumerate(lines, 1)),
                    citations=[dict(id=i, **c) for i, c in enumerate(kept, 1)], **info)
