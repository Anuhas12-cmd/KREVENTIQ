"""Phase 2, lesson 4. Compare word windows on page 2 of Moonleaf."""

from read_pdf import PDF, extract_pages
from clean_text import clean_pages
from chunk_text import split_by_words


def compare(text, size, overlap):
    chunks = split_by_words(text, size, overlap)
    print(f"\nSize {size} | Overlap {overlap} | Step {size - overlap}")
    total = 0
    for number, chunk in enumerate(chunks, start=1):
        words = chunk.split()
        total += len(words)
        if number > 1 and overlap > 0:
            repeated = " ".join(words[:overlap])
            new = " ".join(words[overlap:])
            print(f"{number}. [{repeated}] {new}")
        else:
            print(f"{number}. {chunk}")

    print(f"{len(chunks)} chunks, {total} words including repeats")
    for phrase in ["5 books", "borrow up to 5 books"]:
        found = any(phrase in chunk for chunk in chunks)
        print(f'Contains "{phrase}" in one chunk? {found}')


if __name__ == "__main__":
    pages = clean_pages(extract_pages(PDF))
    body = " ".join(pages[1]["text"].splitlines()[1:])
    print(f"Page 2 has {len(body.split())} words without the heading.")
    print("Brackets mark words repeated from the previous chunk.")
    compare(body, size=7, overlap=0)
    compare(body, size=7, overlap=2)
    compare(body, size=7, overlap=4)
    compare(body, size=11, overlap=0)
