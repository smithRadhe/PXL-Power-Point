import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { createHash } from "node:crypto";

const backend = process.env.PYTHON_API_URL;
const token = process.env.PYTHON_API_TOKEN;

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const assets = await prisma.libraryAsset.findMany({
    where: { userId: session.user.id }, orderBy: { createdAt: "desc" }, take: 200
  });
  return NextResponse.json({ assets });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!backend || !token) return NextResponse.json({ error: "Storage service is not configured." }, { status: 503 });
  const incoming = await request.formData();
  const file = incoming.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "A file is required." }, { status: 400 });
  if (file.size < 1 || file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "File must be between 1 byte and 4 MB." }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: file.type }), file.name);
  const stored = await fetch(`${backend}/v1/assets`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, cache: "no-store" });
  if (!stored.ok) return NextResponse.json({ error: "Storage service rejected the upload.", detail: await stored.text() }, { status: 502 });
  const metadata = await stored.json() as { storageKey: string; fileName: string; fileType: string; sizeBytes: number };
  try {
    const asset = await prisma.libraryAsset.create({
      data: {
        userId: session.user.id, fileName: metadata.fileName, fileUrl: "private://object",
        storageKey: metadata.storageKey, fileType: metadata.fileType,
        sizeKb: Math.ceil(metadata.sizeBytes / 1024),
        checksum: createHash("sha256").update(bytes).digest("hex")
      }
    });
    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    await fetch(`${backend}/v1/assets/${metadata.storageKey.split("/").map(encodeURIComponent).join("/")}`, {
      method: "DELETE", headers: { Authorization: `Bearer ${token}` }
    }).catch(() => undefined);
    console.error("Asset metadata save failed", error);
    return NextResponse.json({ error: "Upload succeeded but metadata could not be saved." }, { status: 500 });
  }
}
