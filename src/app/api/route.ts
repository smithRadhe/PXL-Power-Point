import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const asset = await prisma.libraryAsset.findFirst({ where: { id, userId: session.user.id } });
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const base = process.env.PYTHON_API_URL;
  const token = process.env.PYTHON_API_TOKEN;
  if (!base || !token) return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });
  const response = await fetch(`${base}/v1/assets/read`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ storageKey: asset.storageKey }), cache: "no-store"
  });
  if (!response.ok) return NextResponse.json({ error: "Could not retrieve asset." }, { status: 502 });
  const data = await response.json() as { data: string };
  const bytes = Buffer.from(data.data, "base64");
  return new Response(bytes, { headers: {
    "Content-Type": asset.fileType, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(asset.fileName)}`,
    "Cache-Control": "private, no-store"
  }});
}
