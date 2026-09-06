import "server-only";
import type { Bean, GrindType, RoastType } from "@/lib/data";
import { DEFAULT_GRIND, DEFAULT_ROASTING, GRIND_LABELS_VI, ROASTING_LABELS_VI } from "@/lib/data";
import { getProductVariations, getProducts } from "@/lib/products";
import type { OrderDetail } from "@/lib/account";

/**
 * Turns a linked order's line items back into cart-ready lines ("re-order").
 * The plugin's order detail deliberately carries no product/variation ids —
 * only display name + line meta (grind + pack labels) — so this resolves each
 * line against the LIVE WooCommerce catalog by name, then re-derives the
 * grind (`Phân loại` label → GrindType) and the pack-size variation
 * (`Trọng lượng` label → variation weightLabel). Items that no longer exist
 * or are out of stock are reported in `unresolved` rather than silently
 * dropped.
 */

export type ReorderLine = {
  /** Full live product — the same Bean the shop page hands to addToBag. */
  bean: Bean;
  quantity: number;
  grind: GrindType;
  roasting: RoastType;
  /** The real pack-size variation, if one matches the order's pack label and is in stock. */
  variation: {
    variationId: number;
    weightLabel: string;
    price: string;
    weightGrams: number;
  } | null;
};

export type ReorderResult = {
  lines: ReorderLine[];
  /** Product names that couldn't be re-added (deleted or out of stock). */
  unresolved: string[];
};

/** Reverse map: the VI grind label written to order meta → GrindType. */
const GRIND_BY_VI_LABEL = new Map<string, GrindType>(
  (Object.entries(GRIND_LABELS_VI) as [GrindType, string][]).map(([grind, label]) => [label, grind]),
);

/** Reverse map: the VI roasting label written to order meta → RoastType. */
const ROASTING_BY_VI_LABEL = new Map<string, RoastType>(
  (Object.entries(ROASTING_LABELS_VI) as [RoastType, string][]).map(([roasting, label]) => [label, roasting]),
);

function metaValue(meta: { key: string; value: string }[], key: string): string {
  return meta.find((m) => m.key === key)?.value ?? "";
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, "");
}

export async function buildReorderLines(order: OrderDetail): Promise<ReorderResult> {
  const catalog = await getProducts();
  const byName = new Map<string, Bean>();
  for (const bean of catalog) {
    byName.set(bean.name.trim().toLowerCase(), bean);
  }

  const lines: ReorderLine[] = [];
  const unresolved: string[] = [];

  for (const item of order.line_items) {
    const bean = byName.get(item.name.trim().toLowerCase());
    if (!bean || !bean.inStock) {
      unresolved.push(item.name);
      continue;
    }

    const grind = GRIND_BY_VI_LABEL.get(metaValue(item.meta, "Phân loại")) ?? DEFAULT_GRIND;
    const roasting = ROASTING_BY_VI_LABEL.get(metaValue(item.meta, "Kiểu rang")) ?? DEFAULT_ROASTING;
    const packLabel = metaValue(item.meta, "Trọng lượng");

    let variation: ReorderLine["variation"] = null;
    if (packLabel) {
      const variations = await getProductVariations(bean.id);
      const matched = variations.find(
        (v) => normalizeLabel(v.weightLabel) === normalizeLabel(packLabel),
      );
      if (matched && matched.inStock) {
        variation = {
          variationId: matched.variationId,
          weightLabel: matched.weightLabel,
          price: matched.price,
          weightGrams: matched.weightGrams,
        };
      }
    }

    lines.push({
      bean,
      quantity: Math.min(Math.max(Math.floor(item.quantity), 1), 999),
      grind,
      roasting,
      variation,
    });
  }

  return { lines, unresolved };
}
