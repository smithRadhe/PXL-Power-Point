import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const defaults=[
 {id:"pxl-template-clean",category:"template",name:"PXL Clean",configJson:{backgroundColor:"#FFFFFF",fontColor:"#182033",fontFamily:"PXL-Sans"},isPxlOriginal:true},
 {id:"pxl-template-midnight",category:"template",name:"PXL Midnight",configJson:{backgroundColor:"#111827",fontColor:"#F9FAFB",fontFamily:"PXL-Sans"},isPxlOriginal:true},
 {id:"pxl-font-sans",category:"font",name:"PXL-Sans",configJson:{fontFamily:"PXL-Sans, Arial, sans-serif"},isPxlOriginal:true},
 {id:"pxl-font-serif",category:"font",name:"PXL-Serif Pro",configJson:{fontFamily:"PXL-Serif Pro, Georgia, serif"},isPxlOriginal:true},
 {id:"pxl-font-display",category:"font",name:"PXL-Display",configJson:{fontFamily:"PXL-Display, Arial Black, sans-serif"},isPxlOriginal:true},
 {id:"pxl-font-mono",category:"font",name:"PXL-Mono",configJson:{fontFamily:"PXL-Mono, monospace"},isPxlOriginal:true},
 {id:"pxl-animation-fade",category:"animation",name:"Fade Transition",configJson:{transition:"fade"},isPxlOriginal:true},
 {id:"pxl-image-soft",category:"image_style",name:"Soft Clarity",configJson:{sharpen:1.2,contrast:1.04},isPxlOriginal:true}
];
export async function GET(){
 try {
  const stored=await prisma.storeItem.findMany({orderBy:{category:"asc"}});
  return NextResponse.json({items:[...defaults,...stored]});
 } catch (error) {
  console.error("Store database lookup failed; returning starter catalog", error);
  return NextResponse.json({items:defaults, databaseAvailable:false});
 }
}
