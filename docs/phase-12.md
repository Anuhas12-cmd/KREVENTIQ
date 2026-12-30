# Phase 12 · Evaluation and observability

Open **Insights** in the sidebar to see local retrieval health. The dashboard runs five fixed benchmark questions against the bundled PDFs and displays requests, evidence rate, P95 latency and benchmark accuracy.

The backend records completed Search, Chat, streaming Chat and intelligence requests in a local JSONL file beside the local database. It stores the question, mode, status, citation count and timing. The file stays on this machine.

The benchmark is deterministic. It checks whether the expected PDF is ranked for four supported questions and whether an unrelated parking question returns no source. It measures retrieval coverage, not generated answer truth. The dashboard can be refreshed after using the workspace.

The API exposes GET /api/metrics and POST /api/evaluate. Both are local observability endpoints. They do not send documents, questions or metrics to an external service.

Important limits remain. The benchmark uses the sample library, and a perfect score does not establish accuracy on arbitrary PDFs. Telemetry is a local convenience and is not an access-control, privacy or production monitoring system. Delete the local telemetry file if you want to reset the counters.
