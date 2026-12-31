<p align="center">
  <img src="docs/assets/hero.svg" width="100%" alt="KREVENTIQ — Follow an answer back to its source." />
</p>

<h1 align="center">KREVENTIQ</h1>

<p align="center">
  <strong>Learn retrieval-augmented generation by following the evidence.</strong><br>
  Ask questions across local documents, compare claims, and trace each finding back to its source.
</p>

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#web-workspace">Workspace</a> ·
  <a href="#local-api">API</a> ·
  <a href="#persistent-search">Database</a> ·
  <a href="#semantic-search-experiment">Semantic search</a> ·
  <a href="#chunking-experiment">Chunking</a> ·
  <a href="#three-rag-systems">Three RAG systems</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#project-layout">Layout</a> ·
  <a href="docs/deployment.md">Deployment</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-326e9b?logo=python&amp;logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/API-FastAPI-07776c" alt="FastAPI">
  <img src="https://img.shields.io/badge/PDF-PyMuPDF-147764" alt="PDF extraction with PyMuPDF">
  <img src="https://img.shields.io/badge/PostgreSQL_16-pgvector-336791?logo=postgresql&amp;logoColor=white" alt="PostgreSQL 16 with pgvector">
  <img src="https://img.shields.io/badge/Qwen2.5-0.5B-6954ac" alt="Qwen2.5 0.5B">
  <img src="https://img.shields.io/badge/API_key-none_required-155d68" alt="No API key required">
</p>

## Demo

**How many books can I borrow?** The [Moonleaf handbook](documents/moonleaf.pdf) says five. The [digital guide](documents/digital_guide.pdf) says three. Both answers make sense once you know which one covers e-books.

Ask the chatbot to compare the policies. This excerpt comes from the bundled PDFs.

```text
You: Compare the borrowing policies for physical books and e-books.
Context: 159 prompt tokens + 160 reserved / 1024

KREVENTIQ | Source comparison (quoted passages)
[1] MOONLEAF / DIGITAL SERVICES Borrowing e-books Members can borrow up to 3 e-books at a time. Digital loans expire automatically after 21 days.
[2] Borrowing limit Each member may borrow up to 5 books at a time. Books are due 14 days after checkout.

Sources
[1] digital_guide.pdf | Page 1 | Chunk 1
[2] moonleaf.pdf | Page 2 | Chunk 1
```

### Try a combined answer

In the [web workspace](#web-workspace), leave **Auto** selected and ask the following question using the two bundled guides.

> As of 2024-05-01, do book and e-book limits conflict and how are members connected to the waiting list?

**Chronos** leaves the historical limit unresolved because neither guide has an effective date. **Verity** explains why five physical books and three e-books can both be correct. **Neuron** traces the steps from membership to the waiting list and the 48-hour claim window.

Expand **View evidence** under each finding to inspect its passages. The [Phase 26 guide](docs/phase-26.md) explains how the three tools share a retrieval pass and how to export the answer.

## Quick start

Tested with Python 3.12 on Windows. Use PowerShell with Git and [uv](https://docs.astral.sh/uv/) installed. The PDF example runs without a model download.

### 1. Process the sample PDFs

```powershell
git clone https://github.com/Anuhas12-cmd/KREVENTIQ.git
cd KREVENTIQ
uv venv --python 3.12 .venv
uv pip install pymupdf==2.3
.\.venv\Scripts\python.exe backend/process_documents.py
```

The two sample PDFs produce **four pages and five chunks**. Open `data/chunks.json` and look for this passage.

```json
{
  "source": "moonleaf.pdf",
  "page": 2,
  "number": 1,
  "text": "Borrowing limit Each member may borrow up to 5 books at a time. Books are due 14 days after checkout."
}
```

For the command-line workflow, add a text PDF, TXT or Markdown file to [documents/](documents/) and rerun the command. DOCX requires the API dependencies. Each run replaces `data/chunks.json`. The script reports unreadable files and pages without extractable text. For scanned PDFs, follow the [English OCR setup](docs/phase-24.md) first. The cleaner recognizes the sample handbook's headers and footers, so inspect the output for other layouts.

<details>
<summary><b>2. Add hybrid search and local chat · about 716 MB of models</b></summary>


The Windows setup includes PostgreSQL and pgvector. No separate database installation or Docker setup is required. First, download the embedding model and reranker, then build the index.

```powershell
uv pip install -r requirements/requirements-semantic.txt -r requirements/requirements-db.txt
.\.venv\Scripts\python.exe backend/hybrid.py
.\.venv\Scripts\python.exe backend/vector_store.py
```

With the sample PDFs, the first run prints `Embedded 5 | Reused 0 | Removed 0`. Run the last command again to check that the index persists. You should see `Embedded 0 | Reused 5 | Removed 0`.

Next, install the CPU runtime and download the [Qwen2.5 0.5B Instruct GGUF model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (about 491 MB). The checksum verifies the model file.

```powershell
uv pip install --only-binary :all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.21
curl.exe -fLsS --retry 2 https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf -o .models/model.gguf
if ((Get-FileHash .models/model.gguf).Hash -ne '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') { throw 'Model verification failed' }
.\.venv\Scripts\python.exe backend/pdf_chat.py
```

Run the question from the [demo](#demo). Type `exit` to quit. If the model reports a smaller context window, the demo intentionally uses 1,024 tokens.

</details>

## Web workspace

Complete both [quick start](#quick-start) steps and start the [local API](#local-api). Leave it running. In a second PowerShell window, start from the repository root with Node.js and npm installed.

```powershell
cd frontend
npm ci
npm run dev
```

Open [KREVENTIQ](http://127.0.0.1:5173). Choose **Documents** to upload a file, or use the sample guides already indexed. **Choose sources** limits retrieval to the documents you select. Start a new chat to try [Auto routing](docs/phase-25.md), or choose Chat, Search or an individual tool manually.

The workspace saves conversations in this browser. Download a [Markdown report](docs/phase-13.md) or an [offline HTML report](docs/phase-23.md) to keep the findings and their sources. Saved reports can contain private excerpts.

## Local API

Complete both quick start steps first. Type `exit` in the terminal chatbot before starting FastAPI. The CLI and API share one database lock. Run a single worker.

```powershell
uv pip install -r requirements/requirements-api.txt
.\.venv\Scripts\python.exe backend/api.py
```

Open [interactive API docs](http://127.0.0.1:8000/docs) or use a second PowerShell window.

```powershell
$body = @{ question = "How many e-books can I borrow?" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/chat -ContentType application/json -Body $body | ConvertTo-Json -Depth 5
```

| Method | Route | Result |
| --- | --- | --- |
| GET | `/health` | Service status and retrieval mode |
| GET | `/api/documents` | Sources, indexed pages, chunk counts and removal eligibility |
| POST | `/api/documents` | Upload one PDF, DOCX, TXT or Markdown file using multipart field `file` and refresh search |
| GET | `/api/documents/{name}/original` | Download the original document |
| GET | `/api/documents/{name}/pdf` | Original PDF. Append `#page=2` in a PDF viewer to jump to page 2. |
| GET | `/api/documents/{name}/chunks` | Passages with page and chunk numbers |
| DELETE | `/api/documents/{name}` | Delete an unchanged API upload and its index entries. The last document is protected. |
| POST | `/api/search` | Up to three hybrid candidates and scores, without generation |
| POST | `/api/chat` | Answer, status and numbered source excerpts |
| POST | `/api/chat/stream` | Stream chat responses as newline-delimited JSON |
| POST | `/api/analyze` | Run one of `verity`, `chronos` or `neuron` |
| POST | `/api/analyze/combined` | Run two or three distinct tools on one ranked document snapshot |

Query routes accept a `question` of 1–1,500 characters and an optional `sources` list of indexed filenames. Chat can include follow-up context. To reproduce the combined demo, send this JSON to `/api/analyze/combined`.

```json
{
  "question": "As of 2024-05-01, do book and e-book limits conflict and how are members connected to the waiting list?",
  "modes": ["chronos", "verity", "neuron"],
  "as_of": "2024-05-01"
}
```

The combined endpoint requires `as_of` when Chronos is selected. The date and optional `version` apply only to Chronos. Verity and Neuron use the full selected document scope across dates.

**Local development only.** This single-user API has no authentication. Keep it on loopback with trusted files. Browser access is restricted to localhost and 127.0.0.1 on ports 8000 and 5173. Uploads are limited to 10 MiB per file and 200 pages per PDF. See [document formats and OCR](docs/phase-24.md) for details. Duplicate names are rejected. Uploads and removals update JSON, PostgreSQL and BM25 immediately. Avoid external file changes while the server is active. Stop it with Ctrl+C.

For the full suite, install the API dependencies and models first. The integration tests use temporary databases and copies of the bundled PDFs.

## Evidence and citations

The [support check](backend/grounding.py) distinguishes **Direct excerpt** from **Generated answer**. Generated text passes basic checks for shared terms, numbers and units. Unsupported drafts can be withheld. These labels describe evidence, and do not measure the probability that an answer is correct.

[The evidence layer](backend/evidence.py) handles both PostgreSQL and in-memory semantic chat. The keyword mode remains a Phase 2 baseline.

- **Selection.** English cues like “compare” or “and” allow multiple passages. The selector removes exact duplicates, favors new query terms and can include another closely ranked document. It can miss evidence outside the top three.
- **Context.** The program tokenizes the actual Qwen prompt and reserves 160 of its 1,024 tokens for output. If the chosen evidence cannot fit together, it asks for a narrower question.
- **Attribution.** Each bracketed number maps to a filename, page and chunk from the index. For comparisons the program includes the original wording through the last selected or numerical sentence. This can include extra details. If Qwen swaps the limits, its unsupported rewrite never replaces the quoted text.
- **Missing evidence.** Try asking about Sunday hours or late fees. A short list of explicit terms helps detect missing details. The single-source guard also rejects invented digits and numeric citation IDs. These checks cannot establish that every generated claim is correct.

## Persistent search

[vector_store.py](backend/vector_store.py) indexes the latest `data/chunks.json` in PostgreSQL 16 with pgvector. The first sample run embeds five passages. A second run reuses all five. Each row stores its document name, page, chunk number, text, content hash, encoder version and 384-dimensional vector.

**For everyday use**, start chat with `.\.venv\Scripts\python.exe backend/pdf_chat.py`. The saved index survives restarts.

**After changing PDFs**, exit chat and rebuild the JSON. Check for skipped files before running the indexer. It removes any passages missing from a nonempty snapshot.

```powershell
.\.venv\Scripts\python.exe backend/process_documents.py
.\.venv\Scripts\python.exe backend/vector_store.py
.\.venv\Scripts\python.exe backend/pdf_chat.py
```

The indexer rejects empty snapshots to protect the last working index. Updated text and encoder changes trigger re-embedding. A failed sync rolls back the transaction.

| Mode | How it searches |
| --- | --- |
| `pdf_chat.py` | Combines pgvector and BM25, then reranks locally. |
| `pdf_chat.py --semantic` | PostgreSQL orders by cosine distance and returns up to three passages. |
| `pdf_chat.py --memory` | Rebuilds vectors from JSON and compares every passage with NumPy. |
| `pdf_chat.py --keyword` | Counts shared words in JSON without an embedding model. |

The HNSW index supports approximate nearest-neighbor search. PostgreSQL may choose an exact scan for small collections. The [integration tests](tests/test_vector_store.py) explicitly exercise the index and compare its top three results to exact search on the sample questions. Run all tests with `.\.venv\Scripts\python.exe -m unittest -v`.

**Local development on Windows.** [local_postgres.py](backend/local_postgres.py) starts a password-authenticated, loopback-only server on demand and stops it on normal exit. Run one database command at a time. The database, log and generated password stay under `%LOCALAPPDATA%\KREVENTIQ\postgres-16` in a folder keyed to the checkout path. Moving the checkout creates a separate index. The bundled PostgreSQL 16.2 and pgvector 0.6.2 are for this local exercise. Use a maintained server for deployment.

## Hybrid retrieval

1. **Find candidates.** PostgreSQL returns up to 12 semantic matches. At startup, BM25 builds an in-memory word index from the same saved passages. It returns up to 12 matches, giving weight to uncommon terms.
2. **Merge lists.** Reciprocal rank fusion adds `1 / (10 + rank)` per list for each unique passage. Up to 12 candidates survive. Letter-led codes containing digits, such as `KRV-7292`, require an exact token match.
3. **Rerank.** The [MiniLM cross-encoder](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2) reads each question and candidate together. The final score blends semantic similarity, rank votes and the model output. It can exceed 1 and is not a probability.
4. **Choose evidence.** The top three results go through the existing citation and evidence checks. Try *How much time do I get to pick up a hold?* and compare with `--semantic`.

The reranker adds CPU work and BM25 keeps passage text in RAM. The weights were tuned on the sample library. For a larger collection, measure latency, memory use and retrieval quality on separate questions.

## Semantic search experiment

[BAAI/bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5) encodes English text locally via ONNX Runtime. Run `hybrid.py` once to download and verify both retrieval models and their shared tokenizer. [Qwen](backend/kreventiq.py) writes the response using the retrieved passage.

```powershell
.\.venv\Scripts\python.exe backend/evaluate.py
.\.venv\Scripts\python.exe -m unittest -v
.\.venv\Scripts\python.exe backend/pdf_chat.py --keyword
```

| Sample check | Keyword | Semantic | Hybrid |
| --- | ---: | ---: | ---: |
| Single correct passage selected | 9/13 | 11/13 | 12/13 |
| Unrelated questions skipped | 4/4 | 4/4 | 4/4 |

[Evaluation questions](docs/questions.txt) use the bundled samples only. Labels m1–m3 refer to handbook pages, d1–d2 to digital guide chunks and `-` to no match. We chose the cutoffs on these examples. The results measure retrieval on this small set, not general accuracy or answer quality. The evaluation prints a score chart and each method’s misses.

**How ranking works.** Each passage and question becomes a vector of 384 numbers. Divide each vector by its length, then sum the products of corresponding coordinates. This dot product of unit vectors is cosine similarity. A higher score means closer directions, not a probability. The single-passage baseline skips scores below 0.55 and asks for clarification when the top two are less than 0.01 apart. The table measures passage selection only.

The comparison uses the in-memory sample vectors for both semantic and hybrid modes. Inputs are truncated to 512 encoder tokens. Recheck the cutoffs for other document collections.

## Chunking experiment

Can a search find **“5 books”** if the number and the noun land in different passages? Run this experiment after the PDF setup.

```powershell
.\.venv\Scripts\python.exe backend/overlap_demo.py
```

The script splits the same 18 words from page 2 of the handbook four ways. Brackets mark words carried over from the previous passage.

```diff
- Each member may borrow up to 5
- books at a time. Books are due
+ Each member may borrow up to 5
+ [to 5] books at a time. Books
```

| Words per chunk | Overlap | Chunks | Words including repeats | “5 books” together | “borrow up to 5 books” together |
| ---: | ---: | ---: | ---: | :---: | :---: |
| 7 | 0 | 3 | 18 | No | No |
| 7 | 2 | 4 | 24 | Yes | No |
| 7 | 4 | 5 | 34 | Yes | Yes |
| 11 | 0 | 2 | 18 | Yes | Yes |

**What changed?** Four overlapping words kept both phrases intact but nearly doubled the word count. Here, an 11-word window landed exactly on the sentence boundary and kept both phrases intact without repetition. This experiment measures phrase coverage. Semantic search accuracy needs a separate test.

## Three RAG systems

<img src="docs/assets/modules.svg" width="100%" alt="Verity compares claims, Chronos traces changes, and Neuron explores relationships.">

The three tools share a retrieval index. Each uses different rules to interpret evidence from supported library policies. Auto recognizes English question patterns and can select multiple tools for one reply.

| Module | Question | How it uses evidence |
| --- | --- | --- |
| **Verity** | Do the limits of five and three conflict? | Retrieve both claims and check which book format each covers before flagging a conflict. |
| **Chronos** | Which limit applied on 2024-05-01? | Filter policies by effective date and version. The sample PDFs lack that history, so the answer is currently unknown. |
| **Neuron** | How does a member get an e-book when all copies are on loan? | Follow links from membership to digital loans, waiting lists and the 48-hour claim period. |

## Architecture

The React workspace sends questions to FastAPI. BM25 and pgvector retrieve candidate passages, and a local reranker orders them. Chat uses Qwen for generation. The [intelligence tools](backend/intelligence.py) check claims, policy dates and relationships against the selected documents. The diagram shows the core PDF and chat pipeline.

[![PDF ingestion saves passages to data/chunks.json. Local chat searches pgvector and sends selected passages and the question to Qwen.](docs/assets/architecture.svg)](docs/assets/architecture.svg)

- **PDF ingestion** keeps each passage on one page so its source stays traceable. A rule that continues onto the next page may lose context.
- **Local chat** shows retrieval scores, token usage and numbered sources in semantic mode. After changing PDFs, rerun `process_documents.py` and `vector_store.py`, then restart `pdf_chat.py`.

<details>
<summary><b>Explore the Python scripts</b></summary>

| Script | What to look for |
| --- | --- |
| [evidence.py](backend/evidence.py) | Choose passages, budget tokens and bind answers to sources. |
| [api.py](backend/api.py) | FastAPI routes, typed requests and responses, and server lifecycle. |
| [api_library.py](backend/api_library.py) | Manage documents, refresh the index and return cited answers. |
| [lexical.py](backend/lexical.py) | Tokenize text and score BM25 postings. |
| [hybrid.py](backend/hybrid.py) | Fuse the two result lists and rerank candidates. |
| [semantic.py](backend/semantic.py) | Download the encoder, embed passages and rank by cosine similarity. |
| [vector_store.py](backend/vector_store.py) | Sync changed passages, build the HNSW index and retrieve the closest matches. |
| [local_postgres.py](backend/local_postgres.py) | Start and stop the local database while preserving its data. |
| [evaluate.py](backend/evaluate.py) | Compare three retrieval methods on labeled questions. |
| [pdf_chat.py](backend/pdf_chat.py) | Run the chat loop and format page references. |
| [kreventiq.py](backend/kreventiq.py) | Compare with the original notes chatbot and inspect the shared generation function. |
| [read_pdf.py](backend/read_pdf.py) | Extract text and preserve page numbers with PyMuPDF. |
| [clean_text.py](backend/clean_text.py) | Compare raw and cleaned handbook pages. |
| [chunk_text.py](backend/chunk_text.py) | Compare fixed word windows with one rule per chunk. |
| [overlap_demo.py](backend/overlap_demo.py) | See how a seven-word boundary separates “5” from “books” and how overlap restores the phrase. |
| [process_documents.py](backend/process_documents.py) | Process a folder, skip unreadable PDFs and write JSON. |

The single-document lessons use [moonleaf.pdf](data/moonleaf.pdf) in the data folder. The folder demo uses a separate copy alongside [digital_guide.pdf](documents/digital_guide.pdf).

</details>

## Project layout

| Location | Contents |
| --- | --- |
| [backend/](backend/) | FastAPI, ingestion, retrieval, model generation, evidence checks and the original Python lessons |
| [frontend/](frontend/) | React workspace, browser tests, report generation and retrieval CLI |
| [tests/](tests/) | Python unit tests and integration tests with isolated databases |
| [requirements/](requirements/) | Separate dependency lists for local development and hosted inference |
| [documents/](documents/) | Sample guides and the local document library |
| [data/](data/) | Introductory exercises and the generated passage snapshot |
| [docs/](docs/) | Learning guides, diagrams, sample policies and reports |
| [scripts/](scripts/) | Hosting utilities for the deployment image and Vercel routing |

### Check a release

With the local prerequisites installed, run the following from the repository root. The browser tests expect Chrome, a running API and the two bundled PDFs. Use a sample workspace because browser tests exercise upload, removal and feedback.

~~~powershell
.\.venv\Scripts\python.exe -m unittest discover
cd frontend
npm ci
npm run build
npm test
~~~

## Roadmap

| Milestone | Status |
| --- | --- |
| Inspect retrieved notes, prompts and answers from a local model | Complete |
| Extract, clean and chunk multiple PDFs with page metadata | Complete |
| Search PDF passages by keyword and cite them in chat | Complete |
| Evaluate semantic retrieval against the keyword baseline | Complete |
| Persist vectors and introduce indexed search with pgvector | Complete |
| Combine passages and improve citations | Complete |
| Evaluate hybrid search and reranking | Complete |
| Build a FastAPI backend | Complete |
| Build the React workspace with [cited follow-ups](docs/phase-10.md) and [source selection](docs/phase-11.md) | Complete |
| Add [feedback](docs/phase-14.md), [citation checks](docs/phase-16.md) and [retrieval benchmarks](docs/phase-20.md) | Complete |
| Implement and [evaluate Verity, Chronos and Neuron](docs/phase-21.md) | Complete |
| Visualize evidence and [export offline reports](docs/phase-23.md) | Complete |
| Index [Word, text, Markdown and scanned PDFs](docs/phase-24.md) | Complete |
| [Route questions automatically](docs/phase-25.md) | Complete |
| [Combine evidence from several tools in one answer](docs/phase-26.md) | Complete |
| [27 · Check generated claims against their own citations](docs/phase-27.md) | Complete |
| [28 · Cache ranked passages and normalize search terms](docs/phase-28.md) | Complete |
| [29 · Protect hosted access and test the interface](docs/phase-29.md) | Complete |
| [30 · Organize the repository and prepare cloud hosting](docs/deployment.md) | Local release ready, hosting pending |

## FAQ

<details>
<summary><b>Can I change an answer without retraining the model?</b></summary>

Yes. For PDF chat, update your documents, rebuild the JSON, sync the index and restart chat. In the original `kreventiq.py` exercise, ask about the borrowing limit, change 5 to 7 in `data/notes.txt`, save, and ask again. The program rereads the file on every question. Restore 5 when finished.

</details>

<details>
<summary><b>Does my data leave my machine?</b></summary>

In local mode, the Python scripts process files and run inference locally after setup. In the optional [hosted configuration](docs/deployment.md), Render processes uploads, Neon stores documents and vectors, and Groq receives questions and retrieved excerpts for generation. Use public sample material for hosting. Git ignores the model, virtual environment, generated JSON and extra files under `documents/`. The sample PDFs and `data/notes.txt` are tracked. Keep private data out of those examples.

</details>

<details>
<summary><b>Why did the PDF processor skip a file or return no text?</b></summary>

The processor skips unreadable and password-protected PDFs. It searches the top level of `documents/` only. For image-only pages, [install the English OCR data](docs/phase-24.md) and index the document again. Pages with existing text skip OCR.

</details>

<details>
<summary><b>Can I trust every answer?</b></summary>

The workspace can reuse earlier citations for follow-up questions. Check the selected sources and the question used for retrieval. A page reference identifies the passage sent to Qwen. The passage may be irrelevant or the model may misread it. Check the cited passage in the original document before relying on an answer.

</details>

---

Built by [Anuhas Shanuka](https://github.com/Anuhas12-cmd) · [Beginner walkthrough](docs/first-steps.md) · [Back to demo](#demo)
