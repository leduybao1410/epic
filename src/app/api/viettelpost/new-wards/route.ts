import { NextResponse } from "next/server";
import { newWardsForProvince } from "@/lib/viettelpost-address";

export async function GET(request: Request) {
  const provinceId = String(new URL(request.url).searchParams.get("provinceId") ?? "");
  if (!provinceId) {
    return NextResponse.json({ error: "provinceId is required" }, { status: 400 });
  }
  return NextResponse.json(newWardsForProvince(provinceId));
}
