import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { z } from "zod";

const schema = z.object({ prompt: z.string().min(1).max(2000), slide: z.record(z.string(), z.unknown()).optional() });
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Sign in to use the command assistant." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const base = process.env.PYTHON_API_URL, token = process.env.PYTHON_API_TOKEN;
  if (!base || !token) return NextResponse.json({ error: "AI command service is not configured." }, { status: 503 });
  const response = await fetch(`${base}/v1/ai/command`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(parsed.data), cache: "no-store"
  });
  if (!response.ok) return NextResponse.json({ error: "Command service failed." }, { status: 502 });
  return NextResponse.json(await response.json());
}
