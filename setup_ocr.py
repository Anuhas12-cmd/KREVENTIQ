"""Install the English language data used by PyMuPDF's local OCR engine."""
from semantic import MODELS, download

if __name__ == "__main__":
    MODELS.mkdir(exist_ok=True)
    download("https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/",
             "eng.traineddata", MODELS / "eng.traineddata",
             "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2")
