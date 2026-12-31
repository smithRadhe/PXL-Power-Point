import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { z } from "zod";

const schema=z.object({
 title:z.string().max(160).default("PXL Presentation"),
 slides:z.array(z.object({
  title:z.string().max(300).default(""), text:z.string().max(5000).default(""),
  imageName:z.string().max(255).optional(), imageData:z.string().max(25_000_000).optional(),
  fontSize:z.number().int().min(8).max(96).optional(), fontColor:z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  backgroundColor:z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), fontFamily:z.string().max(80).optional(),
  bold:z.boolean().optional(), animation:z.enum(["none","fade","fly","zoom","wipe"]).optional()
 })).min(1).max(40)
});
function pyQuote(value:string){return JSON.stringify(value);}
function javaQuote(value:string){return JSON.stringify(value).replace(/\\u2028/g," ");}
export async function POST(request:Request){
 const session=await auth(); if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
 const parsed=schema.safeParse(await request.json()); if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
 const {title,slides}=parsed.data;
 if (new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > 4_000_000) return NextResponse.json({error:"Source generation payload exceeds the 4 MB deployment limit."},{status:413});
 const serialized=JSON.stringify(slides);
 const py=`import base64, io, json
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.oxml.xmlchemy import OxmlElement

slides = json.loads(${pyQuote(serialized)})
prs = Presentation(); prs.slide_width=Inches(13.333); prs.slide_height=Inches(7.5)
def rgb(value): return RGBColor(int(value[1:3],16), int(value[3:5],16), int(value[5:7],16))
for i, data in enumerate(slides, start=1):
    slide=prs.slides.add_slide(prs.slide_layouts[6])
    fill=slide.background.fill; fill.solid(); fill.fore_color.rgb=rgb(data.get('backgroundColor','#FFFFFF'))
    if data.get('imageData'):
        raw=base64.b64decode(data['imageData'].split(',',1)[1]); slide.shapes.add_picture(io.BytesIO(raw), Inches(0), Inches(0), width=prs.slide_width, height=prs.slide_height)
    box=slide.shapes.add_textbox(Inches(.7), Inches(.55), Inches(11.9), Inches(1.25))
    p=box.text_frame.paragraphs[0]; p.text=data.get('title',''); p.font.size=Pt(data.get('fontSize',30)); p.font.bold=data.get('bold',True); p.font.color.rgb=rgb(data.get('fontColor','#1C233A')); p.font.name=data.get('fontFamily','Arial')
    if data.get('text'):
        body=slide.shapes.add_textbox(Inches(.8), Inches(5.7), Inches(11.7), Inches(1.0)); bp=body.text_frame.paragraphs[0]; bp.text=data['text']; bp.font.size=Pt(18)
    n=slide.shapes.add_textbox(Inches(12.25), Inches(7.05), Inches(.5), Inches(.25)); n.text_frame.paragraphs[0].text=str(i)
    if data.get('animation') == 'fade':
        trans=OxmlElement('p:transition'); trans.set('spd','med'); trans.append(OxmlElement('p:fade')); slide._element.append(trans)
prs.save('pxl-presentation-python.pptx')
`;
 const java=`// Java Apache POI source generator: use the complete slide JSON below.
// Dependencies: org.apache.poi:poi-ooxml:5.4.1 and Jackson Databind 2.19.1
import com.fasterxml.jackson.databind.*;
import org.apache.poi.xslf.usermodel.*;
import org.apache.poi.sl.usermodel.PictureData.PictureType;
import java.awt.*; import java.io.*; import java.nio.file.*; import java.util.*; import java.util.Base64;
public class PxlPresentation {
 static Color color(String s, String fallback){String v=s==null?fallback:s; return new Color(Integer.parseInt(v.substring(1,3),16),Integer.parseInt(v.substring(3,5),16),Integer.parseInt(v.substring(5,7),16));}
 public static void main(String[] args) throws Exception {
 String json = ${javaQuote(serialized)}; JsonNode root=new ObjectMapper().readTree(json);
 try(XMLSlideShow ppt=new XMLSlideShow(); FileOutputStream out=new FileOutputStream("pxl-presentation-java.pptx")){ ppt.setPageSize(new Dimension(1280,720)); int i=0;
 for(JsonNode d:root){ i++; XSLFSlide slide=ppt.createSlide(); slide.getBackground().setFillColor(color(d.path("backgroundColor").asText(null),"#FFFFFF"));
 String image=d.path("imageData").asText(""); if(!image.isBlank()){byte[] bytes=Base64.getDecoder().decode(image.substring(image.indexOf(',')+1)); PictureType type=image.startsWith("data:image/jpeg")||image.startsWith("data:image/jpg")?PictureType.JPEG:PictureType.PNG; XSLFPictureData pd=ppt.addPicture(bytes,type); slide.createPicture(pd).setAnchor(new Rectangle(0,0,1280,720));}
 XSLFTextBox title=slide.createTextBox(); title.setAnchor(new Rectangle(65,55,1120,110)); XSLFTextRun tr=title.addNewTextParagraph().addNewTextRun(); tr.setText(d.path("title").asText("")); tr.setFontSize(d.path("fontSize").asDouble(30)); tr.setBold(d.path("bold").asBoolean(true)); tr.setFontColor(color(d.path("fontColor").asText(null),"#1C233A")); tr.setFontFamily(d.path("fontFamily").asText("Arial"));
 String bodyText=d.path("text").asText(""); if(!bodyText.isBlank()){XSLFTextBox body=slide.createTextBox(); body.setAnchor(new Rectangle(75,540,1100,90)); body.addNewTextParagraph().addNewTextRun().setText(bodyText);}
 XSLFTextBox num=slide.createTextBox(); num.setAnchor(new Rectangle(1180,670,50,25)); num.addNewTextParagraph().addNewTextRun().setText(Integer.toString(i));
 } ppt.write(out); } } }
`;
 return NextResponse.json({title,python:py,java,dependencies:{python:"python-pptx",java:"org.apache.poi:poi-ooxml:5.4.1"}});
}
