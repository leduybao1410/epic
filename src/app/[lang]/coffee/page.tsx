import { getProducts } from "@/lib/products";
import { CoffeeShop } from "@/components/CoffeeShop";
import type { Bean } from "@/lib/data";

export default async function CoffeePage() {
  let beans: Bean[];
  let loadError = false;
  try {
    beans = await getProducts();
  } catch {
    beans = [];
    loadError = true;
  }

  return <CoffeeShop beans={beans} loadError={loadError} />;
}
