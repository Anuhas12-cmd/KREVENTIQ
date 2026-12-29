"""Phase 2, lesson 3. Compare word boundaries with the handbook's rule boundaries."""

from read_pdf import PDF, extract_pages
from clean_text import clean_pages


def split_by_words(text, size, overlap=0):
    """Move a window of at most 'size' words across the text."""
    if size < 1:
        raise ValueError("Choose at least one word per chunk.")
    if overlap < 0 or overlap >= size:
        raise ValueError("Overlap must be at least zero and smaller than size.")

    words = text.split()
    pieces = []
    step = size - overlap
    for start in range(0, len(words), step):
        end = start + size
        piece = words[start:end]
        pieces.append(" ".join(piece))
        # Stop once we have included the last word, even with high overlap.
        if end >= len(words):
            break
    return pieces


def chunk_pages(pages):
    """Moonleaf uses one heading followed by one rule per line."""
    chunks = []
    for page in pages:
        lines = page["text"].splitlines()
        if not lines:
            continue

        heading = lines[0]
        rules = lines[1:]
        for number, rule in enumerate(rules, start=1):
            chunk = {
                "source": page["source"],
                "page": page["page"],
                "number": number,
                "heading": heading,
                "text": rule,
            }
            chunks.append(chunk)
    return chunks


if __name__ == "__main__":
    pages = clean_pages(extract_pages(PDF))

    # Python counts from zero, so index 1 is the second page.
    body = " ".join(pages[1]["text"].splitlines()[1:])
    print("\nExperiment: page 2, seven words at a time")
    for piece in split_by_words(body, 7):
        print("-", piece)

    chunks = chunk_pages(pages)
    print("\nOne rule per chunk. Total chunks:", len(chunks))
    for chunk in chunks:
        print(f"\n{chunk['source']} | Page {chunk['page']} | Chunk {chunk['number']}")
        print(chunk["heading"])
        print(chunk["text"])
