"""Build a local collection from PDF, DOCX, plain text and Markdown files."""

import json
from zipfile import BadZipFile, ZipFile
from xml.etree.ElementTree import ParseError
from zlib import error as CompressionError

import pymupdf

from read_pdf import FOLDER, extract_pages
from clean_text import clean_pages
from chunk_text import split_by_words

DOCUMENTS = FOLDER / "documents"
OUTPUT = FOLDER / "data/chunks.json"


EXTENSIONS = {".pdf", ".docx", ".md", ".markdown", ".txt"}


def word_text(path):
    """Read only the main Word XML in document order, including table cells."""
    try:
        from defusedxml.ElementTree import fromstring
    except ImportError as exc:
        raise RuntimeError("Install requirements-api.txt for DOCX support.") from exc
    try:
        with ZipFile(path) as archive:
            info = archive.getinfo("word/document.xml")
            if info.file_size > 20 * 1024 * 1024:
                raise ValueError("Word document body exceeds 20 MiB.")
            root = fromstring(archive.read(info), forbid_dtd=True)
    except (BadZipFile, KeyError, ParseError, LookupError, RuntimeError, CompressionError, EOFError) as exc:
        raise ValueError("Provide a readable, unencrypted DOCX file.") from exc
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    if root.tag == "{http://purl.oclc.org/ooxml/wordprocessingml/main}document":
        ns = "{http://purl.oclc.org/ooxml/wordprocessingml/main}"
    body = root.find(ns + "body")
    if root.tag != ns + "document" or body is None:
        raise ValueError("Missing Word document body.")
    parts = []
    for node in body.iter():
        if node.tag == ns + "t":
            parts.append(node.text or "")
        elif node.tag in (ns + "p", ns + "tab", ns + "cr"):
            parts.append("\n")
        elif node.tag == ns + "br":
            parts.append("\f" if node.get(ns + "type") == "page" else "\n")
    return "".join(parts)


def process_document(path, *, ocr_pages=None):
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return process_pdf(path, ocr_pages=ocr_pages)
    if suffix not in EXTENSIONS:
        raise ValueError("Unsupported document format.")
    if suffix == ".docx":
        text = word_text(path)
    else:
        text = path.read_text(encoding="utf-8-sig")
        if text.startswith("%PDF-") or any(ord(ch) < 32 and ch not in "\t\n\r\f" for ch in text):
            raise ValueError("Expected UTF-8 text.")
    return chunk_pages([{"source": path.name, "page": i, "text": part}
                        for i, part in enumerate(text.split("\f"), 1)])


def process_pdf(path, *, ocr_pages=None):
    return chunk_pages(extract_pages(path, ocr_pages=[] if ocr_pages is None else ocr_pages))


def chunk_pages(raw):
    pages = clean_pages(raw)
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
    files = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in EXTENSIONS)
    print(f"Documents found: {len(files)}")
    all_chunks = []
    for path in files:
        print(f"\nReading {path.name}")
        try:
            chunks = process_document(path)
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
