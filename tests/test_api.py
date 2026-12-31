"""Integration tests use copies of the fixtures and a temporary PostgreSQL cluster."""

import json
from io import BytesIO
from zipfile import ZipFile
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
import pymupdf

from api import create_app
from process_documents import DOCUMENTS, process_folder


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        base = Path(cls.temp.name)
        cls.folder = base / "documents"
        cls.folder.mkdir()
        for name in ("moonleaf.pdf", "digital_guide.pdf"):
            copyfile(DOCUMENTS / name, cls.folder / name)
        cls.snapshot = base / "chunks.json"
        cls.snapshot.write_text(json.dumps(process_folder(cls.folder)), encoding="utf-8")
        cls.app = create_app(base / "db", cls.folder, cls.snapshot)
        cls.client = cls.enterClassContext(TestClient(cls.app))
        with pymupdf.open() as doc:
            doc.new_page().insert_text((45, 60), "Equipment KRV-7292 requires a green adapter.")
            cls.pdf = doc.tobytes()

    def upload(self, name, data):
        return self.client.post("/api/documents", files={"file": (name, data, "application/pdf")})

    def test_docs_and_health(self):
        self.assertEqual(self.client.get("/health").json()["status"], "ready")
        self.assertEqual(self.client.get("/docs").status_code, 200)
        self.assertIn("/api/chat", self.client.get("/openapi.json").json()["paths"])
        docs = self.client.get("/api/documents").json()
        self.assertEqual(sum(d["chunks"] for d in docs), 5)
        self.assertEqual(self.client.delete("/api/documents/moonleaf.pdf").status_code, 403)

    def test_feedback(self):
        from telemetry import Telemetry

        before = self.client.get("/api/metrics").json()
        key = "83a09713-4275-4998-b3d8-b1ed776ed676:"
        for index, rating in [(0, "useful"), (0, "useful"), (1, "useful"), (0, "review")]:
            response = self.client.post("/api/feedback", json={"answer_id": key + str(index), "rating": rating})
            self.assertEqual(response.status_code, 204)
        for answer_id, rating in [(key + "0", "unknown"), ("bad", "review")]:
            self.assertEqual(self.client.post("/api/feedback", json={
                "answer_id": answer_id, "rating": rating}).status_code, 422)
        before["feedback"] = {"total": 2, "useful": 1, "review": 1}
        self.assertEqual(self.client.get("/api/metrics").json(), before)
        self.assertEqual(self.client.get("/api/feedback").json(), {key + "0": "review", key + "1": "useful"})
        self.assertEqual(Telemetry(self.app.state.telemetry.path).summary(), before)

    def test_tool_benchmark(self):
        metrics = self.client.get("/api/metrics").json()
        documents = self.client.get("/api/documents").json()
        result = self.client.post("/api/evaluate/tools").json()
        self.assertEqual(result["total"], 9)
        self.assertEqual(result["passed"], 9, [r["question"] for r in result["results"] if r["status"] != "pass"])
        self.assertEqual(result["errors"], 0)
        self.assertEqual(self.client.get("/api/metrics").json(), metrics)
        self.assertEqual(self.client.get("/api/documents").json(), documents)

    def test_chat(self):
        result = self.client.post("/api/chat", json={"question": "Compare borrowing policies for physical books and e-books."}).json()
        self.assertEqual(result["status"], "comparison")
        self.assertEqual({c["source"] for c in result["citations"]}, {"moonleaf.pdf", "digital_guide.pdf"})
        self.assertIn("3 e-books", result["answer"])
        self.assertIn("5 books", result["answer"])
        result = self.client.post("/api/chat", json={"question": "What are the parking fees?"}).json()
        self.assertEqual(result["citations"], [])
        self.assertEqual(result["status"], "insufficient_evidence")

    def test_word_text_markdown_and_scans(self):
        word = BytesIO()
        with ZipFile(word, "w") as archive:
            archive.writestr("word/document.xml", """
                <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:body><w:p><w:r><w:t>Inventory</w:t><w:br w:type="page"/></w:r></w:p>
                <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Adapter KRV-8712 is green.</w:t>
                </w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>""")
        with pymupdf.open() as src, pymupdf.open() as mixed:
            page = src.new_page()
            page.insert_text((60, 120), "Library hours start at nine on weekdays.", fontsize=20)
            mixed.new_page().insert_text((45, 60), "First page with digital text.")
            scan = mixed.new_page()
            scan.insert_image(scan.rect, stream=page.get_pixmap().tobytes())
            pdf = mixed.tobytes()
        for name, data, query, page in [
            ("notes.TXT", "Résumé\fAdapter KRV-8712 is green.".encode("utf-8-sig"), "KRV-8712", 2),
            ("guide.md", b"# Equipment\n\nAdapter KRV-8712 is green.", "KRV-8712", 1),
            ("word.docx", word.getvalue(), "KRV-8712", 2),
            ("scan.pdf", pdf, "Library hours", 2),
        ]:
            with self.subTest(name=name):
                path = "/api/documents/" + name
                response = self.upload(name, data)
                self.assertEqual(response.status_code, 201, response.text)
                try:
                    self.assertEqual(response.json()["ocr_pages"], int(name == "scan.pdf"))
                    original = self.client.get(path + "/original")
                    self.assertEqual(original.content, data)
                    self.assertIn("attachment", original.headers["content-disposition"])
                    if name != "scan.pdf":
                        self.assertEqual(self.client.get(path + "/pdf").status_code, 404)
                    hits = self.client.post("/api/search", json={"question": query, "sources": [name]}).json()
                    self.assertEqual((hits[0]["source"], hits[0]["page"]), (name, page))
                    self.assertIn(query, hits[0]["text"])
                finally:
                    self.assertEqual(self.client.delete(path).status_code, 204)

    def test_reject_invalid_documents(self):
        before = self.snapshot.read_bytes()
        for name, data in [("bad.txt", b"\x00\xff"), ("empty.md", b"  "),
                           ("fake.docx", b"plain text"), ("fake.txt", self.pdf)]:
            self.assertEqual(self.upload(name, data).status_code, 422)
            self.assertFalse((self.folder / name).exists())
        self.assertEqual(self.snapshot.read_bytes(), before)

    def test_document_lifecycle(self):
        path = "/api/documents/equipment.pdf"
        q = {"question": "Adapter for KRV-7292?"}
        result = self.upload("equipment.pdf", self.pdf)
        self.assertEqual(result.status_code, 201, result.text)
        self.assertTrue(result.json()["removable"])
        self.assertEqual(self.upload("equipment.pdf", self.pdf).status_code, 409)
        self.assertEqual(self.client.get(path + "/pdf").content, self.pdf)
        self.assertEqual(self.client.get(path + "/chunks").json()[0]["page"], 1)
        self.assertEqual(self.client.post("/api/search", json=q).json()[0]["source"], "equipment.pdf")
        scoped = dict(q, sources=["equipment.pdf"])
        self.assertEqual(self.client.post("/api/search", json=scoped).json()[0]["source"], "equipment.pdf")
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.post("/api/search", json=scoped).status_code, 409)
        self.assertFalse((self.folder / "equipment.pdf").exists())
        self.assertEqual(self.client.post("/api/search", json=q).json(), [])
        self.assertEqual(self.client.get(path + "/pdf").status_code, 404)
        self.assertEqual(len(json.loads(self.snapshot.read_text())), 5)

    def test_scope_validation(self):
        for sources, status in [([], 422), ([""], 422), (["moonleaf.pdf", "missing.pdf"], 409)]:
            response = self.client.post("/api/search", json=dict(question="books", sources=sources))
            self.assertEqual(response.status_code, status)

    def test_scoped_retrieval_and_streaming(self):
        q = dict(question="How many e-books can I borrow?", sources=["moonleaf.pdf"])
        matches = self.client.post("/api/search", json=q).json()
        self.assertTrue(matches)
        self.assertEqual({m["source"] for m in matches}, {"moonleaf.pdf"})
        self.assertEqual(self.client.post("/api/chat", json=q).json()["status"], "insufficient_evidence")
        q["sources"] = ["digital_guide.pdf"]
        events = self.client.post("/api/chat/stream", json=q)
        final = json.loads(list(events.iter_lines())[-1])["answer"]
        self.assertIn("3 e-books", final["answer"])
        self.assertEqual({m["source"] for m in final["citations"]}, set(q["sources"]))
        q["sources"].append("moonleaf.pdf")
        q["question"] = "Compare borrowing policies for physical books and e-books."
        answer = self.client.post("/api/chat", json=q).json()
        self.assertEqual({m["source"] for m in answer["citations"]}, set(q["sources"]))

    def test_tools_obey_selection(self):
        for mode, question in [("verity", "Compare book and e-book limits"),
                               ("chronos", "What are the e-book limits?"),
                               ("neuron", "How can I claim an e-book?")]:
            body = dict(mode=mode, question=question, sources=["moonleaf.pdf"])
            if mode == "chronos":
                body["as_of"] = "2024-06-01"
            data = self.client.post("/api/analyze", json=body).json()
            self.assertEqual(data["status"], "unknown")
            self.assertTrue(all(item["passage"]["source"] == "moonleaf.pdf" for item in data["items"]))

    def stream(self, question):
        response = self.client.post("/api/chat/stream", json={"question": question})
        self.assertEqual(response.status_code, 200)
        self.assertIn("application/x-ndjson", response.headers["content-type"])
        return [json.loads(line) for line in response.iter_lines()]

    def test_live_words_and_citations(self):
        events = self.stream("What are the library hours?")
        self.assertGreater(len(events), 2)
        self.assertEqual(events[-1]["type"], "final")
        answer = events[-1]["answer"]
        self.assertEqual(answer["answer"], "[1] " + "".join(e["text"] for e in events[:-1]))
        self.assertEqual(answer["citations"][0]["source"], "moonleaf.pdf")
        events = self.stream("What are the parking fees?")
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["answer"]["status"], "insufficient_evidence")

    def test_conversation(self):
        import hashlib
        first = self.client.post("/api/chat", json={"question": "How many books can I borrow?"}).json()
        row = first["citations"][0]
        ref = {k: row[k] for k in ("source", "page", "number")}
        ref["digest"] = hashlib.sha256(row["text"].encode()).hexdigest()
        ctx = dict(kind="follow_up", references=[ref], previous_question="How many books can I borrow?")
        body = dict(question="When are they due?", context=ctx)
        reply = self.client.post("/api/chat", json=body).json()
        self.assertIn("14 days", reply["answer"])
        self.assertEqual(reply["citations"][0], row)
        body["question"] = "What about e-books?"
        events = self.client.post("/api/chat/stream", json=body)
        reply = json.loads(list(events.iter_lines())[-1])["answer"]
        self.assertIn("3 e-books", reply["answer"])
        self.assertEqual(reply["citations"][0]["source"], "digital_guide.pdf")
        ctx["kind"] = "passage"
        excluded = dict(body, sources=["digital_guide.pdf"])
        self.assertEqual(self.client.post("/api/chat", json=excluded).status_code, 409)
        body["question"] = "How many e-books can I borrow?"
        self.assertEqual(self.client.post("/api/chat", json=body).json()["citations"], [])
        ref["digest"] = "0"*64
        self.assertEqual(self.client.post("/api/chat", json=body).status_code, 409)
        self.assertIn('"type": "error"', self.client.post("/api/chat/stream", json=body).text)

    def test_streamed_comparison(self):
        events = self.stream("Compare borrowing policies for physical books and e-books.")
        final = events[-1]["answer"]
        self.assertEqual(final["status"], "comparison")
        self.assertEqual(len(final["citations"]), 2)
        self.assertIn("5 books", final["answer"])
        self.assertIn("3 e-books", final["answer"])
        preview = "".join(event["text"] for event in events[:-1])
        self.assertTrue(preview)
        for excerpt, citation in zip(preview.splitlines(), final["citations"]):
            self.assertTrue(citation["text"].startswith(excerpt))
        self.assertNotIn("3\nBorrowing", preview)

    def test_invalid_draft_never_committed(self):
        with patch("api_library.stream_draft", return_value=iter(["Open", " at", " 999", " AM"])):
            events = self.stream("What are the library hours?")
        self.assertNotIn("999", str(events))
        self.assertEqual(events[-1]["answer"]["status"], "insufficient_evidence")
        self.assertEqual(events[-1]["answer"]["citations"], [])

    def test_validation(self):
        self.assertEqual(self.upload("bad.pdf", b"invalid").status_code, 422)
        self.assertEqual(self.upload("../escape.pdf", self.pdf).status_code, 400)
        self.assertEqual(self.client.post("/api/chat", json={"question": " "}).status_code, 422)
        self.assertEqual(self.client.get("/api/documents", headers={"Origin":"https://example.com"}).status_code, 403)
        self.assertEqual(self.client.get("/api/documents", headers={"Origin":"http://localhost:5173"}).headers["access-control-allow-origin"], "http://localhost:5173")

    def test_failed_indexing(self):
        initial = self.snapshot.read_bytes()
        with patch("api_library.sync", side_effect=ValueError("simulated failure")):
            with self.assertRaises(ValueError):
                self.upload("failed.pdf", self.pdf)
        self.assertFalse((self.folder / "failed.pdf").exists())
        self.assertEqual(self.snapshot.read_bytes(), initial)

    def test_hosted_restore(self):
        library = self.app.state.library
        with patch("api_library.HOSTED", True):
            library.restore_uploads()
            data = b"Public sample for persistence."
            self.assertEqual(self.upload("restore.txt", data).status_code, 201)
            try:
                path = self.folder / "restore.txt"
                path.unlink()
                library.restore_uploads()
                self.assertEqual(path.read_bytes(), data)
            finally:
                self.client.delete("/api/documents/restore.txt")

    def test_rank_cache(self):
        library = self.app.state.library
        q = "How many books may I borrow at a time?"
        with patch.object(library.search, "rank", wraps=library.search.rank) as rank:
            first = library.rank(q)
            self.assertTrue(first)
            first[0][1]["text"] = "changed"
            self.assertNotEqual(library.rank(q)[0][1]["text"], "changed")
            library.rank(q, ["moonleaf.pdf"])
            self.assertEqual(rank.call_count, 2)
            self.assertEqual(self.upload("new-cache.txt", b"Library reading room.").status_code, 201)
            try:
                library.rank(q)
                self.assertEqual(rank.call_count, 3)
            finally:
                self.client.delete("/api/documents/new-cache.txt")
            library.rank(q)
            self.assertEqual(rank.call_count, 4)

    def test_combined(self):
        url = "/api/analyze/combined"
        body = dict(question="As of 2024-05-01, do book and e-book limits conflict and how are members connected to the waiting list?",
                    modes=["chronos", "verity", "neuron"], as_of="2024-05-01")
        library = self.app.state.library
        telemetry = self.app.state.telemetry
        before = telemetry.summary()["requests"]
        with patch.object(library, "rank", wraps=library.rank) as rank:
            rows = self.client.post(url, json=body).json()
            self.assertEqual(telemetry.summary()["requests"], before + 1)
            self.assertEqual(telemetry.summary()["recent"][-1]["status"], "partial")
            rank.assert_called_once_with(body["question"], None)
        self.assertEqual([row["mode"] for row in rows], body["modes"])
        self.assertEqual([row["analysis"]["status"] for row in rows], ["unknown", "distinct", "connected"])
        rows = self.client.post(url, json=dict(body, sources=["moonleaf.pdf"])).json()
        self.assertEqual({i["passage"]["source"] for r in rows for i in r["analysis"]["items"]}, {"moonleaf.pdf"})
        for overrides in (dict(modes=["neuron"]), dict(modes=["verity", "verity"]),
                          dict(as_of=None), dict(modes=["verity", "neuron"]), dict(modes=["chat", "verity"])):
            self.assertEqual(self.client.post(url, json=dict(body, **overrides)).status_code, 422)

    def test_intelligence(self):
        def query(mode, question, **filters):
            res = self.client.post("/api/analyze", json=dict(mode=mode, question=question, **filters))
            self.assertEqual(res.status_code, 200)
            return res.json()

        limits = query("verity", "Do the limits of five and three conflict?")
        self.assertEqual(limits["status"], "distinct")
        self.assertEqual({row["value"] for row in limits["items"]}, {"5 books", "3 e-books"})
        path = query("neuron", "How does a member get an e-book when all copies are on loan?")
        self.assertEqual(len(path["items"]), 4)
        self.assertIn("48 hours", path["summary"])
        self.assertEqual({i["passage"]["number"] for i in path["items"]}, {1, 2})

        def past(day):
            return query("chronos", "What was the book limit?", as_of=day)

        self.assertEqual(past("2024-01-01")["status"], "unknown")
        files = sorted((Path(__file__).resolve().parents[1] / "docs/samples").glob("moonleaf-policy-v*.pdf"))
        self.assertEqual(len(files), 2)
        try:
            for pdf in files:
                self.assertEqual(self.upload(pdf.name, pdf.read_bytes()).status_code, 201)
            self.assertIn("4 books", past("2024-03-01")["summary"])
            self.assertIn("7 books", past("2025-03-01")["summary"])
        finally:
            for pdf in files:
                self.client.delete("/api/documents/" + pdf.name)
        self.assertEqual(past("2025-03-01")["status"], "unknown")
        invalid = dict(mode="chronos", question="Book limit", as_of="2024-02-31")
        self.assertEqual(self.client.post("/api/analyze", json=invalid).status_code, 422)
