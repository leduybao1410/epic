import { NextResponse } from "next/server";
import { newProvincesList } from "@/lib/viettelpost-address";

export async function GET() {
  return NextResponse.json(newProvincesList());
}
