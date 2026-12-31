"use client";
import { useEffect, useRef, useState } from "react";

export function InpaintEditor({ imageData, onApply, onClose }: {
  imageData: string; onApply: (dataUrl: string) => void; onClose: () => void;
}) {
  const imageCanvas=useRef<HTMLCanvasElement>(null);
  const maskCanvas=useRef<HTMLCanvasElement>(null);
  const [radius,setRadius]=useState(18);
  const [busy,setBusy]=useState(false);
  const drawing=useRef(false);

  useEffect(()=>{
    const image=new Image();
    image.onload=()=>{
      const width=image.width,height=image.height;
      for(const canvas of [imageCanvas.current,maskCanvas.current]){
        if(canvas){canvas.width=width;canvas.height=height;}
      }
      const ctx=imageCanvas.current?.getContext("2d");
      if(ctx)ctx.drawImage(image,0,0,width,height);
    };
    image.src=imageData;
  },[imageData]);

  function point(event:React.PointerEvent<HTMLCanvasElement>){
    const canvas=maskCanvas.current!;
    const rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};
  }
  function start(event:React.PointerEvent<HTMLCanvasElement>){
    drawing.current=true;event.currentTarget.setPointerCapture(event.pointerId);
    const canvas=maskCanvas.current!;
    const p=point(event),ctx=canvas.getContext("2d");
    if(ctx){ctx.fillStyle="rgba(255,255,255,0.9)";ctx.beginPath();ctx.arc(p.x,p.y,radius*(canvas.width/canvas.getBoundingClientRect().width),0,Math.PI*2);ctx.fill();}
  }
  function move(event:React.PointerEvent<HTMLCanvasElement>){
    if(!drawing.current)return;
    const canvas=maskCanvas.current!;
    const p=point(event),ctx=canvas.getContext("2d");
    if(ctx){ctx.fillStyle="rgba(255,255,255,0.9)";ctx.beginPath();ctx.arc(p.x,p.y,radius*(canvas.width/canvas.getBoundingClientRect().width),0,Math.PI*2);ctx.fill();}
  }
  function stop(){drawing.current=false;}
  function clear(){const c=maskCanvas.current,cx=c?.getContext("2d");if(c&&cx)cx.clearRect(0,0,c.width,c.height);}
  async function apply(){
    const base=imageCanvas.current,mask=maskCanvas.current;if(!base||!mask)return;
    setBusy(true);
    try{
      const imageBlob=await new Promise<Blob>((resolve,reject)=>base.toBlob(b=>b?resolve(b):reject(new Error("Could not read image")),"image/png"));
      const maskBlob=await new Promise<Blob>((resolve,reject)=>mask.toBlob(b=>b?resolve(b):reject(new Error("Could not create mask")),"image/png"));
      const form=new FormData();form.append("image",imageBlob,"source.png");form.append("mask",maskBlob,"mask.png");form.append("radius",String(Math.max(1,Math.min(20,Math.round(radius/3)))));
      const response=await fetch("/api/images/inpaint",{method:"POST",body:form});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error??"Inpainting failed.");}
      const blob=await response.blob();
      const result=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(blob)});
      onApply(result);onClose();
    }catch(error){alert(error instanceof Error?error.message:"Object removal failed.");}
    finally{setBusy(false);}
  }
  return <div className="border rounded-xl p-3 space-y-3" style={{borderColor:"var(--line)"}}>
    <div className="text-sm font-semibold">Object remover · Paint over the object</div>
    <div className="relative w-full overflow-auto" style={{maxHeight:360}}>
      <canvas ref={imageCanvas} className="block max-w-full h-auto"/>
      <canvas ref={maskCanvas} className="absolute left-0 top-0 max-w-full h-auto touch-none cursor-crosshair"
        onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />
    </div>
    <label className="text-xs block">Brush size: {radius}px<input type="range" min="4" max="60" value={radius} onChange={e=>setRadius(Number(e.target.value))} className="w-full"/></label>
    <div className="flex gap-2"><button className="action secondary" onClick={clear}>Clear mask</button><button className="action" disabled={busy} onClick={apply}>{busy?"Removing…":"Remove object"}</button><button className="action secondary" onClick={onClose}>Close</button></div>
    <p className="muted text-xs">Mask-based OpenCV inpainting. Results depend on surrounding pixels; review before using the edited image.</p>
  </div>;
}
