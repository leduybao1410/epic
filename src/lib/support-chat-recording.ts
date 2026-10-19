const REDACTED = "[redacted]";

/** Applies bounded, deterministic masking before text leaves the storefront. */
export function redactSupportTranscript(value: string, limit = 4000): string {
  return value
    .slice(0, Math.max(0, limit))
    .replace(/(?<![\p{L}\p{N}_])(?:password|passcode|verification\s+code|one[- ]time\s+code|otp|api\s+key|secret|код\s+подтверждения|验证码|確認コード|인증\s*코드)\s*[:=：]?\s*\S+/giu, (match) => {
      const label = match.match(/^(?:password|passcode|verification\s+code|one[- ]time\s+code|otp|api\s+key|secret)/iu)?.[0] ?? "secret";
      return `${label}: ${REDACTED}`;
    })
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, REDACTED)
    .replace(/\b#?EPIC-[A-HJ-NP-Z2-9]{6}\b/giu, REDACTED)
    .replace(/https?:\/\/[^\s<>]+/giu, REDACTED)
    .replace(/(?<!\w)\+?\d(?:[\s().-]*\d){8,}(?!\w)/gu, REDACTED)
    .replace(/(?<!\w)(?:\d[ -]*?){13,19}(?!\w)/gu, REDACTED)
    .slice(0, Math.max(0, limit));
}

export type SupportTranscriptCards = {
  products?: Array<{ name: string; origin?: string; notes?: string; inStock?: boolean; packs?: Array<{ weightLabel: string; priceVnd: number; inStock: boolean }> }>;
  orderStatus?: { status: string; label: string; description: string };
};

/** Persist only fields actually rendered by the customer widget; omit IDs and URLs. */
export function getSupportTranscriptCards(body: Record<string, unknown>, orderCopy?: { label: string; description: string }): SupportTranscriptCards | undefined {
  if (body.kind === "products" && Array.isArray(body.products)) {
    const products = body.products.slice(0, 3).flatMap((candidate) => {
      if (!candidate || typeof candidate !== "object") return [];
      const product = candidate as Record<string, unknown>;
      const packs = Array.isArray(product.packs) ? product.packs.slice(0, 8).flatMap((pack) => {
        if (!pack || typeof pack !== "object") return [];
        const item = pack as Record<string, unknown>;
        if (typeof item.weightLabel !== "string" || typeof item.priceVnd !== "number" || !Number.isFinite(item.priceVnd)) return [];
        return [{ weightLabel: redactSupportTranscript(item.weightLabel, 24), priceVnd: Math.max(0, Math.round(item.priceVnd)), inStock: item.inStock === true }];
      }) : [];
      if (typeof product.name !== "string") return [];
      return [{ name: redactSupportTranscript(product.name, 160),
        ...(typeof product.origin === "string" ? { origin: redactSupportTranscript(product.origin, 180) } : {}),
        ...(typeof product.notes === "string" ? { notes: redactSupportTranscript(product.notes, 240) } : {}),
        inStock: product.inStock === true, packs }];
    });
    return { products };
  }
  if (body.kind === "order" && typeof body.status === "string") {
    return { orderStatus: { status: body.status.slice(0, 24), label: orderCopy?.label ?? "Order status", description: orderCopy?.description ?? "Order status was checked." } };
  }
  return undefined;
}
