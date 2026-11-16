export function hasCoffeePreparationOptions(product: { id: number; slug: string }): boolean {
  return product.id !== 444 && product.slug !== "cascara-tra-vo-qua-ca-phe";
}
