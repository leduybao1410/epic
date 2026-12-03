import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSessionCookie } from "@/lib/auth";
import { submitWholesaleOrder } from "@/lib/wholesaleOrders";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({ readSessionCookie: vi.fn() }));
vi.mock("@/lib/wholesaleOrders", () => ({ submitWholesaleOrder: vi.fn() }));

const session = { sub: "customer", email: "customer@example.com" } as NonNullable<
  Awaited<ReturnType<typeof readSessionCookie>>
>;

const metadata = {
  revision: "a".repeat(64),
  request_id: "4cc04fe8-d5dd-4fa9-b953-e431abdc0dda",
};

function submit(body: object) {
  return POST(new Request("http://localhost/api/account/wholesale/orders", {
    method: "POST",
    body: JSON.stringify({ ...metadata, ...body }),
  }));
}

describe("wholesale order submission", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readSessionCookie).mockResolvedValue(session);
  });

  it.each([
    [null],
    [{ product_id: 1, weight_grams: 0 }],
    [{ product_id: 1, weight_grams: 150 }],
    [{ product_id: 1, weight_grams: 999_100 }],
    [{ product_id: "1", weight_grams: 100 }],
    [{ product_id: 1, weight_grams: 100 }, { product_id: 1, weight_grams: 100 }],
  ].map((items) => ({ items })))("rejects invalid items: $items", async ({ items }) => {
    expect((await submit({ items })).status).toBe(400);
    expect(submitWholesaleOrder).not.toHaveBeenCalled();
  });

  it("uses the signed-in identity and only forwards product IDs and quantities", async () => {
    const order = { id: 10 } as Awaited<ReturnType<typeof submitWholesaleOrder>>;
    vi.mocked(submitWholesaleOrder).mockResolvedValue(order);

    const response = await submit({
      email: "other@example.com",
      items: [{ product_id: 12, weight_grams: 1500, unit_price: 0 }],
      note: "Please confirm",
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ order });
    expect(submitWholesaleOrder).toHaveBeenCalledWith(session, {
      ...metadata,
      items: [{ product_id: 12, weight_grams: 1500 }],
      note: "Please confirm",
    });
  });
});
