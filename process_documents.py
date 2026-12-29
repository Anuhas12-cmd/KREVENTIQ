"""Phase 2, lesson 5. Build a local collection from a folder of PDFs."""

import json

import pymupdf

from read_pdf import FOLDER, extract_pages
from clean_text import clean_pages
from chunk_text import split_by_words

DOCUMENTS = FOLDER / "documents"
OUTPUT = FOLDER / "chunks.json"


def process_pdf(path):
    pages = clean_pages(extract_pages(path))
    chunks = []
    for page in pages:
        # Keep page boundaries so each chunk has an unambiguous citation.
        pieces = split_by_words(page["text"], size=40, overlap=8)
        if not pieces:
            print(f"  Page {page['page']} has no readable text. It may need OCR.")
        for number, piece in enumerate(pieces, start=1):
            chunks.append({
                "source": page["source"],
                "page": page["page"],
                "number": number,
                "text": piece,
            })
    return chunks


def process_folder(folder):
    files = sorted(folder.glob("*.pdf", case_sensitive=False))
    print(f"PDFs found: {len(files)}")
    all_chunks = []
    for path in files:
        print(f"\nReading {path.name}")
        try:
            chunks = process_pdf(path)
        except (OSError, ValueError, RuntimeError, pymupdf.FileDataError) as error:
            print(f"Skipped {path.name}: {error}")
            continue
        print(f"Chunks created: {len(chunks)}")
        all_chunks.extend(chunks)
    return all_chunks


if __name__ == "__main__":
    chunks = process_folder(DOCUMENTS)
    data = json.dumps(chunks, indent=2, ensure_ascii=False)
    OUTPUT.write_text(data, encoding="utf-8")
    print(f"\nSaved {len(chunks)} chunks to {OUTPUT.name}")
