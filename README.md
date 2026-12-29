<p align="center">
  <img src="docs/assets/hero.svg" width="100%" alt="KREVENTIQ — Follow an answer back to its source." />
</p>

<h1 align="center">KREVENTIQ</h1>

<p align="center">
  <strong>Learn retrieval-augmented generation by following the evidence.</strong><br>
  Inspect a local AI answer, split real PDFs into passages, and see what gets lost between them.
</p>

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#chunking-experiment">Experiment</a> ·
  <a href="#three-planned-rag-systems">Three RAG systems</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-326e9b?logo=python&amp;logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/PDF-PyMuPDF-147764" alt="PDF extraction with PyMuPDF">
  <img src="https://img.shields.io/badge/Qwen2.5-0.5B-6954ac" alt="Qwen2.5 0.5B">
  <img src="https://img.shields.io/badge/API_key-none_required-155d68" alt="No API key required">
</p>

## Demo

**How many books can I borrow?** The [Moonleaf handbook](documents/moonleaf.pdf) says five. The [digital guide](documents/digital_guide.pdf) says three. Both answers make sense once you know which one covers e-books.

Try the same question two ways in the local chatbot. Here’s an excerpt from a run with the included [notes](notes.txt).

```text
You: What is the borrowing limit?
1. Retrieved: Each member may borrow up to 5 books at a time.
3. KREVENTIQ: The borrowing limit is 5 books at a time.

You: How many books can I take home?
No matching topic. Try a phrase from notes.txt. Model skipped.
```

The first question contains the topic phrase `borrowing limit`. The second has the same intent but misses the phrase. The terminal also prints the full prompt between steps 1 and 3, so you can tell whether an error happened during search or generation.

> [!NOTE]
> **Phase 2 · Lesson 5** — The chatbot reads `notes.txt`. The PDF processor separately builds `chunks.json`. The next milestone is to answer from those passages and cite the page that supports each answer.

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

<details>
<summary><b>2. Add the local chatbot · optional 491 MB download</b></summary>


Install the CPU runtime and download the [Qwen2.5 0.5B Instruct GGUF model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (about 491 MB). The checksum verifies the specific model file used in this project.

```powershell
uv pip install --only-binary :all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.21
curl.exe -fLsS --retry 2 https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf -o model.gguf
if ((Get-FileHash model.gguf).Hash -ne '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') { throw 'Model verification failed' }
.\.venv\Scripts\python.exe kreventiq.py
```

Run the two questions from the [demo](#demo). Type `exit` to quit. If the model reports a smaller context window, the demo intentionally uses 1,024 tokens.

</details>

## Chunking experiment

Can a search find **“5 books”** if the number and the noun land in different passages? Run this experiment after the PDF setup.

```powershell
.\.venv\Scripts\python.exe overlap_demo.py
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

## Three planned RAG systems

<img src="docs/assets/modules.svg" width="100%" alt="Verity compares claims, Chronos traces changes, and Neuron explores relationships.">

Each proposed module asks a different question about the same library policies.

| Module | Question | How it would find evidence |
| --- | --- | --- |
| **Verity** | Do the limits of five and three conflict? | Retrieve both claims and check which book format each covers before flagging a conflict. |
| **Chronos** | Which limit applied last semester? | Filter policies by effective date and version. The sample PDFs lack that history, so the answer is currently unknown. |
| **Neuron** | How does a member get an e-book when all copies are on loan? | Follow links from membership to digital loans, waiting lists and the 48-hour claim period. |

## Architecture

Solid arrows show the working paths. The dotted line marks the next integration.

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

<details>
<summary><b>Explore the six Python scripts</b></summary>

| Script | What to look for |
| --- | --- |
| [kreventiq.py](kreventiq.py) | Follow a question through retrieval, prompt construction and local generation. |
| [read_pdf.py](read_pdf.py) | Extract text and preserve page numbers with PyMuPDF. |
| [clean_text.py](clean_text.py) | Compare raw and cleaned handbook pages. |
| [chunk_text.py](chunk_text.py) | Compare fixed word windows with one rule per chunk. |
| [overlap_demo.py](overlap_demo.py) | See how a seven-word boundary separates “5” from “books” and how overlap restores the phrase. |
| [process_documents.py](process_documents.py) | Process a folder, skip unreadable PDFs and write JSON. |

The single-document lessons use [moonleaf.pdf](moonleaf.pdf) in the repository root. The folder demo uses a separate copy alongside [digital_guide.pdf](documents/digital_guide.pdf).

</details>

## Roadmap

| Milestone | Status |
| --- | --- |
| Inspect retrieved notes, prompts and answers from a local model | Complete |
| Extract, clean and chunk multiple PDFs with page metadata | Complete |
| Search PDF passages by keyword and cite them in chat | **Next** |
| Evaluate embeddings, hybrid search and reranking against the keyword baseline | Planned |
| Store vectors in PostgreSQL with pgvector and build a FastAPI and React workspace | Planned |
| Implement and evaluate Verity, Chronos and Neuron | Planned |

## FAQ

<details>
<summary><b>Can I change an answer without retraining the model?</b></summary>

Yes. Ask about the borrowing limit, change 5 to 7 in `notes.txt`, save, and ask again. The program rereads the file on every question. Restore 5 when finished.

</details>

<details>
<summary><b>Does my data leave my machine?</b></summary>

After setup, the Python scripts process files and run inference locally. Git ignores the model, virtual environment, generated JSON and extra files under `documents/`. The sample PDFs and `notes.txt` are tracked. Keep private data out of those examples.

</details>

<details>
<summary><b>Why did the PDF processor skip a file or return no text?</b></summary>

The processor skips unreadable and password-protected PDFs. It searches the top level of `documents/` only. Image-only pages may need optical character recognition (OCR), which is outside the current pipeline.

</details>

<details>
<summary><b>Can I trust every answer?</b></summary>

The chatbot uses the first matching topic and has no conversation memory. The small model can still misread a correct note. Compare the response with the retrieved passage printed above it.

</details>

---

Built by [Anuhas Shanuka](https://github.com/Anuhas12-cmd) · [Beginner walkthrough](docs/first-steps.md) · [Back to demo](#demo)
