"""KREVENTIQ HTTP interface. Run python backend/api.py for local development."""

import asyncio
import os
import secrets
import base64
from contextlib import asynccontextmanager
from datetime import date
import json
import logging
import time
from pathlib import Path
from threading import Event, Lock
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse, Response, StreamingResponse
from filelock import Timeout
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api_library import Library, MAX_BYTES
from conversation import ChatContext
from local_postgres import HOSTED, ROOT, database
from process_documents import DOCUMENTS, OUTPUT, EXTENSIONS
from telemetry import Telemetry
from tool_benchmark import benchmark_tools


class Question(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    question: str = Field(min_length=1, max_length=1500, examples=["How many e-books can I borrow?"])
    sources: list[Annotated[str, Field(min_length=1, max_length=180)]] | None = Field(
        default=None, min_length=1, max_length=100, description="Exact indexed document names. Omit for all documents.")


class ChatQuestion(Question):
    context: ChatContext | None = None


class Passage(BaseModel):
    source: str
    page: int
    number: int
    text: str


class Match(Passage):
    score: float


Tool = Literal["verity", "chronos", "neuron"]


class AnalysisRequest(Question):
    mode: Tool
    as_of: date | None = None
    version: int | None = Field(default=None, ge=0)


class CombinedRequest(Question):
    modes: list[Tool] = Field(min_length=2, max_length=3)
    as_of: date | None = None
    version: int | None = Field(default=None, ge=0)


class Finding(BaseModel):
    label: str
    value: str
    passage: Passage
    effective: date | None = None
    expires: date | None = None
    version: int | None = None
    selected: bool | None = None
    header: Passage | None = None


class Analysis(BaseModel):
    status: Literal["unknown", "agreement", "conflict", "distinct", "revision", "historical", "connected"]
    summary: str
    items: list[Finding]


class ToolResult(BaseModel):
    mode: Tool
    analysis: Analysis


class Citation(Passage):
    id: int


class Answer(BaseModel):
    status: Literal["answered", "comparison", "insufficient_evidence"]
    answer: str
    support: Literal["quoted", "partial", "insufficient"] | None = None
    citations: list[Citation]
    context_label: str | None = None
    resolved_question: str | None = None


class Feedback(BaseModel):
    rating: Literal["useful", "review"]
    answer_id: str = Field(pattern=r"^[a-fA-F0-9-]{36}:[0-9]{1,9}$")


class Document(BaseModel):
    source: str
    indexed_pages: int
    chunks: int
    removable: bool
    ocr_pages: int = 0


def filename(name):
    if (not name or len(name) > 180 or name.startswith((".", " "))
            or Path(name).suffix.lower() not in EXTENSIONS or Path(name).is_reserved()
            or any(ord(c) < 32 or c in '<>:"/\\|?*' for c in name)):
        raise HTTPException(400, "Use a plain PDF, DOCX, TXT or Markdown filename without a directory.")
    return name


def create_app(root=ROOT, folder=DOCUMENTS, snapshot=OUTPUT):
    lock = Lock()

    @asynccontextmanager
    async def lifespan(app):
        try:
            with database(root) as db:
                app.state.library = Library(db, folder, snapshot)
                app.state.telemetry = Telemetry(root / "telemetry.jsonl")
                try:
                    yield
                finally:
                    with lock:
                        if app.state.library.model is not None:
                            app.state.library.model.close()
        except Timeout as exc:
            raise RuntimeError("Database busy. Exit the CLI chatbot or stop the other API first.") from exc

    app = FastAPI(title="KREVENTIQ", version="1.0.0", lifespan=lifespan,
                  description="Local document search and cited chat. Start with the sample question below.")
    origins = [f"http://{host}:{port}" for host in ("127.0.0.1", "localhost")
               for port in (5173, 8000)]
    hosts = ["localhost", "127.0.0.1", "testserver"]
    if HOSTED:
        origin = os.environ["WEB_ORIGIN"].rstrip("/")
        password = os.environ["WORKSPACE_PASSWORD"]
        if len(password) < 24 or not origin.startswith("https://"):
            raise RuntimeError("Configure HTTPS and a private workspace password of at least 24 characters.")
        origins = [origin]
        hosts = [os.environ["RENDER_EXTERNAL_HOSTNAME"]]
        credential = b"Basic " + base64.b64encode(("owner:" + password).encode())
    app.add_middleware(CORSMiddleware, allow_origins=origins,
                       allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    @app.exception_handler(Exception)
    async def request_failure(request: Request, exc: Exception):
        logging.error("Request failed (%s)", type(exc).__name__)
        return JSONResponse({"detail": "Unable to complete the request. Please retry."},
                            status_code=500, headers={"Cache-Control": "no-store"})

    @app.middleware("http")
    async def local_requests(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and origin not in origins:
            return JSONResponse({"detail": "Origin not allowed"}, status_code=403)
        if HOSTED and request.url.path != "/health":
            if not secrets.compare_digest(request.headers.get("authorization", "").encode(), credential):
                return JSONResponse({"detail": "Sign in to your workspace."}, status_code=401,
                                    headers={"WWW-Authenticate": 'Basic realm="KREVENTIQ"', "Cache-Control": "no-store"})
            if request.method in {"POST", "DELETE"} and not origin:
                return JSONResponse({"detail": "Missing origin"}, status_code=403)
        if request.method == "POST":
            length = request.headers.get("content-length", "")
            if not length.isdecimal():
                return JSONResponse({"detail": "Content-Length required"}, status_code=411)
            if int(length) > MAX_BYTES + 65536:
                return JSONResponse({"detail": "Request too large"}, status_code=413)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "private, no-store"
        return response

    @app.get("/", include_in_schema=False)
    def home():
        return RedirectResponse("/docs")

    @app.get("/health", tags=["System"])
    def health():
        return {"status": "ready", "retrieval": "hybrid"}

    @app.get("/api/documents", tags=["Documents"])
    def documents() -> list[Document]:
        with lock:
            return app.state.library.documents()

    @app.post("/api/documents", status_code=201, tags=["Documents"])
    def upload(file: UploadFile) -> Document:
        """Index a PDF, Word document, UTF-8 text or Markdown file."""
        name = filename(file.filename)
        data = file.file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "Document exceeds 10 MiB.")
        if name.lower().endswith(".pdf") and not data.startswith(b"%PDF-"):
            raise HTTPException(422, "Expected a PDF.")
        with lock:
            app.state.library.change(name, data)
            return next(d for d in app.state.library.documents() if d["source"] == name)

    @app.get("/api/documents/{name}/chunks", tags=["Documents"])
    def chunks(name: str) -> list[Passage]:
        with lock:
            return app.state.library.lookup(filename(name))

    @app.get("/api/documents/{name}/original", tags=["Documents"], response_class=Response)
    def original(name: str):
        with lock:
            app.state.library.lookup(filename(name))
            path = folder / name
            if not path.is_file() or path.is_symlink():
                raise HTTPException(404, "Original document unavailable.")
            return Response(path.read_bytes(), media_type="application/octet-stream", headers={
                "Content-Disposition": "attachment; filename*=UTF-8''" + quote(name, safe=""),
                "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})

    @app.get("/api/documents/{name}/pdf", tags=["Documents"],
             responses={200: {"content": {"application/pdf": {}}}}, response_class=Response)
    def pdf(name: str):
        if not name.lower().endswith(".pdf"):
            raise HTTPException(404, "PDF preview is available only for PDF files.")
        with lock:
            app.state.library.lookup(filename(name))
            path = folder / name
            if not path.is_file() or path.is_symlink():
                raise HTTPException(404, "Original PDF unavailable.")
            return Response(path.read_bytes(), media_type="application/pdf",
                            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})

    @app.delete("/api/documents/{name}", status_code=204, tags=["Documents"])
    def remove(name: str):
        """Remove an API upload and its index entries."""
        with lock:
            app.state.library.change(filename(name))
        return Response(status_code=204)

    @app.post("/api/search", tags=["Retrieval"])
    def search(body: Question) -> list[Match]:
        """Rank passages without generating a response. Scores are not probabilities."""
        with lock:
            started = time.perf_counter()
            rows = [dict(score=s, **c) for s, c in app.state.library.rank(body.question, body.sources)]
            app.state.telemetry.record(mode="search", question=body.question, status="completed",
                                       citations=len(rows), latency_ms=round((time.perf_counter()-started)*1000))
            return rows

    @app.get("/api/metrics", tags=["Observability"])
    def metrics():
        return app.state.telemetry.summary()

    @app.get("/api/feedback", tags=["Observability"])
    def ratings():
        return app.state.telemetry.ratings()

    @app.post("/api/feedback", status_code=204, tags=["Observability"])
    def feedback(body: Feedback):
        app.state.telemetry.record(answer_id=body.answer_id, feedback=body.rating)
        return Response(status_code=204)

    @app.post("/api/evaluate", tags=["Observability"])
    def evaluate():
        with lock:
            return app.state.telemetry.benchmark(app.state.library)

    @app.post("/api/evaluate/tools", tags=["Observability"])
    def evaluate_tools():
        """Check tool decisions and cited evidence without adding chat or search events."""
        with lock:
            return benchmark_tools(app.state.library)

    def analyze_tools(body: AnalysisRequest | CombinedRequest, modes: list[Tool]) -> list[ToolResult]:
        if "chronos" not in modes and (body.as_of or body.version is not None):
            raise HTTPException(422, "Date and version filters belong to Chronos.")
        with lock:
            library = app.state.library
            started = time.perf_counter()
            ranked = library.rank(body.question, body.sources)
            _, _, index = library.scope(body.sources)
            results = []
            for mode in modes:
                filters = (body.as_of, body.version) if mode == "chronos" else ()
                result = Analysis.model_validate(index.analyze(mode, body.question, ranked, *filters))
                results.append(ToolResult(mode=mode, analysis=result))
            statuses = {row.analysis.status for row in results}
            status = results[0].analysis.status
            if len(modes) > 1 and statuses != {"unknown"}:
                status = "partial" if "unknown" in statuses else "complete"
            app.state.telemetry.record(
                mode=modes[0] if len(modes) == 1 else "combined", question=body.question,
                status=status, citations=sum(len(row.analysis.items) for row in results),
                latency_ms=round((time.perf_counter() - started) * 1000))
            return results

    @app.post("/api/analyze", tags=["Intelligence"], response_model_exclude_none=True)
    def analyze(body: AnalysisRequest) -> Analysis:
        """Compare scoped claims, look up a revision or follow a cited relationship path."""
        return analyze_tools(body, [body.mode])[0].analysis

    @app.post("/api/analyze/combined", tags=["Intelligence"], response_model_exclude_none=True)
    def combined(body: CombinedRequest) -> list[ToolResult]:
        """Run distinct tools against one ranked document snapshot."""
        if len(set(body.modes)) != len(body.modes):
            raise HTTPException(422, "Choose distinct tools.")
        if "chronos" in body.modes and not body.as_of:
            raise HTTPException(422, "Choose an effective date for Chronos.")
        return analyze_tools(body, body.modes)

    @app.post("/api/chat", tags=["Retrieval"], response_model_exclude_none=True)
    def chat(body: ChatQuestion) -> Answer:
        """Ask a standalone question or send bounded references for a follow-up."""
        started = time.perf_counter()
        with lock:
            result = app.state.library.ask(body.question, context=body.context, sources=body.sources)
        app.state.telemetry.record(mode="chat", question=body.question, status=result["status"],
                                   citations=len(result.get("citations", [])),
                                   latency_ms=round((time.perf_counter()-started)*1000))
        return result

    @app.post("/api/chat/stream", tags=["Retrieval"], response_class=StreamingResponse,
              responses={200: {"content": {"application/x-ndjson": {}}}})
    async def stream_chat(body: ChatQuestion):
        """Stream provisional word events, then one final answer or error as NDJSON."""
        loop = asyncio.get_running_loop()
        queue = asyncio.Queue()
        stopped = Event()

        def emit(event):
            if not stopped.is_set():
                loop.call_soon_threadsafe(queue.put_nowait, event)

        def generate():
            # Keep the model on one worker. The answer token budget bounds the
            # queue, so a slow client never holds the library lock during I/O.
            try:
                started = time.perf_counter()
                with lock:
                    if stopped.is_set():
                        return
                    result = app.state.library.ask(
                        body.question, lambda word: emit({"type": "word", "text": word}),
                        stopped.is_set, context=body.context, sources=body.sources)
                if result is not None:
                    app.state.telemetry.record(mode="chat_stream", question=body.question, status=result["status"],
                                               citations=len(result.get("citations", [])),
                                               latency_ms=round((time.perf_counter()-started)*1000))
                    emit({"type": "final", "answer": Answer.model_validate(result).model_dump(exclude_none=True)})
            except HTTPException as exc:
                emit({"type": "error", "detail": exc.detail})
            except Exception:
                logging.exception("Chat generation failed")
                emit({"type": "error", "detail": "Generation failed. Please try again."})

        async def events():
            worker = loop.run_in_executor(None, generate)
            try:
                while True:
                    event = await queue.get()
                    yield json.dumps(event, ensure_ascii=False) + "\n"
                    if event["type"] != "word":
                        break
            finally:
                stopped.set()
                worker.cancel()

        return StreamingResponse(events(), media_type="application/x-ndjson",
                                 headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
