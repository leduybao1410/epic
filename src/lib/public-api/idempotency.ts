import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import { createHmac } from "node:crypto";
import { PublicApiError } from "@/lib/public-api/core";

type Operation = "sample" | "quote" | "newsletter";
type Reservation = { created: boolean; completed: boolean; reference: string };

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function config() {
  const base = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  if (!base || !secret) throw new PublicApiError(503, "guard_unavailable", "Submission protection is temporarily unavailable.", 30);
  return { endpoint: `${base}/wp-json/epic-agent/v1/idempotency`, secret };
}

function fingerprint(operation: Operation, payload: Record<string, unknown>): string {
  const { secret } = config();
  return createHmac("sha256", secret).update(stable({ operation, payload })).digest("hex");
}

async function requestStore(body: Record<string, unknown>): Promise<Reservation> {
  const { endpoint, secret } = config();
  let response: Response;
  try {
    response = await observedFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Epic-Secret": secret },
      body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(2000),
    });
  } catch {
    throw new PublicApiError(503, "guard_unavailable", "Submission protection is temporarily unavailable.", 30);
  }
  if (!response.ok) throw new PublicApiError(503, "guard_unavailable", "Submission protection is temporarily unavailable.", 30);
  const data = await response.json().catch(() => null) as Partial<Reservation> | null;
  if (!data || typeof data.created !== "boolean" || typeof data.completed !== "boolean" || typeof data.reference !== "string") {
    throw new PublicApiError(503, "guard_unavailable", "Submission protection is temporarily unavailable.", 30);
  }
  return data as Reservation;
}

export async function reserveSubmission(operation: Operation, payload: Record<string, unknown>, reference: string) {
  const key = fingerprint(operation, payload);
  const reservation = await requestStore({ operation, fingerprint: key, reference, complete: false });
  return { ...reservation, key };
}

export async function completeSubmission(operation: Operation, key: string, reference: string) {
  await requestStore({ operation, fingerprint: key, reference, complete: true });
}

export async function releaseSubmission(operation: Operation, key: string, reference: string) {
  await requestStore({ operation, fingerprint: key, reference, complete: false, release: true });
}
