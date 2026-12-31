"""
Conversion helpers. Fidelity is operation-specific: rasterizing a PDF preserves page appearance
at a chosen DPI but does not preserve editable text/vector objects. Re-encoding JPEG is lossy.
"""

import io
import fitz
from PIL import Image

def pdf_pages_to_png(pdf_bytes: bytes, dpi: int = 300) -> list[bytes]:
    if not 72 <= dpi <= 1200:
        raise ValueError("DPI must be between 72 and 1200")
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    output = []
    try:
        for page in doc:
            pix = page.get_pixmap(matrix=fitz.Matrix(dpi / 72, dpi / 72), alpha=False)
            output.append(pix.tobytes("png"))
    finally:
        doc.close()
    return output

def image_to_pdf(image_bytes: bytes) -> bytes:
    with Image.open(io.BytesIO(image_bytes)) as source:
        image = source.copy()
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")
        out = io.BytesIO()
        image.save(out, format="PDF", resolution=72.0)
        return out.getvalue()
