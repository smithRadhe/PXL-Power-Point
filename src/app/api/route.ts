import { NextResponse } from "next/server";
import { auth } from "@/auth";

export async function POST(request: Request) {
  const session=await auth();
  if(!session?.user?.id) return NextResponse.json({error:"Unauthorized"},{status:401});
  const base=process.env.PYTHON_API_URL, token=process.env.PYTHON_API_TOKEN;
  if(!base||!token) return NextResponse.json({error:"Conversion service is not configured."},{status:503});
  const form=await request.formData();
  const file=form.get("file"), target=form.get("target");
  if(!(file instanceof File)||typeof target!=="string") return NextResponse.json({error:"File and target are required."},{status:400});
  if(file.size>4*1024*1024) return NextResponse.json({error:"Maximum file size is 4 MB through the Vercel proxy."},{status:413});
  const upstream=await fetch(`${base}/v1/files/convert`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:form,cache:"no-store"});
  if(!upstream.ok) return NextResponse.json({error:"Conversion failed.",detail:await upstream.text()},{status:422});
  return new Response(await upstream.arrayBuffer(),{headers:{
    "Content-Type":upstream.headers.get("Content-Type")??"application/octet-stream",
    "Content-Disposition":upstream.headers.get("Content-Disposition")??'attachment; filename="converted.bin"',
    "Cache-Control":"private, no-store"
  }});
}
