import { NextResponse } from "next/server";
import { auth } from "@/auth";
export async function POST(request:Request){
 const session=await auth(); if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
 const base=process.env.PYTHON_API_URL, token=process.env.PYTHON_API_TOKEN;
 if(!base||!token)return NextResponse.json({error:"Image inpainting service is not configured."},{status:503});
 const form=await request.formData();
 const image=form.get("image"),mask=form.get("mask");
 if(!(image instanceof File)||!(mask instanceof File))return NextResponse.json({error:"Image and mask are required."},{status:400});
 if(image.size>2*1024*1024||mask.size>2*1024*1024)return NextResponse.json({error:"Image/mask exceeds 2 MB."},{status:413});
 const response=await fetch(`${base}/v1/images/inpaint`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:form,cache:"no-store"});
 if(!response.ok)return NextResponse.json({error:"Object removal failed.",detail:await response.text()},{status:422});
 return new Response(await response.arrayBuffer(),{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
}
