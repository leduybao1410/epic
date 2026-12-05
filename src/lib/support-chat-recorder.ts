import { observedFetch } from "@/lib/wordpress-traffic";
import { redactSupportTranscript, type SupportTranscriptCards } from "@/lib/support-chat-recording";

type RecordingStart = { turnId: number; startedAt: number };

function recordingConfig() {
  if (process.env.SUPPORT_CHAT_RECORDING_ENABLED !== "true") return null;
  const root = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  return root && secret ? { root, secret } : null;
}

function logRecordingFailure(code: string, startedAt: number) {
	console.error("[support-chat] transcript recording failed", { code, durationMs: Math.round(performance.now() - startedAt) });
}

export async function startSupportChatRecording(input: { sessionId: string; requestId: string; locale: string; message: string }): Promise<RecordingStart | null> {
  const config = recordingConfig();
  if (!config) return null;
  const startedAt = performance.now();
  try {
    const response = await observedFetch(`${config.root}/wp-json/epic-support/v1/turns/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Epic-Secret": config.secret },
      body: JSON.stringify({ ...input, message: redactSupportTranscript(input.message, 4000) }),
      cache: "no-store", signal: AbortSignal.timeout(500),
    });
		if (!response.ok) { logRecordingFailure(`start_http_${response.status}`, startedAt); return null; }
    const result = await response.json() as { turnId?: unknown };
		if (!Number.isSafeInteger(result.turnId) || Number(result.turnId) < 1) { logRecordingFailure("start_invalid_response", startedAt); return null; }
    return { turnId: Number(result.turnId), startedAt };
  } catch (error) {
		logRecordingFailure(error instanceof Error && error.name === "TimeoutError" ? "start_timeout" : "start_unavailable", startedAt);
    return null;
  }
}

export async function finishSupportChatRecording(input: {
  recording: RecordingStart | null;
  response: string;
  kind: "faq" | "order" | "products" | "fallback" | "budget" | "error";
  outcome: "answered" | "fallback" | "error";
  cards?: SupportTranscriptCards;
}) {
  if (!input.recording) return;
  const config = recordingConfig();
  if (!config) return;
  const body = {
    response: redactSupportTranscript(input.response, 4000),
    kind: input.kind,
    outcome: input.outcome,
    durationMs: Math.min(120000, Math.max(0, Math.round(performance.now() - input.recording.startedAt))),
    ...(input.cards ? { cards: input.cards } : {}),
  };
	const startedAt = performance.now();
  try {
    const response = await observedFetch(`${config.root}/wp-json/epic-support/v1/turns/${input.recording.turnId}/finish`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Epic-Secret": config.secret },
      body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(500),
    });
		if (!response.ok) logRecordingFailure(`finish_http_${response.status}`, startedAt);
  } catch (error) {
		logRecordingFailure(error instanceof Error && error.name === "TimeoutError" ? "finish_timeout" : "finish_unavailable", startedAt);
  }
}
