import {
  PublicApiError,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { lookupEventRegistration } from "@/lib/public-api/events";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Self-service registration lookup. The code must be paired with the email or
 * phone it was registered with — a code alone reveals nothing.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return run(async () => {
    const lang = resolveLang(request);
    const { code } = await params;
    const url = new URL(request.url);
    const email = (url.searchParams.get("email") ?? "").trim();
    const phone = (url.searchParams.get("phone") ?? "").trim();
    if (!email && !phone) {
      throw new PublicApiError(400, "missing_contact", "Provide the email or phone used to register.");
    }
    const registration = await lookupEventRegistration(decodeURIComponent(code), email, phone);
    if (!registration) {
      throw new PublicApiError(404, "registration_not_found", "No registration matches that code and contact.");
    }
    return jsonResponse(withMeta({ registration }, { lang }), { lang });
  }, request);
}
