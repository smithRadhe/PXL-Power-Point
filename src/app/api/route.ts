import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const settingsSchema=z.object({
 theme:z.enum(["light","dark"]).optional(),
 defaultFont:z.string().max(80).optional(),
 workspacePreferences:z.record(z.string(),z.unknown()).optional()
});
export async function GET(){
 const session=await auth(); if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
 const user=await prisma.user.findUnique({where:{id:session.user.id},select:{settingsJson:true}});
 return NextResponse.json({settings:user?.settingsJson??{}});
}
export async function PATCH(request:Request){
 const session=await auth(); if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
 const parsed=settingsSchema.safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
 const existing=await prisma.user.findUnique({where:{id:session.user.id},select:{settingsJson:true}});
 const merged={...(existing?.settingsJson as Record<string,unknown>??{}),...parsed.data};
 const user=await prisma.user.update({where:{id:session.user.id},data:{settingsJson:merged}});
 return NextResponse.json({settings:user.settingsJson});
}
