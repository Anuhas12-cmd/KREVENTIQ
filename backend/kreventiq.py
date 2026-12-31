"""KREVENTIQ"""

from pathlib import Path

from llama_cpp import Llama

FOLDER = Path(__file__).resolve().parents[1]


def retrieve(question):
    """Search the notes for a topic phrase, ignoring capital letters."""
    notes = (FOLDER / "data/notes.txt").read_text(encoding="utf-8")
    for line in notes.splitlines():
        if not line.strip():
            continue
        topic, fact = line.split("|", 1)
        if topic.strip().lower() in question.lower():
            return fact.strip()
    return None


def augment(question, fact):
    """Combine the instruction, retrieved evidence and question."""
    return (
        "Read the note and answer the question with a fact from the note. "
        "If the note does not cover the question, say 'I don't know.'\n"
        f"Note: {fact}\n"
        f"Question: {question}"
    )


def generate(model, prompt):
    """Ask the local language model to write an answer."""
    result = model.create_chat_completion(
        messages=[{"role": "user", "content": prompt}],
        temperature=0,
        max_tokens=64,
    )
    return result["choices"][0]["message"]["content"]


def main():
    print("KREVENTIQ | Try asking 'What are the library hours?'")
    print("Topics: library hours, borrowing limit, study rooms. Type exit to quit.")
    model = Llama(model_path=str(FOLDER / ".models/model.gguf"), n_ctx=1024, verbose=False)

    while True:
        question = input("\nYou: ").strip()
        if question.lower() == "exit":
            break

        fact = retrieve(question)
        if fact is None:
            print("No matching topic. Try a phrase from notes.txt. Model skipped.")
            continue
        print("\n1. Retrieved:", fact)

        prompt = augment(question, fact)
        print("\n2. Prompt sent to the local model:\n", prompt, sep="")

        answer = generate(model, prompt)
        print("\n3. KREVENTIQ:", answer)


if __name__ == "__main__":
    main()
