"""Ask questions about PDF passages with semantic or keyword retrieval."""

import argparse
import json
import re

from llama_cpp import Llama

from kreventiq import FOLDER, generate


def load_chunks():
    data = (FOLDER / "chunks.json").read_text(encoding="utf-8")
    return json.loads(data)


STOP_WORDS = set("""
    a an the and or is are was were be do does did how what when where who
    which why many much long i my you your we our can could may would should
    to at for of in on from with by there it please tell me about
""".split())


def keywords(text):
    # Keep hyphenated words together so "e-books" and "books" stay distinct.
    words = re.findall(r"\w+(?:-\w+)*", text.casefold().replace("ebooks", "e-books"))
    return set(words) - STOP_WORDS


def retrieve(question, chunks):
    """Return all passages tied for the largest positive keyword count."""
    query = keywords(question)
    best_score = 0
    matches = []
    for chunk in chunks:
        shared = query & keywords(chunk["text"])
        score = len(shared)
        if score > best_score:
            best_score = score
            matches = [chunk]
        elif score == best_score and score > 0:
            matches.append(chunk)
    return matches


def citation(chunk):
    return f"{chunk['source']} | Page {chunk['page']} | Chunk {chunk['number']}"


def augment(question, chunk):
    return (
        "Answer the question in one sentence using only the passage. "
        "If it lacks the answer, say I don't know.\n"
        f"Passage: {chunk['text']}\nQuestion: {question}"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keyword", action="store_true", help="Use Phase 2 keyword scoring")
    args = parser.parse_args()
    try:
        chunks = load_chunks()
    except (OSError, json.JSONDecodeError):
        print("Cannot read chunks.json. Run process_documents.py first.")
        return
    if not chunks:
        print("No passages. Add readable PDFs and run process_documents.py.")
        return

    if not args.keyword:
        from semantic import SemanticSearch, select
        if not (FOLDER / ".models/model.onnx").exists() or not (FOLDER / ".models/tokenizer.json").exists():
            print("Run python semantic.py to download the encoder, or use --keyword.")
            return
        search = SemanticSearch(chunks)
        print("Semantic search | Passage vectors:", search.vectors.shape)
    else:
        print("Keyword search")
    print(f"KREVENTIQ | Loaded {len(chunks)} passages. Type exit to quit.")
    model = None
    while True:
        question = input("\nYou: ").strip()
        if question.casefold() == "exit":
            break
        if not question:
            continue
        if args.keyword:
            print("Keywords:", sorted(keywords(question)))
            matches = retrieve(question, chunks)
        else:
            ranked = search.rank(question)
            for score, candidate in ranked[:3]:
                print(f"Cosine {score:.3f} | {citation(candidate)}")
            matches = select(ranked)
        if not matches:
            print("No matching passage. Try words used in the PDF.")
            continue
        if len(matches) > 1:
            print("Several passages scored similarly. Please narrow your question.")
            for chunk in matches[:3]:
                print(citation(chunk), "-", chunk["text"])
            continue

        chunk = matches[0]
        if args.keyword:
            print("Matched:", sorted(keywords(question) & keywords(chunk["text"])))
        prompt = augment(question, chunk)
        print("\nPrompt sent to the local model:\n", prompt, sep="")
        if model is None:
            model = Llama(model_path=str(FOLDER / "model.gguf"), n_ctx=1024, verbose=False)
        try:
            answer = generate(model, prompt)
        except ValueError as error:
            print("Could not generate an answer:", error)
            continue
        print("\nKREVENTIQ:", answer)
        print("Retrieved source:", citation(chunk))


if __name__ == "__main__":
    main()
