import { NextResponse } from "next/server";
import { newProvincesList } from "@/lib/ghn-address";

export async function GET() {
  return NextResponse.json(newProvincesList());
}
