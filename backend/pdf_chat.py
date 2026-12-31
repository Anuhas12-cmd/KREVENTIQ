"""Ask questions about PDF passages with semantic or keyword retrieval."""

import argparse
import json

from llama_cpp import Llama

from kreventiq import FOLDER, generate
from lexical import keywords


def load_chunks():
    data = (FOLDER / "data/chunks.json").read_text(encoding="utf-8")
    return json.loads(data)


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
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--keyword", action="store_true", help="Phase 2 keyword scoring")
    mode.add_argument("--semantic", action="store_true", help="Phase 5 pgvector without hybrid ranking")
    mode.add_argument("--memory", action="store_true", help="Phase 3 exact in-memory ranking")
    args = parser.parse_args()
    if not args.keyword and not all((FOLDER / ".models" / f).exists()
                                    for f in ("model.onnx", "tokenizer.json")):
        print("Run python semantic.py to download the encoder, or use --keyword.")
        return

    if not (args.keyword or args.memory):
        from filelock import Timeout
        from local_postgres import database
        from semantic import Encoder
        from vector_store import VectorSearch
        try:
            with database() as db:
                try:
                    search = VectorSearch(db, Encoder())
                except ValueError as error:
                    print(error)
                    return
                print(f"PostgreSQL | {search.count} saved passages")
                if not args.semantic:
                    from hybrid import HybridSearch, MODEL
                    if not MODEL.exists():
                        print("Run python hybrid.py once or use --semantic.")
                        return
                    search = HybridSearch(search, search.passages())
                chat(search=search, hybrid=not args.semantic)
        except Timeout:
            print("Database busy. Type exit in the other chatbot or wait for indexing to finish.")
        return

    try:
        chunks = load_chunks()
    except (OSError, json.JSONDecodeError):
        print("Cannot read chunks.json. Run process_documents.py first.")
        return
    if not chunks:
        print("No passages. Add readable PDFs and run process_documents.py.")
        return
    if args.memory:
        from semantic import SemanticSearch
        chat(search=SemanticSearch(chunks))
    else:
        chat(chunks=chunks)


def chat(search=None, chunks=None, hybrid=False):
    if search is not None:
        from evidence import answer, choose
    print("KREVENTIQ | Type exit to quit.")
    model = None
    while True:
        question = input("\nYou: ").strip()
        if question.casefold() == "exit":
            break
        if not question:
            continue
        if search is None:
            print("Keywords:", sorted(keywords(question)))
            matches = retrieve(question, chunks)
        else:
            ranked = search.rank(question)
            for score, candidate in ranked[:3]:
                metric = "Hybrid" if hybrid else "Cosine"
                print(f"{metric} {score:.3f} | {citation(candidate)}")
            matches, reason = choose(question, ranked, keywords)
            if reason:
                print(reason)
                continue
            if model is None:
                model = Llama(model_path=str(FOLDER / ".models/model.gguf"), n_ctx=1024, verbose=False)
            try:
                answer(model, question, matches, citation)
            except ValueError as error:
                print("Could not generate an answer:", error)
            continue
        if not matches:
            print("No matching passage. Try words used in the PDF.")
            continue
        if len(matches) > 1:
            print("Several passages scored similarly. Please narrow your question.")
            for chunk in matches[:3]:
                print(citation(chunk), "-", chunk["text"])
            continue

        chunk = matches[0]
        if search is None:
            print("Matched:", sorted(keywords(question) & keywords(chunk["text"])))
        prompt = augment(question, chunk)
        print("\nPrompt sent to the local model:\n", prompt, sep="")
        if model is None:
            model = Llama(model_path=str(FOLDER / ".models/model.gguf"), n_ctx=1024, verbose=False)
        try:
            response = generate(model, prompt)
        except ValueError as error:
            print("Could not generate an answer:", error)
            continue
        print("\nKREVENTIQ:", response)
        print("Retrieved source:", citation(chunk))


if __name__ == "__main__":
    main()
