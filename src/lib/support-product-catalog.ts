import "server-only";
import { getProducts, getSupportProductVariations } from "@/lib/products";
import type { Bean } from "@/lib/data";

/** Public-chat catalog snapshot, cached for 60 seconds; checkout remains live. */
export async function getSupportProductCatalog(): Promise<Bean[]> {
  const beans = await getProducts({ revalidateSeconds: 60 });
  const variable = beans.filter((bean) => bean.productType === "variable");
  const results = new Map<number, Bean["variations"]>();
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, variable.length) }, async () => {
    while (cursor < variable.length) {
      const bean = variable[cursor++];
      results.set(bean.id, await getSupportProductVariations(bean.id));
    }
  });
  await Promise.all(workers);
  return beans.map((bean) => bean.productType === "variable" ? { ...bean, variations: results.get(bean.id) ?? [] } : bean);
}
