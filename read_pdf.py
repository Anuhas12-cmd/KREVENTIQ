"""Phase 2, lesson 1. Read a PDF one page at a time."""

from pathlib import Path

import pymupdf

FOLDER = Path(__file__).parent
PDF = FOLDER / "moonleaf.pdf"


def extract_pages(path):
    pages = []
    with pymupdf.open(path) as document:
        if document.needs_pass:
            raise ValueError("PDF requires a password")
        for number, page in enumerate(document, start=1):
            text = page.get_text().strip()
            pages.append({"source": path.name, "page": number, "text": text})
        print("Total pages extracted:", len(pages))
    return pages


if __name__ == "__main__":
    pages = extract_pages(PDF)
    for item in pages:
        print(f"\n--- {item['source']} | Page {item['page']} ---")
        print(item["text"] or "[No readable text on this page]")
