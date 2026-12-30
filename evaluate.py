"""Compare retrieval against the two bundled PDFs, independent of user documents."""

from pdf_chat import citation, retrieve
from hybrid import HybridSearch
from process_documents import DOCUMENTS, FOLDER, process_pdf
from semantic import SemanticSearch, select


def label(chunk):
    if chunk["source"] == "moonleaf.pdf":
        return "m" + str(chunk["page"])
    return "d" + str(chunk["number"])


def outcome(matches):
    if not matches:
        return "-"
    return label(matches[0]) if len(matches) == 1 else "tie"


def main():
    chunks = process_pdf(DOCUMENTS / "moonleaf.pdf")
    chunks.extend(process_pdf(DOCUMENTS / "digital_guide.pdf"))
    assert [label(c) for c in chunks] == ["m1", "m2", "m3", "d1", "d2"]
    search = SemanticSearch(chunks)
    hybrid = HybridSearch(search, chunks)
    print("Passages x dimensions:", search.vectors.shape)
    for chunk in chunks:
        print(label(chunk), citation(chunk))

    cases = (FOLDER / "docs/questions.txt").read_text(encoding="utf-8").splitlines()
    totals = {"answerable": [0, 0, 0, 0], "unrelated": [0, 0, 0, 0]}
    print("Target | Keyword | Semantic | Hybrid | Question")
    for case in cases:
        expected, question = case.split("|", 1)
        keywords = outcome(retrieve(question, chunks))
        ranked = search.rank(question)
        semantic = outcome(select(ranked))
        combined = outcome(select(hybrid.rank(question)))
        print(f"{expected:6} | {keywords:7} | {semantic:8} | {combined:6} | {question}")
        counts = totals["unrelated" if expected == "-" else "answerable"]
        counts[0] += 1
        counts[1] += keywords == expected
        counts[2] += semantic == expected
        counts[3] += combined == expected

    for group, (n, keyword_hits, semantic_hits, hybrid_hits) in totals.items():
        print(f"{group}: keyword {keyword_hits}/{n}, semantic {semantic_hits}/{n}, hybrid {hybrid_hits}/{n}")

    print("\nExample vector (first 6 dimensions):", search.vectors[0, :6].round(3))
    question = "Where do I book a workspace?"
    print("Cosine similarity:", question)
    for score, chunk in search.rank(question):
        print(f"{label(chunk)} {score:6.3f} " + "#" * round(max(score, 0) * 50))


if __name__ == "__main__":
    main()
