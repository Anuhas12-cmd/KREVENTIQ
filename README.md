# KREVENTIQ

**A local Python project exploring how AI assistants can retrieve evidence, track changes and explain relationships across documents.**

[Quick start](#quick-start) · [Architecture](#architecture) · [Three planned RAG systems](#three-planned-rag-systems) · [Learning guide](docs/first-steps.md)

The fictional Moonleaf Library lets members borrow **five physical books** or **three e-books**. Both policies describe a borrowing limit. A useful assistant needs to find the right passage, understand which format it covers and show the reader where the rule came from.

KREVENTIQ uses this small example to explore retrieval-augmented generation (RAG). A retriever selects evidence, a prompt combines that evidence with a question, and a language model writes an answer. You can inspect each step in the terminal.

> **Current milestone — Phase 2, Lesson 5.** The local chatbot answers from [notes.txt](notes.txt). A separate PDF pipeline builds a collection of passages in `chunks.json`. Connecting those passages to the chatbot is the next milestone.

## Three planned RAG systems

The design combines three complementary approaches to retrieval. These modules share a planned evidence collection and are still on the roadmap.

| Module | Retrieval approach | Example question | Evidence needed |
| --- | --- | --- | --- |
| **Verity** | Retrieve and compare claims for verification | Do the limits of five and three conflict? | The wording of each policy and which type of book it covers |
| **Chronos** | Filter evidence by time and document version | Which rule applied when I borrowed the book? | Effective dates, revisions and superseded policies |
| **Neuron** | Follow relationships in a knowledge graph | How does membership connect to digital lending? | Linked entities, relationships and the passages supporting them |

The included documents illustrate why scope matters. They do not establish a historical sequence. Chronos will need dated source material to answer historical questions reliably.

## Architecture

```mermaid
flowchart TD
    subgraph Ingestion
        A[PDF folder] --> B[Extract pages]
        B --> C[Clean text]
        C --> D[Split into overlapping passages]
        D --> E[chunks.json]
    end
    subgraph Chat
        F[Question] --> G[Match a topic phrase]
        H[notes.txt] --> G
        G -->|Match| I[Build prompt with evidence]
        G -->|No match| J[Skip generation]
        I --> K[Local Qwen model]
        K --> L[Answer]
    end
    E -. Planned PDF retrieval .-> I
```

The ingestion pipeline reads each PDF separately. Chunks contain the filename, page number, position on the page and text. The current window is 40 words with 8 words of overlap. Windows stop at page boundaries, so each passage points to one page. A sentence that spans two pages can lose context.

## Quick start

Tested with Python 3.12 on Windows. Use PowerShell with Git and [uv](https://docs.astral.sh/uv/) installed. The PDF example runs without a model download.

### 1. Process the sample PDFs

```powershell
git clone https://github.com/Anuhas12-cmd/KREVENTIQ.git
cd KREVENTIQ
uv venv --python 3.12 .venv
uv pip install pymupdf==2.3
.\.venv\Scripts\python.exe process_documents.py
```

The two sample PDFs produce **four pages and five chunks**. Open `chunks.json` and look for this passage.

```json
{
  "source": "moonleaf.pdf",
  "page": 2,
  "number": 1,
  "text": "Borrowing limit Each member may borrow up to 5 books at a time. Books are due 14 days after checkout."
}
```

Add a text-based PDF directly to [documents/](documents/) and rerun the command. Each run replaces `chunks.json`. The script reports unreadable files and pages without extractable text. Scanned pages may require OCR. The cleaner recognizes the sample handbook's headers and footers, so inspect the output for other layouts.

### 2. Run the local chatbot

Install the CPU runtime and download the [Qwen2.5 0.5B Instruct GGUF model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (about 491 MB). The checksum verifies the specific model file used in this project.

```powershell
uv pip install --only-binary :all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.21
curl.exe -fLsS --retry 2 https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf -o model.gguf
if ((Get-FileHash model.gguf).Hash -ne '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') { throw 'Model verification failed' }
.\.venv\Scripts\python.exe kreventiq.py
```

Ask **What is the borrowing limit?** Compare the retrieved note with the prompt and answer. Then ask **How many books can I take home?** This phrasing misses the topic label, so the program skips the model. Type `exit` to quit.

The chatbot takes the first case-insensitive phrase match. It has no conversation memory. Even when retrieval succeeds, the small model may miss details. Check its output against the displayed evidence.

## Explore the code

| Script | What to look for |
| --- | --- |
| [kreventiq.py](kreventiq.py) | Follow a question through retrieval, prompt construction and local generation. |
| [read_pdf.py](read_pdf.py) | Extract text and preserve page numbers with PyMuPDF. |
| [clean_text.py](clean_text.py) | Compare raw and cleaned handbook pages. |
| [chunk_text.py](chunk_text.py) | Compare fixed word windows with one rule per chunk. |
| [overlap_demo.py](overlap_demo.py) | See how a seven-word boundary separates “5” from “books” and how overlap restores the phrase. |
| [process_documents.py](process_documents.py) | Process a folder, skip unreadable PDFs and write JSON. |

The single-document lessons use [moonleaf.pdf](moonleaf.pdf) in the repository root. The folder demo uses a separate copy alongside [digital_guide.pdf](documents/digital_guide.pdf).

## Roadmap

- [x] Run a local RAG chatbot with inspectable notes and prompts.
- [x] Extract, clean, chunk and save passages from multiple PDFs.
- [ ] Retrieve PDF passages by keyword and show page references in chat.
- [ ] Compare semantic and hybrid search against a keyword baseline using labeled questions.
- [ ] Add embeddings, PostgreSQL with pgvector and reranking.
- [ ] Expose the pipeline through FastAPI and a React workspace.
- [ ] Build and evaluate Verity, Chronos and Neuron.

## Local data

The scripts run locally after setup. Git ignores the virtual environment, model weights, generated JSON and additional files in `documents/`. The two sample PDFs and `notes.txt` are tracked. Keep private information out of tracked examples and review staged files before pushing.
