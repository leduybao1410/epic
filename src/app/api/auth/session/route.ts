import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";

/** Returns the current session (or null) for client components. */
export async function GET() {
  const session = await readSessionCookie();
  return NextResponse.json({ session });
}
