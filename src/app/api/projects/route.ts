import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const savedSlideSchema = z.object({
  id: z.string().min(1).max(100), title: z.string().max(300), text: z.string().max(5000),
  imageName: z.string().max(255).optional(), imageData: z.string().max(5_500_000).optional(),
  fontSize: z.number().int().min(8).max(96).optional(),
  fontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  backgroundColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  fontFamily: z.string().max(80).optional(), bold: z.boolean().optional(),
  animation: z.enum(["none", "fade", "fly", "zoom", "wipe"]).optional()
});
const projectSchema = z.object({
  modeType: z.enum(["converter", "serial", "studio"]),
  title: z.string().min(1).max(160),
  slideStateJson: z.object({ slides: z.array(savedSlideSchema).min(1).max(40) }).refine((v) => JSON.stringify(v).length <= 4_000_000, "Project data exceeds the 4 MB limit"),
  javaCode: z.string().optional(),
  pythonCode: z.string().optional(),
  outputFileUrl: z.string().url().optional(),
  fileSizeKb: z.number().int().nonnegative().optional()
}).refine((data) => data.modeType !== "serial" || (data.slideStateJson.slides.length >= 2 && data.slideStateJson.slides.every((slide) => Boolean(slide.imageData))), "Serial projects require 2–40 image slides");

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const projects = await prisma.projectHistory.findMany({
    where: { userId: session.user.id }, orderBy: { createdAt: "desc" }, take: 100
  });
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = projectSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const project = await prisma.projectHistory.create({
    data: { ...parsed.data, slideStateJson: parsed.data.slideStateJson as Prisma.InputJsonValue, userId: session.user.id }
  });
  return NextResponse.json({ project }, { status: 201 });
}
