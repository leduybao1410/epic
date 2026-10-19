import type { FaqQuestionId } from "./support-chat-faqs";

export const SUPPORT_GREETING_DURATION_MS = 6_080;
export const FAQ_SUGGESTION_INITIAL_DELAY_MS = 8_000;
export const FAQ_SUGGESTION_DURATION_MS = 15_000;
export const FAQ_SUGGESTION_COOLDOWN_MS = 120_000;
export const FAQ_SUGGESTION_MAX_PER_SESSION = 3;

export type FaqSuggestionSession = {
  shownIds: FaqQuestionId[];
  suppressed: boolean;
};

export type FaqSuggestionAction =
  | { type: "shown"; questionId: FaqQuestionId }
  | { type: "closed" }
  | { type: "dismissed" }
  | { type: "chat-opened" };

export function parseFaqSuggestionSession(raw: string | null): FaqSuggestionSession {
  if (!raw) return { shownIds: [], suppressed: false };

  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return { shownIds: [], suppressed: false };
    const candidate = value as Partial<FaqSuggestionSession>;
    const knownIds = new Set<FaqQuestionId>(["hours", "espresso", "wholesale", "tracking", "low-acidity", "comparison", "packs"]);
    return {
      shownIds: Array.isArray(candidate.shownIds)
        ? [...new Set(candidate.shownIds.filter((id): id is FaqQuestionId => typeof id === "string" && knownIds.has(id as FaqQuestionId)))].slice(0, FAQ_SUGGESTION_MAX_PER_SESSION)
        : [],
      suppressed: candidate.suppressed === true,
    };
  } catch {
    return { shownIds: [], suppressed: false };
  }
}

export function advanceFaqSuggestionSession(session: FaqSuggestionSession, action: FaqSuggestionAction): FaqSuggestionSession {
  if (action.type === "shown") {
    if (session.shownIds.includes(action.questionId) || session.shownIds.length >= FAQ_SUGGESTION_MAX_PER_SESSION) return session;
    return { ...session, shownIds: [...session.shownIds, action.questionId] };
  }
  if (action.type === "dismissed" || action.type === "chat-opened") return { ...session, suppressed: true };
  return session;
}

export function getFaqSuggestionDelay(session: FaqSuggestionSession, bubbleVisible = false): number | null {
  if (session.suppressed || session.shownIds.length >= FAQ_SUGGESTION_MAX_PER_SESSION) return null;
  if (bubbleVisible) return FAQ_SUGGESTION_DURATION_MS;
  return session.shownIds.length === 0 ? FAQ_SUGGESTION_INITIAL_DELAY_MS : FAQ_SUGGESTION_COOLDOWN_MS;
}

export function getRemainingEligibleTime(totalMs: number, elapsedMs: number): number {
  return Math.max(0, totalMs - Math.max(0, elapsedMs));
}

export function canAnimateSupportMascot(state: {
  reducedMotion: boolean;
  paused: boolean;
  restrictedPage: boolean;
  overlayOpen?: boolean;
  greeting?: boolean;
  hovered?: boolean;
  focused?: boolean;
}): boolean {
  return !state.reducedMotion && !state.paused && !state.restrictedPage && !state.overlayOpen
    && Boolean(state.greeting || state.hovered || state.focused);
}
