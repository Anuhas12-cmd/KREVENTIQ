"""Phase 12. Local observability and a deterministic retrieval benchmark."""
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import json
import time
from threading import Lock

BENCHMARK = [
    {"id": "hours", "question": "What are the library hours?", "sources": ["moonleaf.pdf"]},
    {"id": "books", "question": "How many books can I borrow?", "sources": ["moonleaf.pdf"]},
    {"id": "ebooks", "question": "How many e-books can I borrow?", "sources": ["digital_guide.pdf"]},
    {"id": "rooms", "question": "How long can I reserve study rooms?", "sources": ["moonleaf.pdf"]},
    {"id": "missing", "question": "What are the parking fees?", "sources": []},
]

class Telemetry:
    def __init__(self, path: Path):
        self.path, self.lock, self.events = path, Lock(), []
        if path.is_file():
            for line in path.read_text(encoding="utf-8").splitlines():
                try:
                    self.events.append(json.loads(line))
                except json.JSONDecodeError:
                    pass

    def record(self, **event):
        event = {"time": datetime.now(timezone.utc).isoformat(), **event}
        with self.lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(event) + chr(10))
            self.events.append(event)

    @staticmethod
    def _ratings(rows):
        return {e["answer_id"]: e["feedback"] for e in rows
                if e.get("answer_id") and e.get("feedback") in ("useful", "review")}

    def ratings(self):
        with self.lock:
            return self._ratings(self.events)

    def summary(self):
        with self.lock:
            rows = list(self.events)
        completed = [e for e in rows if e.get("status") and "feedback" not in e]
        latencies = [e["latency_ms"] for e in completed if isinstance(e.get("latency_ms"), (int, float))]
        hits = [e for e in completed if e.get("citations", 0) > 0]
        feedback = Counter(self._ratings(rows).values())
        p95 = sorted(latencies)[min(len(latencies) - 1, max(0, int(len(latencies) * .95) - 1))] if latencies else 0
        return {"requests": len(completed), "evidence_rate": round(len(hits) / len(completed), 3) if completed else 0,
                "citation_rate": round(sum(e.get("citations", 0) > 0 for e in completed) / len(completed), 3) if completed else 0,
                "avg_latency_ms": round(sum(latencies) / len(latencies)) if latencies else 0,
                "p95_latency_ms": round(p95), "modes": dict(Counter(e.get("mode", "unknown") for e in completed)),
                "feedback": {"useful": feedback["useful"], "review": feedback["review"],
                             "total": sum(feedback.values())},
                "recent": completed[-12:]}

    def benchmark(self, library):
        results = []
        for item in BENCHMARK:
            started = time.perf_counter()
            try:
                ranked = library.rank(item["question"], item["sources"] or None)
                found, expected = {p["source"] for _, p in ranked}, set(item["sources"])
                passed = (not expected and not found) or bool(expected & found)
                status, detail = ("pass", "Evidence source found.") if passed else ("miss", "Expected source was not ranked.")
            except Exception as exc:
                status, detail = "error", str(exc)
            results.append({**item, "status": status, "detail": detail,
                            "latency_ms": round((time.perf_counter() - started) * 1000)})
        passed = sum(r["status"] == "pass" for r in results)
        return {"passed": passed, "total": len(results), "accuracy": round(passed / len(results), 3), "results": results}
