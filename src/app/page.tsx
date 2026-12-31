"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { useSession } from "next-auth/react";
import { useWorkspace, type Mode } from "@/store/workspace";
import { InpaintEditor } from "@/components/InpaintEditor";
import { Menu, Plus, Library, Store, History, Settings, Moon, Sun, Upload, WandSparkles, Download, Save, Trash2, ChevronRight, FileImage, Presentation, FileText, LogIn, LogOut } from "lucide-react";

const modes: { id: Mode; label: string; detail: string }[] = [
  { id: "converter", label: "Lossless Converter", detail: "PDF, document and image tools" },
  { id: "serial", label: "Serial Slide-Share", detail: "Build a numbered deck from 2–40 images" },
  { id: "studio", label: "AI Presentation Studio", detail: "Design slides with manual and prompt controls" }
];

export default function Home() {
  const { data: session } = useSession();
  const state = useWorkspace();
  const [section, setSection] = useState<"workspace"|"library"|"store"|"history"|"settings">("workspace");
  const [notice, setNotice] = useState("");
  const [assets, setAssets] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [storeItems,setStoreItems]=useState<any[]>([]);
  const [convertTarget, setConvertTarget] = useState("png");
  const [exportEngine, setExportEngine] = useState<"python"|"java">("python");
  const [busy, setBusy] = useState(false);
  const [exportUrl,setExportUrl]=useState<string|null>(null);
  const [showInpaint,setShowInpaint]=useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const converterRef = useRef<HTMLInputElement>(null);
  const assetRef = useRef<HTMLInputElement>(null);
  const current = state.slides[state.activeSlide] ?? state.slides[0];
  const darkClass = state.dark ? "dark" : "";
  const countLabel = useMemo(() => `${state.slides.length} slide${state.slides.length === 1 ? "" : "s"}`, [state.slides.length]);
  useEffect(() => {
    if (session?.user) fetch("/api/settings").then(r => r.ok ? r.json() : null).then(d => {
      if (d?.settings?.theme) state.setDark(d.settings.theme === "dark");
    }).catch(() => undefined);
  }, [session?.user?.id]);
  useEffect(() => {
    if (section === "library" && session?.user) fetch("/api/assets").then(r=>r.ok?r.json():Promise.reject()).then(d=>setAssets(d.assets??[])).catch(()=>setNotice("Could not load your library."));
    if (section === "store") fetch("/api/store").then(r=>r.ok?r.json():Promise.reject()).then(d=>setStoreItems(d.items??[])).catch(()=>setNotice("Could not load Store items."));
    if (section === "history" && session?.user) fetch("/api/projects").then(r=>r.ok?r.json():Promise.reject()).then(d=>setHistory(d.projects??[])).catch(()=>setNotice("Could not load project history."));
  }, [section, session?.user]);

  async function createDeck() {
    if (state.mode !== "serial" && state.mode !== "studio") { setNotice("Choose Serial Slide-Share or Studio to create a presentation."); return; }
    if (state.mode === "serial" && (state.slides.length < 2 || state.slides.length > 40)) { setNotice("Serial Slide-Share requires 2–40 images."); return; }
    try {
      const response = await fetch("/api/export/pptx", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ title:state.title, slides:state.slides, engine:exportEngine, mode:state.mode }) });
      if (!response.ok) throw new Error("Export service unavailable. Start the FastAPI backend and configure PYTHON_API_URL.");
      const blob = await response.blob();
      if(exportUrl) URL.revokeObjectURL(exportUrl);
      setExportUrl(URL.createObjectURL(blob));
      setNotice(`${exportEngine === "java" ? "Java Apache POI" : "Python python-pptx"} PowerPoint created (${(blob.size/1024).toFixed(1)} KB). Use Download to save it.`);
    } catch (e) { setNotice(e instanceof Error ? e.message : "Export failed."); }
  }

  function downloadCreatedFile() {
    if(!exportUrl)return;
    const a=document.createElement("a");a.href=exportUrl;a.download="pxl-presentation.pptx";a.click();
  }

  async function saveProject() {
    if (!session?.user) { setNotice("Sign in with Google before saving to your account."); return; }
    try {
      const response = await fetch("/api/projects", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ modeType:state.mode, title:state.title, slideStateJson:{ slides:state.slides } }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not save project.");
      setNotice("Project saved to your database.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save project."); }
  }

  async function convertFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", file); form.append("target", convertTarget);
      const response = await fetch("/api/files/convert", { method:"POST", body:form });
      if (!response.ok) { const error=await response.json().catch(()=>({})); throw new Error(error.error ?? "Conversion failed."); }
      const blob=await response.blob(); const url=URL.createObjectURL(blob);
      const disposition=response.headers.get("Content-Disposition")??"";
      const match=disposition.match(/filename="?([^";]+)"?/i);
      const a=document.createElement("a"); a.href=url; a.download=match?.[1]??`converted.${convertTarget}`; a.click();
      URL.revokeObjectURL(url); setNotice("Conversion complete. Check the downloaded file.");
    } catch(e) { setNotice(e instanceof Error?e.message:"Conversion failed."); }
    finally { setBusy(false); }
  }

  async function saveAsset(file: File | undefined) {
    if (!file) return;
    if (!session?.user) { setNotice("Sign in before saving assets to My Library."); return; }
    setBusy(true);
    try {
      const form=new FormData(); form.append("file",file);
      const response=await fetch("/api/assets",{method:"POST",body:form});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error??"Upload failed.");
      setAssets(a=>[data.asset,...a]); setNotice("Asset uploaded to your private library.");
    } catch(e) { setNotice(e instanceof Error?e.message:"Upload failed."); }
    finally { setBusy(false); }
  }

  async function reuseAsset(asset:any) {
    if (!(["image/png", "image/jpeg"].includes(asset.fileType))) { setNotice("Only PNG and JPEG assets can be inserted into both PowerPoint engines. Convert this file first."); return; }
    if (state.slides.length >= 40) { setNotice("A presentation can contain no more than 40 slides."); return; }
    const existingBytes = state.slides.reduce((sum, slide) => sum + Math.floor((slide.imageData?.length ?? 0) * 0.75), 0);
    if (existingBytes + asset.sizeKb * 1024 > 2_800_000) { setNotice("The total image size in this presentation must stay below 2.8 MB on this Vercel proxy."); return; }
    try {
      const response=await fetch(`/api/assets/${asset.id}/download`);
      if(!response.ok) throw new Error();
      const blob=await response.blob();
      const dataUrl=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(blob)});
      state.addSlides([{id:crypto.randomUUID(),title:asset.fileName,text:"",imageName:asset.fileName,imageData:dataUrl}]);
      setSection("workspace"); setNotice("Image reused in the active workspace.");
    } catch { setNotice("Could not reuse this asset."); }
  }

  async function persistTheme(next:boolean) {
    state.setDark(next);
    if(session?.user) await fetch("/api/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({theme:next?"dark":"light"})}).catch(()=>undefined);
  }

  async function enhanceCurrentImage() {
    if(!current.imageData){setNotice("Select a slide with an image first.");return;}
    setBusy(true);
    try {
      const response=await fetch("/api/images/enhance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({imageData:current.imageData,scale:2})});
      const data=await response.json(); if(!response.ok)throw new Error(data.error??"Enhancement failed.");
      state.updateSlide(current.id,{imageData:data.imageData}); setNotice(`Image enhanced to ${data.width} × ${data.height} (${data.method}).`);
    } catch(e){setNotice(e instanceof Error?e.message:"Image enhancement failed.");}
    finally{setBusy(false);}
  }

  async function deleteAsset(id:string) {
    const response=await fetch(`/api/assets/${id}`,{method:"DELETE"});
    if(response.ok) setAssets(a=>a.filter(x=>x.id!==id)); else setNotice("Asset deletion failed.");
  }

  async function downloadSources() {
    try {
      if (!session?.user) { setNotice("Sign in with Google before generating source files."); return; }
      if (!session?.user) { setNotice("Sign in with Google before generating source files."); return; }
      const response=await fetch("/api/export/source",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:state.title,slides:state.slides})});
      const data=await response.json(); if(!response.ok) throw new Error(data.error??"Source generation failed.");
      const files=[["pxl-presentation.py",data.python],["PxlPresentation.java",data.java]];
      for(const [name,content] of files) {
        const blob=new Blob([content],{type:"text/plain;charset=utf-8"}); const url=URL.createObjectURL(blob);
        const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
      }
      setNotice("Python and Java source files generated.");
    } catch(e) { setNotice(e instanceof Error?e.message:"Source generation failed."); }
  }

  function applyStoreItem(item:any) {
    const config=item.configJson??{};
    if(config.backgroundColor || config.fontColor || config.fontFamily) {
      state.updateSlide(current.id,{
        ...(config.backgroundColor?{backgroundColor:config.backgroundColor}:{}),
        ...(config.fontColor?{fontColor:config.fontColor}:{}),
        ...(config.fontFamily?{fontFamily:config.fontFamily}:{})
      } as any);
      setNotice(`${item.name} applied to the selected slide.`);
    } else if(config.transition) {
      state.updateSlide(current.id,{animation:config.transition} as any);
      setNotice(`${item.name} selected.`);
    } else setNotice("This store item is informational in the current build.");
  }

  async function uploadFiles(files: FileList | null) {
    if (!files) return;
    const chosen = Array.from(files);
    if (state.slides.length + chosen.length > 40) { setNotice("A presentation can contain no more than 40 slides."); return; }
    const imageFiles = chosen.filter(f => f.type === "image/png" || f.type === "image/jpeg");
    if (imageFiles.length !== chosen.length) { setNotice("PowerPoint slide images must be PNG or JPEG. Convert other image formats in the Converter first."); return; }
    const existingImageBytes = state.slides.reduce((sum, slide) => sum + Math.floor((slide.imageData?.length ?? 0) * 0.75), 0);
    const incomingImageBytes = imageFiles.reduce((sum, file) => sum + file.size, 0);
    if (existingImageBytes + incomingImageBytes > 2_800_000) { setNotice("For this Vercel upload route, keep the total images in one presentation below 2.8 MB. Larger decks need direct object-storage uploads."); return; }
    const slides = await Promise.all(imageFiles.map(async (f, i) => ({
      id: crypto.randomUUID(), title: `Slide ${state.slides.length+i+1}`, text: "",
      imageName: f.name, imageData: await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(f);
      })
    })));
    state.addSlides(slides); setNotice(`${slides.length} image(s) added in selection order.`);
  }

  async function runCommand() {
    const prompt=state.command.trim(); if(!prompt) return;
    setBusy(true);
    try {
      const response=await fetch("/api/ai/command",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,slide:current})});
      const data=await response.json(); if(!response.ok) throw new Error(data.error??"Command could not be processed.");
      const patch=data.patch??{};
      const cleanTitle=typeof patch.title==="string"?patch.title:undefined;
      const cleanText=typeof patch.text==="string"?patch.text:undefined;
      state.updateSlide(current.id,{
        ...(cleanTitle!==undefined?{title:cleanTitle}:{}),
        ...(cleanText!==undefined?{text:cleanText}:{}),
        ...(typeof patch.fontSize==="number"?{fontSize:patch.fontSize}:{}),
        ...(typeof patch.fontColor==="string"?{fontColor:patch.fontColor}:{}),
        ...(typeof patch.backgroundColor==="string"?{backgroundColor:patch.backgroundColor}:{}),
        ...(typeof patch.bold==="boolean"?{bold:patch.bold}:{})
      } as any);
      setNotice(Object.keys(patch).length?`Command applied (${data.provider}).`:"No supported slide edit was found in that command.");
      state.setCommand("");
    } catch(e) { setNotice(e instanceof Error?e.message:"Command failed."); }
    finally { setBusy(false); }
  }

  return <main className={darkClass}>
    <div className={`workspace ${state.navOpen?"nav-open":""} ${state.toolsOpen?"tools-open":""}`}>
      <aside className={`nav-col panel border-r flex flex-col p-2 gap-2 ${state.navOpen?"open":""}`}>
        <button onClick={state.toggleNav} className="h-11 rounded-xl flex items-center gap-3 px-2 font-bold text-sm"><Menu size={20}/>{state.navOpen && "PXL-Power-Point"}</button>
        <button onClick={()=>{state.reset();setSection("workspace");}} className="navbtn"><Plus size={18}/>{state.navOpen&&"New Project"}</button>
        <button onClick={()=>setSection("library")} className="navbtn"><Library size={18}/>{state.navOpen&&"My Library"}</button>
        <button onClick={()=>setSection("store")} className="navbtn"><Store size={18}/>{state.navOpen&&"Store"}</button>
        <div className="text-xs muted px-2 pt-3">{state.navOpen?"MODES":" "}</div>
        {modes.map(m=><button key={m.id} onClick={()=>{state.setMode(m.id);setSection("workspace");}} className={`navbtn ${state.mode===m.id?"active":""}`} title={m.label}><Presentation size={18}/>{state.navOpen&&m.label}</button>)}
        <button onClick={()=>setSection("history")} className="navbtn mt-2"><History size={18}/>{state.navOpen&&"All History"}</button>
        <div className="mt-auto border-t pt-2" style={{borderColor:"var(--line)"}}>
          <button onClick={()=>setSection("settings")} className="navbtn"><Settings size={18}/>{state.navOpen&&"Settings"}</button>
        </div>
      </aside>

      <aside className="tools-col panel border-r p-3 overflow-y-auto">
        <div className="font-semibold text-sm mb-1">{modes.find(m=>m.id===state.mode)?.label}</div>
        <p className="muted text-xs mb-5">{modes.find(m=>m.id===state.mode)?.detail}</p>
        {state.mode==="converter" ? <div className="space-y-3">
          <div className="text-xs font-semibold">CONVERSION TOOLS</div>
          <select className="field" value={convertTarget} onChange={e=>setConvertTarget(e.target.value)}>
            <option value="png">PDF / Image → PNG</option><option value="jpg">PDF / Image → JPEG</option><option value="pdf">Image / DOCX → PDF</option><option value="docx">PDF → DOCX (visual page images)</option>
          </select>
          <button className="action w-full" disabled={busy} onClick={()=>converterRef.current?.click()}><Upload size={16}/>{busy?"Processing…":"Choose file & convert"}</button>
          <input ref={converterRef} type="file" hidden accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.tif,.tiff" onChange={e=>convertFile(e.target.files?.[0])}/>
          <p className="text-xs muted">PDF-to-DOCX embeds page images to preserve appearance; it does not recreate editable text. JPEG conversion is lossy. PNG output is lossless.</p>
          <button className="action secondary w-full" onClick={()=>fileRef.current?.click()}>Add image to slide</button>
        </div> : state.mode==="serial" ? <div className="space-y-3">
          <div className="text-xs font-semibold">SERIAL SLIDES</div><div className="tooltile"><FileImage size={16}/> {countLabel}</div>
          <button className="action w-full" onClick={()=>fileRef.current?.click()}><Upload size={16}/> Add 2–40 images</button>
          <p className="text-xs muted">Images are appended in browser selection order. Reorder controls are available in the slide list.</p>
          {state.slides.map((s,i)=><div key={s.id} className="flex items-center justify-between text-xs border rounded-lg p-2" style={{borderColor:"var(--line)"}}><span>{i+1}. {s.imageName??s.title}</span><div className="flex gap-1"><button onClick={()=>state.setActiveSlide(i)}>Open</button><button onClick={()=>state.reorderSlide(i,Math.max(0,i-1))}>↑</button><button onClick={()=>state.reorderSlide(i,Math.min(state.slides.length-1,i+1))}>↓</button></div></div>)}
        </div> : <div className="space-y-3">
          <div className="text-xs font-semibold">DESIGN TOOLKIT</div>
          <div className="tooltile">PXL-Sans · PXL-Serif Pro</div><div className="tooltile">Fade · Fly-In · Zoom · Wipe</div><div className="tooltile">Text · Image · Shape · Background</div>
          <p className="text-xs muted">Choose a slide below to edit it. Move slides up or down to change presentation order.</p>
          <div className="space-y-2">{state.slides.map((slide,index)=><div key={slide.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-xs" style={{borderColor:"var(--line)"}}><button className="min-w-0 flex-1 truncate text-left" onClick={()=>state.setActiveSlide(index)}>{index+1}. {slide.title || "Untitled slide"}</button><div className="flex gap-2"><button disabled={index===0} onClick={()=>state.reorderSlide(index,index-1)}>↑</button><button disabled={index===state.slides.length-1} onClick={()=>state.reorderSlide(index,index+1)}>↓</button></div></div>)}</div>
        </div>}
      </aside>

      <section className="control-col panel border-r p-4 overflow-y-auto flex flex-col gap-4">
        <div><div className="text-sm font-bold">Workspace Controls</div><div className="text-xs muted mt-1">Manual editing + command assistant</div></div>
        <label className="text-xs font-semibold">PROJECT NAME<input className="field mt-1" value={state.title} onChange={e=>state.setTitle(e.target.value)}/></label>
        <div className="border-t pt-3 space-y-3" style={{borderColor:"var(--line)"}}>
          <div className="text-xs font-semibold">SELECTED SLIDE · {state.activeSlide+1}</div>
          <label className="text-xs">Title<input className="field mt-1" value={current.title} onChange={e=>state.updateSlide(current.id,{title:e.target.value})}/></label>
          <label className="text-xs">Text / caption<textarea className="field mt-1 min-h-24" value={current.text} onChange={e=>state.updateSlide(current.id,{text:e.target.value})}/></label>
          <button className="action w-full" onClick={()=>fileRef.current?.click()}><Upload size={16}/> Upload image(s)</button>
          <button className="action secondary w-full" onClick={()=>assetRef.current?.click()}><Library size={16}/> Save file to My Library</button>
          <button className="action secondary w-full" onClick={enhanceCurrentImage} disabled={busy}>Enhance selected image ×2</button>
          <button className="action secondary w-full" onClick={()=>setShowInpaint(v=>!v)} disabled={!current.imageData}>Object remover / eraser brush</button>
          {showInpaint && current.imageData && <InpaintEditor imageData={current.imageData} onApply={data=>state.updateSlide(current.id,{imageData:data})} onClose={()=>setShowInpaint(false)}/>}
          <label className="text-xs">Font size<input type="number" min="8" max="96" className="field mt-1" value={(current as any).fontSize??48} onChange={e=>state.updateSlide(current.id,{fontSize:Math.max(8,Math.min(96,Number(e.target.value)||8))} as any)}/></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={(current as any).bold!==false} onChange={e=>state.updateSlide(current.id,{bold:e.target.checked} as any)}/> Bold title</label>
          <button className="action secondary w-full" disabled={state.slides.length<=1} onClick={()=>state.removeSlide(state.activeSlide)}>Delete selected slide</button>
          <label className="text-xs">Font family<select className="field mt-1" value={(current as any).fontFamily??"Arial"} onChange={e=>state.updateSlide(current.id,{fontFamily:e.target.value} as any)}><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Tahoma">Tahoma</option><option value="Courier New">Courier New</option><option value="Trebuchet MS">Trebuchet MS</option></select></label>
          <label className="text-xs">Background colour<input type="color" className="w-full h-9 mt-1" value={(current as any).backgroundColor??"#ffffff"} onChange={e=>state.updateSlide(current.id,{backgroundColor:e.target.value} as any)}/></label>
          <label className="text-xs">Font colour<input type="color" className="w-full h-9 mt-1" value={(current as any).fontColor??"#20243a"} onChange={e=>state.updateSlide(current.id,{fontColor:e.target.value} as any)}/></label>
          <label className="text-xs">Slide transition<select className="field mt-1" value={(current as any).animation??"fade"} onChange={e=>state.updateSlide(current.id,{animation:e.target.value} as any)}><option value="none">None</option><option value="fade">Fade</option><option value="fly">Fly-in (metadata only)</option><option value="zoom">Zoom (metadata only)</option><option value="wipe">Wipe (metadata only)</option></select></label>
          <input ref={assetRef} type="file" hidden accept=".pdf,.docx,image/*" onChange={e=>saveAsset(e.target.files?.[0])}/>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e=>uploadFiles(e.target.files)}/>
        </div>
        <div className="border-t pt-3 mt-auto" style={{borderColor:"var(--line)"}}>
          <div className="text-xs font-semibold flex items-center gap-2 mb-2"><WandSparkles size={15}/> WRITE COMMAND</div>
          <textarea className="field min-h-28" placeholder='Example: Set the title to "Quarterly Results" and make it bold.' value={state.command} onChange={e=>state.setCommand(e.target.value)}/>
          <button className="action w-full mt-2" onClick={runCommand}>Apply command</button>
          <p className="muted text-[11px] mt-2">Current command engine is deterministic and local; it does not pretend to be an AI model.</p>
        </div>
      </section>

      <section className="stage-col p-5 md:p-7 flex flex-col min-w-0 overflow-hidden">
        <header className="flex items-center justify-between gap-3 mb-5">
          <div><div className="font-bold text-lg">PXL-Power-Point</div><div className="text-xs muted">{modes.find(m=>m.id===state.mode)?.label} · {countLabel}</div></div>
          <div className="flex gap-2 flex-wrap justify-end">
            <select aria-label="PowerPoint engine" className="field !w-auto text-xs" value={exportEngine} onChange={e=>setExportEngine(e.target.value as "python"|"java")}><option value="python">Python engine</option><option value="java">Java Apache POI</option></select>
            {state.mode === "studio" && <button className="action secondary" onClick={()=>state.addSlides([{id:crypto.randomUUID(),title:`Slide ${state.slides.length+1}`,text:""}])} disabled={state.slides.length>=40}><Plus size={15}/> Add slide</button>}
            <button className="action" onClick={createDeck} disabled={busy}>{busy?"Working…":"Create"}</button>
            {exportUrl && <><button className="action secondary" onClick={downloadCreatedFile}><Download size={15}/> Download PPTX</button><button className="action secondary" onClick={saveProject}><Save size={15}/> Save to Database</button></>}
            <button className="action secondary" onClick={downloadSources}>Java / Python</button>
            {session?.user && <button className="action secondary" onClick={saveProject}><Save size={15}/> Save project</button>}
            <button className="iconbtn" onClick={()=>persistTheme(!state.dark)} title="Toggle theme">{state.dark?<Sun size={17}/>:<Moon size={17}/>}</button>
          </div>
        </header>
        {section==="workspace" ? <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 rounded-2xl border flex items-center justify-center overflow-auto p-4" style={{background:state.dark?"#242838":"#e7eaf1",borderColor:"var(--line)"}}>
            <div className="slide-preview shadow-xl" style={{background:(current as any).backgroundColor??"#fff",color:(current as any).fontColor??"#20243a",fontFamily:(current as any).fontFamily??"Arial"}}>
              {current.imageData && <img src={current.imageData} alt={current.imageName??"Slide image"} className="slide-image"/>}
              <div className="slide-copy"><h1 style={{fontSize:`clamp(20px, ${(current as any).fontSize??48}px, 72px)`,fontWeight:(current as any).bold===false?400:750}}>{current.title.replace(/\*\*/g,"")}</h1><p>{current.text}</p></div>
              {state.mode==="serial" && <span className="page-number">{state.activeSlide+1}</span>}
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto py-3">
            {state.slides.map((s,i)=><button key={s.id} onClick={()=>state.setActiveSlide(i)} className={`thumb ${i===state.activeSlide?"selected":""}`}>{s.imageData?<img src={s.imageData} alt=""/>:<span>{i+1}</span>}</button>)}
          </div>
        </div> : <div className="panel border rounded-2xl p-6">
          <h2 className="font-bold text-lg capitalize">{section}</h2>
          {section==="settings" ? <div className="mt-4 space-y-3"><p className="text-sm muted">Account and appearance settings.</p><button className="action" onClick={()=>persistTheme(!state.dark)}>{state.dark?<Sun size={16}/>:<Moon size={16}/>} Toggle appearance</button>{session?.user?<><p className="text-sm">{session.user.email}</p><button className="action secondary" onClick={()=>signOut() }><LogOut size={16}/> Sign out</button></>:<button className="action" onClick={()=>signIn("google")}><LogIn size={16}/> Continue with Google</button>}</div>
          : section==="library" ? <div className="mt-4 space-y-3"><button className="action" onClick={()=>assetRef.current?.click()}><Upload size={15}/> Upload asset</button>{assets.map(a=><div key={a.id} className="flex items-center justify-between gap-3 border rounded-lg p-3 text-sm" style={{borderColor:"var(--line)"}}><div className="min-w-0"><div className="truncate font-medium">{a.fileName}</div><div className="muted text-xs">{a.fileType} · {a.sizeKb} KB</div></div><div className="flex gap-2"><button className="text-xs underline" onClick={()=>reuseAsset(a)}>Reuse</button><button className="text-xs underline" onClick={()=>fetch(`/api/assets/${a.id}/download`).then(async r=>{if(!r.ok)throw new Error();const b=await r.blob();const u=URL.createObjectURL(b);const x=document.createElement("a");x.href=u;x.download=a.fileName;x.click();URL.revokeObjectURL(u)}).catch(()=>setNotice("Download failed."))}>Download</button><button className="text-xs text-red-500" onClick={()=>deleteAsset(a.id)}>Delete</button></div></div>)}</div>
          : section==="history" ? <div className="mt-4 space-y-3">{history.map(h=><div key={h.id} className="border rounded-lg p-3 flex items-center justify-between gap-3" style={{borderColor:"var(--line)"}}><div><div className="font-medium text-sm">{h.title}</div><div className="muted text-xs">{h.modeType} · {new Date(h.createdAt).toLocaleString()}</div></div><div className="flex gap-3"><button className="text-xs underline" onClick={()=>{const slides=h.slideStateJson?.slides;if(Array.isArray(slides)&&slides.length){state.setMode(h.modeType);state.setTitle(h.title);state.loadSlides(slides);setSection("workspace");setNotice("Project reopened.")}}}>Open</button><button className="text-xs text-red-500" onClick={()=>fetch(`/api/projects/${h.id}`,{method:"DELETE"}).then(r=>{if(!r.ok)throw new Error();setHistory(items=>items.filter(x=>x.id!==h.id))}).catch(()=>setNotice("Could not delete project."))}>Delete</button></div></div>)}</div>
          : <div className="mt-4 grid gap-3 sm:grid-cols-2">{storeItems.map(item=><div key={item.id} className="border rounded-xl p-4 flex flex-col gap-2" style={{borderColor:"var(--line)"}}><div className="font-semibold text-sm">{item.name}</div><div className="muted text-xs">{item.category}{item.isPxlOriginal?" · PXL original":""}</div><button className="action secondary mt-auto" onClick={()=>applyStoreItem(item)}>Apply to slide</button></div>)}</div>}
        </div>}
        {notice && <div className="mt-3 text-xs rounded-lg p-3 border" style={{borderColor:"var(--line)"}}>{notice}<button className="float-right" onClick={()=>setNotice("")}>Dismiss</button></div>}
      </section>
    </div>
    <style jsx global>{`
      .navbtn{display:flex;align-items:center;gap:12px;padding:10px;border-radius:10px;font-size:13px;text-align:left;white-space:nowrap}.navbtn:hover,.navbtn.active{background:var(--canvas);color:var(--accent)}
      .field{display:block;width:100%;border:1px solid var(--line);border-radius:9px;padding:9px;background:var(--canvas);color:var(--ink);outline:none}
      .field:focus{border-color:var(--accent)}
      .action{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:var(--accent);color:white;padding:9px 13px;border-radius:10px;font-size:12px;font-weight:650}
      .action:disabled{opacity:.55;cursor:not-allowed}.action.secondary,.iconbtn{background:var(--panel);color:var(--ink);border:1px solid var(--line)}
      .iconbtn{padding:9px;border-radius:10px}.tooltile{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid var(--line);border-radius:10px;font-size:12px}
      .slide-preview{position:relative;width:min(100%,900px);aspect-ratio:16/9;overflow:hidden;display:flex;align-items:center;justify-content:center}
      .slide-image{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#fff}
      .slide-copy{position:relative;z-index:1;text-align:center;padding:7%;max-width:85%;text-shadow:0 1px 2px #fff}
      .slide-copy h1{font-size:clamp(20px,4vw,48px);font-weight:750;line-height:1.1}.slide-copy p{font-size:clamp(12px,1.7vw,22px);margin-top:18px;white-space:pre-wrap}
      .page-number{position:absolute;right:20px;bottom:14px;color:#333;font-size:12px}
      .thumb{width:100px;height:62px;flex:0 0 auto;border:2px solid var(--line);border-radius:8px;overflow:hidden;background:var(--panel);display:grid;place-items:center}
      .thumb img{width:100%;height:100%;object-fit:cover}.thumb.selected{border-color:var(--accent)}
    `}</style>
  </main>;
}
