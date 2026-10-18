import { isSupportedLocale } from "@/i18n/paths";

export const SUPPORT_CHAT_MAX_MESSAGE_LENGTH = 1000;
export const SUPPORT_CHAT_MAX_CONTEXT_MESSAGES = 6;

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Validate browser Origin against public host configuration, not the proxy's internal request URL. */
export function isAllowedSupportChatOrigin(
  origin: string | null,
  allowedHostnames: readonly string[],
  isProduction: boolean,
): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin || parsed.username || parsed.password) return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!isProduction && LOCAL_HOSTNAMES.has(hostname)) {
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  }

  return parsed.protocol === "https:"
    && parsed.port === ""
    && allowedHostnames.some((allowed) => allowed.trim().toLowerCase() === hostname);
}

export type SupportChatPayload = {
  message: string;
  lang: string;
  sessionId: string;
  requestId: string;
  turnstileToken: string;
  context: Array<{ role: "user" | "assistant"; content: string }>;
};

export function parseSupportChatPayload(value: unknown): SupportChatPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.message !== "string" || typeof body.lang !== "string"
    || typeof body.sessionId !== "string" || typeof body.requestId !== "string"
    || typeof body.turnstileToken !== "string") return null;

  const message = body.message.trim();
  const contextInput = Array.isArray(body.context) ? body.context : [];
  if (!message || message.length > SUPPORT_CHAT_MAX_MESSAGE_LENGTH
    || !isSupportedLocale(body.lang) || !/^[A-Za-z0-9_-]{16,80}$/.test(body.sessionId)
    || !/^[A-Za-z0-9_-]{16,80}$/.test(body.requestId)
    || body.turnstileToken.length > 2048 || contextInput.length > SUPPORT_CHAT_MAX_CONTEXT_MESSAGES) return null;

  const context: SupportChatPayload["context"] = [];
  for (const item of contextInput) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const entry = item as Record<string, unknown>;
    if ((entry.role !== "user" && entry.role !== "assistant") || typeof entry.content !== "string"
      || !entry.content.trim() || entry.content.length > SUPPORT_CHAT_MAX_MESSAGE_LENGTH) return null;
    context.push({ role: entry.role, content: entry.content.trim() });
  }

  return { message, lang: body.lang, sessionId: body.sessionId, requestId: body.requestId,
    turnstileToken: body.turnstileToken, context };
}

export function looksLikeOrderCode(message: string): boolean {
  return /(?:#?EPIC-[A-HJ-NP-Z2-9]{6})/i.test(message);
}
