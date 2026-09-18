import { jsonResponse, preflightResponse, run } from "@/lib/public-api/core";
import { buildOpenApiDocument } from "@/lib/public-api/openapi";

export function OPTIONS() {
  return preflightResponse();
}

/** Machine-readable contract for the whole public API (OpenAPI 3.1). */
export function GET() {
  return run(async () => jsonResponse(buildOpenApiDocument()));
}
