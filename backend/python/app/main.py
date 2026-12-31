import base64, io, os, secrets, zipfile, json, re, shutil, subprocess, tempfile
from typing import Optional
from fastapi import FastAPI, Header, HTTPException, UploadFile, File, Form
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, Field
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
from docx import Document
from docx.shared import Inches as DocxInches
from .storage import put_object, get_object, delete_object, MAX_UPLOAD_BYTES

app = FastAPI(title="PXL Processing Engine", version="1.1.0")
API_TOKEN = os.getenv("PYTHON_API_TOKEN", "")

def authorize(value: Optional[str]):
    if not API_TOKEN:
        raise HTTPException(503, "Backend API token is not configured")
    if not value or not secrets.compare_digest(value, f"Bearer {API_TOKEN}"):
        raise HTTPException(401, "Unauthorized")

class Slide(BaseModel):
    title: str = Field(default="", max_length=300)
    text: str = Field(default="", max_length=5000)
    imageName: Optional[str] = None
    imageData: Optional[str] = Field(default=None, max_length=25_000_000)
    fontSize: int = Field(default=30, ge=8, le=96)
    fontColor: str = Field(default="#1C233A", pattern=r"^#[0-9A-Fa-f]{6}$")
    backgroundColor: str = Field(default="#FFFFFF", pattern=r"^#[0-9A-Fa-f]{6}$")
    fontFamily: str = Field(default="Arial", max_length=80)
    bold: bool = True
    animation: str = Field(default="fade", pattern=r"^(none|fade|fly|zoom|wipe)$")

class Deck(BaseModel):
    title: str = Field(default="PXL Presentation", max_length=160)
    slides: list[Slide] = Field(min_length=1, max_length=40)
    transition: str = Field(default="none", pattern=r"^(none|fade)$")

class Command(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    slide: dict = {}

class EnhanceRequest(BaseModel):
    imageData: str = Field(max_length=5_500_000)
    scale: int = Field(default=2, ge=1, le=2)
    sharpen: float = Field(default=1.25, ge=0.5, le=3)
    contrast: float = Field(default=1.05, ge=0.5, le=2)

def as_zip(items: dict[str, bytes]) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in items.items():
            archive.writestr(name, data)
    return output.getvalue()

def decode_data_url(value: str) -> bytes:
    if "," not in value:
        raise ValueError("Expected a base64 data URL")
    _, encoded = value.split(",", 1)
    return base64.b64decode(encoded, validate=True)

def color_from_hex(value: str) -> RGBColor:
    return RGBColor(int(value[1:3],16), int(value[3:5],16), int(value[5:7],16))

@app.get("/health")
def health():
    return {"status": "ok", "service": "pxl-python", "version": "1.1.0"}

@app.post("/v1/presentations/pptx")
def create_pptx(deck: Deck, authorization: Optional[str] = Header(default=None)):
    authorize(authorization)
    prs = Presentation()
    prs.core_properties.title = deck.title
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    for index, item in enumerate(deck.slides, start=1):
        slide = prs.slides.add_slide(blank)
        slide.background.fill.solid()
        slide.background.fill.fore_color.rgb = color_from_hex(item.backgroundColor)
        if item.imageData:
            try:
                raw = decode_data_url(item.imageData)
                if len(raw) > MAX_UPLOAD_BYTES: raise ValueError("Embedded image too large")
                with Image.open(io.BytesIO(raw)) as im:
                    if im.width * im.height > 40_000_000: raise ValueError("Image dimensions exceed the 40-megapixel limit")
                    im.verify()
                with Image.open(io.BytesIO(raw)) as opened:
                    image = ImageOps.exif_transpose(opened).copy()
                image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
                optimized = io.BytesIO()
                if image.mode in ("RGBA", "LA"):
                    image.save(optimized, "PNG", optimize=True)
                else:
                    if image.mode not in ("RGB", "L"): image = image.convert("RGB")
                    image.save(optimized, "JPEG", quality=90, optimize=True, progressive=True)
                embedded = optimized.getvalue()
                with Image.open(io.BytesIO(embedded)) as opened:
                    iw, ih = opened.size
                scale = min(prs.slide_width / iw, prs.slide_height / ih)
                width, height = int(iw * scale), int(ih * scale)
                left, top = int((prs.slide_width-width)/2), int((prs.slide_height-height)/2)
                slide.shapes.add_picture(io.BytesIO(embedded), left, top, width=width, height=height)
            except Exception as exc:
                raise HTTPException(400, f"Invalid image on slide {index}: {exc}")
        title_box = slide.shapes.add_textbox(Inches(.7), Inches(.55), Inches(11.9), Inches(1.25))
        p = title_box.text_frame.paragraphs[0]
        p.text = item.title
        p.font.size = Pt(item.fontSize)
        p.font.bold = item.bold
        p.font.name = item.fontFamily
        p.font.color.rgb = color_from_hex(item.fontColor)
        if item.text:
            body = slide.shapes.add_textbox(Inches(.8), Inches(5.7), Inches(11.7), Inches(1.0))
            bp = body.text_frame.paragraphs[0]
            bp.text = item.text
            bp.font.size = Pt(18)
            bp.font.name = item.fontFamily
            bp.font.color.rgb = color_from_hex(item.fontColor)
        num = slide.shapes.add_textbox(Inches(12.25), Inches(7.05), Inches(.5), Inches(.25))
        np = num.text_frame.paragraphs[0]
        np.text = str(index)
        np.font.size = Pt(10)
        # PPTX slide transition: supported, valid Open XML fade transition.
        if item.animation == "fade" or deck.transition == "fade":
            from pptx.oxml.xmlchemy import OxmlElement
            transition = OxmlElement("p:transition")
            transition.set("spd", "med")
            transition.append(OxmlElement("p:fade"))
            # Place transition after clrMapOvr when present, before timing/extLst.
            slide._element.append(transition)
    output = io.BytesIO()
    prs.save(output)
    output.seek(0)
    return StreamingResponse(output, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": 'attachment; filename="pxl-presentation.pptx"'})

@app.post("/v1/assets")
async def upload_asset(file: UploadFile = File(...), authorization: Optional[str] = Header(default=None)):
    authorize(authorization)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES: raise HTTPException(413, "Upload too large")
    if not file.content_type or not (file.content_type.startswith("image/") or file.content_type in {
        "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    }):
        raise HTTPException(415, "Only image, PDF and DOCX uploads are accepted")
    # Verify actual image bytes when an image MIME type is declared.
    if file.content_type.startswith("image/"):
        try:
            with Image.open(io.BytesIO(data)) as image: image.verify()
        except Exception: raise HTTPException(400, "Image file is invalid or corrupted")
    elif file.content_type == "application/pdf" and not data.startswith(b"%PDF-"):
        raise HTTPException(400, "PDF signature is invalid")
    elif file.content_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as docx:
                if "word/document.xml" not in docx.namelist(): raise ValueError("missing document XML")
        except Exception: raise HTTPException(400, "DOCX file is invalid or corrupted")
    try:
        key, backend = put_object(data, file.filename or "upload", file.content_type)
    except ValueError as exc: raise HTTPException(413, str(exc))
    return {"storageKey": key, "storageBackend": backend, "fileName": file.filename or "upload",
            "fileType": file.content_type, "sizeBytes": len(data)}

@app.delete("/v1/assets/{key:path}")
def remove_asset(key: str, authorization: Optional[str] = Header(default=None)):
    authorize(authorization)
    try: delete_object(key)
    except Exception: raise HTTPException(404, "Stored object not found")
    return {"ok": True}

@app.post("/v1/assets/read")
def read_asset(payload: dict, authorization: Optional[str] = Header(default=None)):
    authorize(authorization)
    try: data = get_object(str(payload.get("storageKey","")))
    except Exception: raise HTTPException(404, "Stored object not found")
    return {"data": base64.b64encode(data).decode("ascii")}

@app.post("/v1/files/convert")
async def convert_file(
    file: UploadFile = File(...),
    target: str = Form(...),
    dpi: int = Form(300),
    quality: int = Form(92),
    authorization: Optional[str] = Header(default=None)
):
    authorize(authorization)
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES: raise HTTPException(413, "Upload too large")
    if not raw: raise HTTPException(400, "Uploaded file is empty")
    target = target.lower().strip()
    if target not in {"png","jpg","jpeg","pdf","docx"}: raise HTTPException(400, "Unsupported target format")
    source = (file.filename or "").lower()
    try:
        if source.endswith(".pdf") and target in {"png","jpg","jpeg"}:
            import fitz
            if not 72 <= dpi <= 600: raise HTTPException(400, "DPI must be 72–600")
            doc = fitz.open(stream=raw, filetype="pdf")
            if len(doc) > 50: doc.close(); raise HTTPException(413, "PDF exceeds the 50-page conversion limit")
            pages = {}
            for i, page in enumerate(doc, 1):
                scale=dpi/72
                if page.rect.width*scale*page.rect.height*scale > 25_000_000: raise HTTPException(413, "A PDF page exceeds the 25-megapixel raster limit; reduce DPI")
                pix = page.get_pixmap(matrix=fitz.Matrix(scale,scale), alpha=False)
                pages[f"page-{i:03d}.{ 'jpg' if target in {'jpg','jpeg'} else 'png'}"] = pix.tobytes("jpeg" if target in {"jpg","jpeg"} else "png")
            doc.close()
            payload = next(iter(pages.values())) if len(pages)==1 else as_zip(pages)
            media = "image/jpeg" if target in {"jpg","jpeg"} else "image/png"
            if len(pages)>1: media="application/zip"
            name = f"converted.{target}" if len(pages)==1 else "converted-pages.zip"
        elif source.endswith(".pdf") and target=="docx":
            import fitz
            doc = Document()
            pdf = fitz.open(stream=raw, filetype="pdf")
            if len(pdf) > 50: pdf.close(); raise HTTPException(413, "PDF exceeds the 50-page DOCX conversion limit")
            for i,page in enumerate(pdf):
                if i: doc.add_page_break()
                pix=page.get_pixmap(matrix=fitz.Matrix(2,2), alpha=False)
                image=io.BytesIO(pix.tobytes("png"))
                doc.add_picture(image, width=DocxInches(6.5))
            pdf.close()
            buf=io.BytesIO(); doc.save(buf); payload=buf.getvalue()
            media="application/vnd.openxmlformats-officedocument.wordprocessingml.document"; name="visual-pages.docx"
        elif source.endswith(".docx") and target=="pdf":
            with tempfile.TemporaryDirectory() as tmp:
                src=os.path.join(tmp,"input.docx"); open(src,"wb").write(raw)
                outdir=os.path.join(tmp,"out"); os.mkdir(outdir)
                if not shutil.which("libreoffice"): raise HTTPException(501,"LibreOffice is required for DOCX-to-PDF conversion. Deploy the full backend Docker image with LibreOffice.")
                proc=subprocess.run(["libreoffice","--headless","--convert-to","pdf","--outdir",outdir,src],capture_output=True,timeout=90)
                result=os.path.join(outdir,"input.pdf")
                if proc.returncode or not os.path.exists(result): raise HTTPException(422,"DOCX conversion failed")
                payload=open(result,"rb").read()
            media="application/pdf"; name="converted.pdf"
        elif source.endswith((".png",".jpg",".jpeg",".webp",".tif",".tiff")):
            with Image.open(io.BytesIO(raw)) as im:
                if target=="pdf":
                    image=im.copy()
                    if image.mode not in ("RGB","L"): image=image.convert("RGB")
                    buf=io.BytesIO(); image.save(buf,format="PDF",resolution=72)
                    payload=buf.getvalue(); media="application/pdf"; name="converted.pdf"
                elif target in {"png","jpg","jpeg"}:
                    image=im.copy()
                    if target in {"jpg","jpeg"}:
                        if image.mode not in ("RGB","L"): image=image.convert("RGB")
                        buf=io.BytesIO(); image.save(buf,format="JPEG",quality=max(1,min(100,quality)),subsampling=0,optimize=True)
                        media="image/jpeg"; name="converted.jpg"
                    else:
                        buf=io.BytesIO(); image.save(buf,format="PNG",optimize=False)
                        media="image/png"; name="converted.png"
                    payload=buf.getvalue()
                else: raise HTTPException(400,"This source/target combination is unsupported")
        else:
            raise HTTPException(400,"Unsupported source/target combination")
    except HTTPException: raise
    except Exception as exc: raise HTTPException(422,f"Conversion failed: {exc}")
    return StreamingResponse(io.BytesIO(payload),media_type=media,headers={"Content-Disposition":f'attachment; filename="{name}"'})

@app.post("/v1/images/enhance")
def enhance_image(payload: EnhanceRequest, authorization: Optional[str] = Header(default=None)):
    authorize(authorization)
    try:
        raw=decode_data_url(payload.imageData)
        with Image.open(io.BytesIO(raw)) as src:
            image=ImageOps.exif_transpose(src).convert("RGB")
            if image.width*image.height > 12_000_000: raise ValueError("Source image exceeds the 12-megapixel limit")
            if payload.scale>1:
                image=image.resize((image.width*payload.scale,image.height*payload.scale),Image.Resampling.LANCZOS)
            image=ImageEnhance.Contrast(image).enhance(payload.contrast)
            image=ImageEnhance.Sharpness(image).enhance(payload.sharpen)
            image=image.filter(ImageFilter.UnsharpMask(radius=1.4,percent=115,threshold=3))
            out=io.BytesIO(); image.save(out,"PNG",optimize=True)
        return {"imageData":"data:image/png;base64,"+base64.b64encode(out.getvalue()).decode("ascii"),
                "width":image.width,"height":image.height,"method":"classical-enhancement"}
    except Exception as exc: raise HTTPException(400,f"Image enhancement failed: {exc}")

@app.post("/v1/images/inpaint")
async def inpaint_image(image: UploadFile=File(...), mask: UploadFile=File(...),
                        radius: int=Form(5), authorization: Optional[str]=Header(default=None)):
    authorize(authorization)
    try:
        import cv2, numpy as np
        if not 1 <= radius <= 20: raise HTTPException(400,"Radius must be 1–20")
        img=Image.open(io.BytesIO(await image.read())).convert("RGB")
        msk=Image.open(io.BytesIO(await mask.read())).convert("L")
        if img.size != msk.size: raise HTTPException(400,"Mask dimensions must match image dimensions")
        result=cv2.inpaint(np.array(img)[:,:,::-1],np.array(msk),radius,cv2.INPAINT_TELEA)
        out=io.BytesIO(); Image.fromarray(result[:,:,::-1]).save(out,"PNG")
        return StreamingResponse(io.BytesIO(out.getvalue()),media_type="image/png")
    except HTTPException: raise
    except Exception as exc: raise HTTPException(400,f"Inpainting failed: {exc}")

@app.post("/v1/ai/command")
async def ai_command(payload: Command, authorization: Optional[str]=Header(default=None)):
    authorize(authorization)
    api_key=os.getenv("OPENAI_API_KEY")
    base=os.getenv("OPENAI_BASE_URL","https://api.openai.com/v1")
    model=os.getenv("OPENAI_MODEL","gpt-4.1-mini")
    if api_key:
        import httpx
        system=("Convert the user's slide-edit request into a minimal JSON object. "
                "Allowed keys: title, text, fontSize (8..96), fontColor (#RRGGBB), backgroundColor (#RRGGBB), "
                "bold (boolean), alignment (left|center|right). Never return code or HTML. "
                "If uncertain, return {}. Output JSON only.")
        async with httpx.AsyncClient(timeout=35) as client:
            response=await client.post(base.rstrip("/")+"/chat/completions",
                headers={"Authorization":f"Bearer {api_key}"},
                json={"model":model,"temperature":0.1,"response_format":{"type":"json_object"},
                      "messages":[{"role":"system","content":system},{"role":"user","content":json.dumps({"prompt":payload.prompt,"current_slide":payload.slide},ensure_ascii=False)}]})
        if response.status_code>=400: raise HTTPException(502,"AI provider request failed")
        try:
            content=response.json()["choices"][0]["message"]["content"]
            result=json.loads(content)
        except Exception: raise HTTPException(502,"AI provider returned invalid JSON")
    else:
        prompt=payload.prompt.strip()
        result={}
        for key,pattern in {
            "title":r"(?:title|heading)\s+(?:to\s+)?[\"“']([^\"”']{1,200})",
            "text":r"(?:text|caption|subtitle)\s+(?:to\s+)?[\"“']([^\"”']{1,1000})",
            "fontColor":r"(?:font|text)\s+colou?r\s+(?:to\s+)?(#[0-9a-fA-F]{6})"
        }.items():
            match=re.search(pattern,prompt,re.I)
            if match: result[key]=match.group(1)
        size=re.search(r"(?:font\s*size|size)\s*(?:to|=)?\s*(\d{1,2})",prompt,re.I)
        if size and 8<=int(size.group(1))<=96: result["fontSize"]=int(size.group(1))
        if re.search(r"\bbold\b",prompt,re.I): result["bold"]=True
    allowed={"title","text","fontSize","fontColor","backgroundColor","bold","alignment"}
    result={k:v for k,v in result.items() if k in allowed}
    if "fontSize" in result and not (isinstance(result["fontSize"],int) and 8<=result["fontSize"]<=96): result.pop("fontSize")
    for k in ("fontColor","backgroundColor"):
        if k in result and (not isinstance(result[k],str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",result[k])): result.pop(k)
    if "alignment" in result and result["alignment"] not in {"left","center","right"}: result.pop("alignment")
    return {"patch":result,"provider":"configured-ai" if api_key else "local-parser"}
