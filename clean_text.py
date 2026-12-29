"""Phase 2, lesson 2. Clean the Moonleaf handbook and keep page references."""

from read_pdf import PDF, extract_pages


def clean_text(text, number, total):
    lines = []
    for line in text.splitlines():
        line = " ".join(line.split())
        if line:
            lines.append(line)

    # Only remove the handbook title at the top of a page.
    if lines and lines[0] == "MOONLEAF / MEMBER HANDBOOK":
        lines.pop(0)

    # Match both footer lines together so numbers in the body survive.
    footer = "KREVENTIQ / FICTIONAL LIBRARY"
    counter = f"{number:02d} / {total:02d}"
    if lines[-2:] == [footer, counter]:
        lines = lines[:-2]

    return "\n".join(lines)


def clean_pages(pages):
    cleaned = []
    for page in pages:
        copy = page.copy()
        copy["text"] = clean_text(page["text"], page["page"], len(pages))
        cleaned.append(copy)
    return cleaned


if __name__ == "__main__":
    original = extract_pages(PDF)
    cleaned = clean_pages(original)
    for before, after in zip(original, cleaned):
        print(f"\n--- {after['source']} | Page {after['page']} ---")
        print("BEFORE")
        print(before["text"])
        print("\nAFTER")
        print(after["text"] or "[No readable text on this page]")
        before_count = len(before["text"])
        after_count = len(after["text"])

        removed = before_count - after_count

        print("\nCLEANING STATISTICS")
        print("Original characters:", before_count)
        print("Cleaned characters:", after_count)
        print("Characters removed:", removed)
