# KREVENTIQ | Phase 1

**Phase 2, lesson 1** is a separate experiment. Run the following from the
project directory in PowerShell. The install command is only needed on a fresh
setup after creating the virtual environment.

```powershell
uv pip install pymupdf==2.3
.\.venv\Scripts\python.exe backend/read_pdf.py
```

Compare the output with data/moonleaf.pdf. Find the loan period on page 2.
Each page keeps its filename, page number and text. Scans may need OCR.
The chatbot below still reads data/notes.txt.

## Phase 1 chatbot

Follow a single question through retrieval, augmentation and generation.
The library and its rules are fictional. Everything runs locally after setup.

## Run in PowerShell

```powershell
# Run from the repository root
.\.venv\Scripts\python.exe backend/kreventiq.py
```

A message about n_ctx_seq means we use a smaller context window to save memory.
Type a question at the You prompt. Type exit to stop.

## Follow the Python code

Start at main() in kreventiq.py. A function is a named set of instructions.
Python defines functions with def and calls them with parentheses.

1. input() waits for your question. The variable question holds the text.
2. retrieve(question) reads data/notes.txt every time. Each line has a topic on
   the left of | and a fact on the right. split separates them, strip removes
   surrounding spaces, and lower lets us ignore capital letters. The first
   matching topic wins. None means no match, so continue skips generation.
3. augment(question, fact) builds a prompt, the message sent to the model.
   In an f-string, Python replaces {fact} and {question} with their values.
4. generate(model, prompt) runs Qwen locally. The library returns a structured
   response. choices[0] selects the first answer, and message and content
   give us its text. Compare it against the retrieved fact.
5. The while loop repeats until break. Each question starts fresh.

## Practice

| Ask | Check |
| --- | --- |
| What are the library hours? | 9 AM to 6 PM on weekdays |
| When do you open? | No topic match, so no model call |
| What are the library hours on Sunday? | Missing from the note. Check for invented details. |
| What is the daily time limit for study rooms? | 90 minutes per day |
| How long can I reserve study rooms? | Same evidence. The model sometimes misses the answer. |

Ask "What is the borrowing limit?" Change 5 to 7 in data/notes.txt and save.
Ask again without restarting. Which printed lines changed? Restore 5 afterward.
The model file stays the same. Only the information we send it changes.

## Recreate the environment only on a fresh checkout

With uv installed, run these PowerShell commands inside the project folder.
The model download is about 491 MB.

```powershell
uv venv --python 3.12 .venv
uv pip install --only-binary :all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.21
New-Item -ItemType Directory -Force .models
curl.exe -fLsS --retry 2 https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf -o .models/model.gguf
if ((Get-FileHash .models/model.gguf).Hash -ne '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') { throw 'Model verification failed' }
```
