import io, os
os.environ["PYTHON_API_TOKEN"] = "test-token"
from fastapi.testclient import TestClient
from PIL import Image
from app.main import app
client = TestClient(app)
HEADERS = {"Authorization": "Bearer test-token"}

def test_health():
    assert client.get("/health").json()["status"] == "ok"

def test_export_requires_auth():
    response = client.post("/v1/presentations/pptx", json={"title":"test","slides":[{"title":"Hello","text":"World"}]})
    assert response.status_code == 401

def test_pptx_export_and_slide_numbering():
    response = client.post("/v1/presentations/pptx", headers=HEADERS,
        json={"title":"test","slides":[{"title":"One","text":"First"},{"title":"Two","text":"Second"}]})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert response.content[:2] == b"PK"
    import zipfile
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        slide_xml = archive.read("ppt/slides/slide1.xml")
        assert b"<p:transition" in slide_xml

def test_pdf_conversion_rejects_non_pdf():
    response = client.post("/v1/files/convert", headers=HEADERS,
        data={"target":"png"}, files={"file":("fake.pdf",b"not a pdf","application/pdf")})
    assert response.status_code in (400, 422)


def _png_bytes():
    image = Image.new("RGB", (32, 24), (240, 20, 30))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()

def test_image_to_pdf_and_pdf_to_png():
    png = _png_bytes()
    to_pdf = client.post("/v1/files/convert", headers=HEADERS,
        data={"target":"pdf"}, files={"file":("sample.png",png,"image/png")})
    assert to_pdf.status_code == 200
    assert to_pdf.content.startswith(b"%PDF-")
    to_png = client.post("/v1/files/convert", headers=HEADERS,
        data={"target":"png","dpi":"150"}, files={"file":("sample.pdf",to_pdf.content,"application/pdf")})
    assert to_png.status_code == 200
    assert to_png.content.startswith(b"\x89PNG")

def test_image_enhancement():
    import base64
    data_url = "data:image/png;base64," + base64.b64encode(_png_bytes()).decode()
    response = client.post("/v1/images/enhance", headers=HEADERS,
        json={"imageData":data_url,"scale":2})
    assert response.status_code == 200
    assert response.json()["width"] == 64
    assert response.json()["height"] == 48


def test_pptx_embeds_image_and_uses_requested_slide_style():
    import base64, zipfile
    image_url = "data:image/png;base64," + base64.b64encode(_png_bytes()).decode()
    response = client.post("/v1/presentations/pptx", headers=HEADERS, json={
        "title": "Styled deck",
        "slides": [{"title": "Styled", "text": "Caption", "imageData": image_url,
                    "fontSize": 42, "fontColor": "#123456", "backgroundColor": "#ABCDEF",
                    "fontFamily": "Georgia", "bold": False, "animation": "none"}]
    })
    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert any(name.startswith("ppt/media/") for name in archive.namelist())
        xml = archive.read("ppt/slides/slide1.xml")
        assert b"123456" in xml and b"ABCDEF" in xml

def test_pptx_rejects_too_many_slides():
    response = client.post("/v1/presentations/pptx", headers=HEADERS,
        json={"slides": [{"title": str(i)} for i in range(41)]})
    assert response.status_code == 422

def test_asset_upload_rejects_invalid_image():
    response = client.post("/v1/assets", headers=HEADERS,
        files={"file": ("bad.png", b"not-an-image", "image/png")})
    assert response.status_code == 400


def test_pptx_embeds_image_and_uses_requested_slide_style():
    import base64, zipfile
    image_url = "data:image/png;base64," + base64.b64encode(_png_bytes()).decode()
    response = client.post("/v1/presentations/pptx", headers=HEADERS, json={
        "title": "Styled deck",
        "slides": [{"title": "Styled", "text": "Caption", "imageData": image_url,
                    "fontSize": 42, "fontColor": "#123456", "backgroundColor": "#ABCDEF",
                    "fontFamily": "Georgia", "bold": False, "animation": "none"}]
    })
    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert any(name.startswith("ppt/media/") for name in archive.namelist())
        xml = archive.read("ppt/slides/slide1.xml")
        assert b"123456" in xml and b"ABCDEF" in xml

def test_pptx_rejects_too_many_slides():
    response = client.post("/v1/presentations/pptx", headers=HEADERS,
        json={"slides": [{"title": str(i)} for i in range(41)]})
    assert response.status_code == 422

def test_asset_upload_rejects_invalid_image():
    response = client.post("/v1/assets", headers=HEADERS,
        files={"file": ("bad.png", b"not-an-image", "image/png")})
    assert response.status_code == 400


def test_inpaint_requires_auth_and_returns_image():
    source = Image.new("RGB", (32, 24), (120, 80, 40))
    mask = Image.new("L", (32, 24), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(mask).rectangle((10, 8, 20, 16), fill=255)
    source_bytes, mask_bytes = io.BytesIO(), io.BytesIO()
    source.save(source_bytes, format="PNG"); mask.save(mask_bytes, format="PNG")
    no_auth = client.post("/v1/images/inpaint", files={
        "image": ("source.png", source_bytes.getvalue(), "image/png"),
        "mask": ("mask.png", mask_bytes.getvalue(), "image/png")
    })
    assert no_auth.status_code == 401
    response = client.post("/v1/images/inpaint", headers=HEADERS, files={
        "image": ("source.png", source_bytes.getvalue(), "image/png"),
        "mask": ("mask.png", mask_bytes.getvalue(), "image/png")
    })
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content.startswith(b"\x89PNG")
