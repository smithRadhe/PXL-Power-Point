import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";

const payloadSchema = z.object({
  title: z.string().max(160).default("PXL Presentation"),
  engine: z.enum(["python", "java"]).default("python"),
  mode: z.enum(["converter", "serial", "studio"]).default("studio"),
  slides: z.array(z.object({
    title: z.string().max(300),
    text: z.string().max(5000),
    imageName: z.string().optional(),
    imageData: z.string().max(25_000_000).optional(),
    fontSize: z.number().int().min(8).max(96).optional(),
    fontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    backgroundColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    fontFamily: z.string().max(80).optional(),
    bold: z.boolean().optional(),
    animation: z.enum(["none","fade","fly","zoom","wipe"]).optional()
  })).min(1).max(40),
  transition: z.enum(["none","fade"]).optional()
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = payloadSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const payloadBytes = new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength;
  if (payloadBytes > 4_000_000) return NextResponse.json({ error: "This deployment accepts presentation payloads up to 4 MB. Reduce image sizes or configure direct object-storage export for larger decks." }, { status: 413 });
  if (parsed.data.mode === "serial" && (parsed.data.slides.length < 2 || parsed.data.slides.some((slide) => !slide.imageData))) return NextResponse.json({ error: "Serial Slide-Share requires 2–40 slides, each containing a PNG or JPEG image." }, { status: 400 });
  const engine = parsed.data.engine;
  const base = engine === "java" ? process.env.JAVA_API_URL : process.env.PYTHON_API_URL;
  const token = engine === "java" ? process.env.JAVA_API_TOKEN : process.env.PYTHON_API_TOKEN;
  if (!base) return NextResponse.json({ error: `${engine.toUpperCase()}_API_URL is not configured.` }, { status: 503 });
  if (!token) return NextResponse.json({ error: `${engine.toUpperCase()}_API_TOKEN is not configured.` }, { status: 503 });
  const { engine: _engine, mode: _mode, ...deck } = parsed.data;
  let upstream: Response;
  try { upstream = await fetch(`${base}/v1/presentations/pptx`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify(deck),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000)
  }); } catch (error) {
    console.error("PPTX backend request failed", error);
    return NextResponse.json({ error: "Presentation service is unavailable or timed out." }, { status: 502 });
  }
  if (!upstream.ok) return NextResponse.json({ error: "Presentation backend failed.", detail: await upstream.text() }, { status: 502 });
  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="pxl-${engine}-presentation.pptx"`
    }
  });
}
