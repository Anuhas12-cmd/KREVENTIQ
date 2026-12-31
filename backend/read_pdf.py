"""Phase 2, lesson 1. Read a PDF one page at a time."""

from pathlib import Path

import pymupdf

FOLDER = Path(__file__).resolve().parents[1]
PDF = FOLDER / "data/moonleaf.pdf"


def extract_pages(path, *, ocr_pages=None):
    pages = []
    with pymupdf.open(path) as document:
        if document.needs_pass:
            raise ValueError("PDF requires a password")
        for number, page in enumerate(document, start=1):
            text = page.get_text().strip()
            if not text and ocr_pages is not None and page.get_images():
                models = FOLDER / ".models"
                if not (models / "eng.traineddata").is_file():
                    raise ValueError("Run python setup_ocr.py to enable English OCR.")
                # Bound the longest raster edge even for oversized scanned pages.
                dpi = min(200, int(3200 * 72 / max(page.rect.width, page.rect.height, 1)))
                if dpi < 1:
                    raise ValueError("Scanned page is too large for OCR.")
                layer = page.get_textpage_ocr(language="eng", full=True, dpi=dpi, tessdata=str(models))
                text = page.get_text(textpage=layer).strip()
                if text:
                    ocr_pages.append(number)
            pages.append({"source": path.name, "page": number, "text": text})
        print("Total pages extracted:", len(pages))
    return pages


if __name__ == "__main__":
    pages = extract_pages(PDF)
    for item in pages:
        print(f"\n--- {item['source']} | Page {item['page']} ---")
        print(item["text"] or "[No readable text on this page]")
