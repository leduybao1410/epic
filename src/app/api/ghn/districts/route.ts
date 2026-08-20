import { NextResponse } from "next/server";
import { getDistricts, GhnApiError, GhnConfigError } from "@/lib/ghn";

export async function GET(request: Request) {
  const provinceId = Number(new URL(request.url).searchParams.get("provinceId"));
  if (!Number.isFinite(provinceId) || provinceId <= 0) {
    return NextResponse.json({ error: "provinceId is required" }, { status: 400 });
  }

  try {
    const districts = await getDistricts(provinceId);
    return NextResponse.json(districts);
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
