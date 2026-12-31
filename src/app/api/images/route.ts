import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { z } from "zod";
const schema = z.object({ imageData: z.string().max(5_500_000), scale: z.number().int().min(1).max(4).default(2) });
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const base=process.env.PYTHON_API_URL, token=process.env.PYTHON_API_TOKEN;
  if (!base || !token) return NextResponse.json({ error: "Image service is not configured." }, { status: 503 });
  const response=await fetch(`${base}/v1/images/enhance`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(parsed.data),cache:"no-store"});
  if (!response.ok) return NextResponse.json({error:"Enhancement failed."},{status:502});
  return NextResponse.json(await response.json());
}
