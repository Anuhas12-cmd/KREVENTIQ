# Phase 24 · Document formats and local OCR

Choose **Documents → Upload document** or use the attachment button in chat. Upload one file at a time, up to 10 MiB each. Select the file in **Choose sources** to search it on its own. The same selection works in chat, Verity, Chronos and Neuron.

| Format | Indexed content | Citation location |
| --- | --- | --- |
| PDF | Extractable text, with English OCR on image pages that have no extracted text | Original PDF page |
| DOCX | Main document paragraphs and table cells in XML order | Explicit Word page breaks |
| TXT | UTF-8 text, with or without a byte order mark | Form-feed breaks |
| MD or Markdown | UTF-8 Markdown source, including its markup | Form-feed breaks |

Files without explicit page breaks have one logical page. Passage numbers identify the smaller chunks within each page. Word pagination may differ from printed layout. DOCX headers, footers and embedded images are excluded. Markdown links are not followed.

PDF preview is still available. For other formats, open the citation to read the excerpt or download the original. Retrieval tests accept the new extensions. The folder indexer uses the same extraction functions.

## Setup on a new machine

After the existing model and database setup, run these commands from the project root before starting the API.

```powershell
uv pip install -r requirements/requirements-api.txt
.\.venv\Scripts\python.exe backend/setup_ocr.py
```

The setup script downloads and verifies the [Tesseract English language data](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0) in the ignored `.models` directory. PyMuPDF performs recognition locally. Uploading a file never triggers a model download.

Scanned pages take longer to index. The library shows how many pages produced OCR text. Pages with existing text, including partial text layers, skip OCR. Blank pages produce no passages. Check important names and numbers against the PDF. Standalone images and handwriting recognition are outside this phase.

PDFs are limited to 200 pages. DOCX main XML is limited to 20 MiB uncompressed. Encrypted documents, unsupported formats and files without usable text are rejected. Removal deletes an API upload and its index entries. Previously saved chats and reports retain their excerpts.
