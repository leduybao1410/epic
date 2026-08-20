import { NextResponse } from "next/server";
import { getWards, GhnApiError, GhnConfigError } from "@/lib/ghn";

export async function GET(request: Request) {
  const districtId = Number(new URL(request.url).searchParams.get("districtId"));
  if (!Number.isFinite(districtId) || districtId <= 0) {
    return NextResponse.json({ error: "districtId is required" }, { status: 400 });
  }

  try {
    const wards = await getWards(districtId);
    return NextResponse.json(wards);
  } catch (err) {
    if (err instanceof GhnConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof GhnApiError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
  }
}
