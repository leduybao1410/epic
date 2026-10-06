const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
vm.createContext(context);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "..", "Code.gs"), "utf8"),
  context,
);

const config = {
  accountId: "5869850579",
  dataSourceDisplayName: "EPIC WooCommerce - Vietnam",
  storefrontUrl: "https://www.epicroastery.coffee",
  contentLanguage: "vi",
  feedLabel: "VN",
  brand: "Epic Coffee Roaster",
  googleProductCategory: "1868",
};

function eligibleSource(overrides = {}) {
  return {
    name: "accounts/5869850579/dataSources/104628",
    displayName: config.dataSourceDisplayName,
    input: "API",
    primaryProductDataSource: {
      countries: ["VN"],
      contentLanguage: "vi",
      feedLabel: "VN",
      destinations: [
        { destination: "FREE_LISTINGS", state: "ENABLED" },
        { destination: "SHOPPING_ADS", state: "DISABLED" },
      ],
    },
    ...overrides,
  };
}

function sampleProduct(overrides = {}) {
  return {
    id: 444,
    type: "variable",
    slug: "cascara-tra-vo-qua-ca-phe",
    name: "Cascara — Trà Vỏ Quả Cà Phê",
    short_description: "<p>Cascara &amp; mật ong&nbsp;vị trái cây.</p>",
    prices: {
      price: "60000",
      currency_code: "VND",
      currency_minor_unit: 0,
    },
    is_in_stock: true,
    images: [{ src: "https://admin.epicroastery.coffee/cascara.png" }],
    ...overrides,
  };
}

test("maps the canonical Woo product page offer to Vietnam Free listings", () => {
  const result = context.mapWooProduct(sampleProduct(), config);

  assert.equal(result.offerId, "epic-wc-444");
  assert.equal(result.contentLanguage, "vi");
  assert.equal(result.feedLabel, "VN");
  assert.equal(
    result.productAttributes.title,
    "Cascara — Trà Vỏ Quả Cà Phê",
  );
  assert.equal(
    result.productAttributes.description,
    "Cascara & mật ong vị trái cây.",
  );
  assert.equal(
    result.productAttributes.link,
    "https://www.epicroastery.coffee/vi/coffee/cascara-tra-vo-qua-ca-phe",
  );
  assert.equal(result.productAttributes.price.amountMicros, "60000000000");
  assert.equal(result.productAttributes.price.currencyCode, "VND");
  assert.equal(result.productAttributes.availability, "IN_STOCK");
  assert.equal(result.productAttributes.imageLink, sampleProduct().images[0].src);
  assert.deepEqual(
    Array.from(result.productAttributes.includedDestinations),
    ["FREE_LISTINGS"],
  );
  assert.equal(result.productAttributes.googleProductCategory, "1868");
  assert.equal(result.productAttributes.itemGroupId, undefined);
});

test("converts a decimal Woo price from minor units to integer micros", () => {
  const product = sampleProduct({
    prices: { price: "12345", currency_code: "USD", currency_minor_unit: 2 },
  });
  const result = context.mapWooProduct(product, {
    ...config,
    contentLanguage: "en",
    feedLabel: "US",
  });

  assert.equal(result.productAttributes.price.amountMicros, "123450000");
  assert.equal(result.productAttributes.price.currencyCode, "USD");
});

test("refuses incomplete or non-VND Vietnam product data", () => {
  assert.throws(
    () => context.mapWooProduct(sampleProduct({ prices: { price: "0", currency_code: "VND", currency_minor_unit: 0 } }), config),
    /positive price/i,
  );
  assert.throws(
    () => context.mapWooProduct(sampleProduct({ prices: { price: "60000", currency_code: "USD", currency_minor_unit: 2 } }), config),
    /non-VND/i,
  );
});

test("accepts only the exact Vietnam Vietnamese Free listings source", () => {
  const result = context.assertEligibleDataSource(eligibleSource(), config);

  assert.equal(result.dataSourceName, "accounts/5869850579/dataSources/104628");
  assert.equal(result.contentLanguage, "vi");
  assert.equal(result.feedLabel, "VN");
});

test("rejects unsafe country/language settings but restricts products to Free listings", () => {
  assert.throws(
    () => context.assertEligibleDataSource(
      eligibleSource({
        primaryProductDataSource: {
          ...eligibleSource().primaryProductDataSource,
          countries: ["VN", "US"],
        },
      }),
      config,
    ),
    /Vietnam only/i,
  );
  const sourceWithAdsEnabled = eligibleSource({
    primaryProductDataSource: {
      ...eligibleSource().primaryProductDataSource,
      destinations: [
        { destination: "FREE_LISTINGS", state: "ENABLED" },
        { destination: "SHOPPING_ADS", state: "ENABLED" },
      ],
    },
  });
  context.assertEligibleDataSource(sourceWithAdsEnabled, config);
  const input = context.mapWooProduct(sampleProduct(), config);
  assert.deepEqual(Array.from(input.productAttributes.includedDestinations), ["FREE_LISTINGS"]);
  assert.deepEqual(Array.from(input.productAttributes.excludedDestinations), ["SHOPPING_ADS"]);
  assert.throws(
    () => context.assertEligibleDataSource(
      eligibleSource({
        primaryProductDataSource: {
          ...eligibleSource().primaryProductDataSource,
          contentLanguage: "en",
        },
      }),
      config,
    ),
    /language/i,
  );
});

test("upserts a complete catalog before removing only previously managed products", () => {
  const calls = [];
  const adapters = {
    getSource: () => eligibleSource(),
    getProducts: () => [sampleProduct(), sampleProduct({ id: 445, slug: "coffee-two" })],
    upsertProductInput: (input, sourceName) => calls.push(["upsert", input.offerId, sourceName]),
    deleteProductInput: (offerId, sourceName) => calls.push(["delete", offerId, sourceName]),
    saveManagedOfferIds: (ids) => calls.push(["save", ids]),
  };

  const result = context.syncCatalogWithAdapters(
    adapters,
    config,
    ["epic-wc-444", "epic-wc-900"],
  );

  assert.equal(result.upserted, 2);
  assert.deepEqual(
    calls.map((call) => call.slice(0, 2)),
    [
      ["upsert", "epic-wc-444"],
      ["upsert", "epic-wc-445"],
      ["delete", "epic-wc-900"],
      ["save", ["epic-wc-444", "epic-wc-445"]],
    ],
  );
  assert.equal(calls[2][2], "accounts/5869850579/dataSources/104628");
});

test("does not delete or advance sync state if any product upsert fails", () => {
  const calls = [];
  const adapters = {
    getSource: () => eligibleSource(),
    getProducts: () => [sampleProduct()],
    upsertProductInput: () => { throw new Error("Merchant API unavailable"); },
    deleteProductInput: (...args) => calls.push(["delete", ...args]),
    saveManagedOfferIds: (...args) => calls.push(["save", ...args]),
  };

  assert.throws(
    () => context.syncCatalogWithAdapters(adapters, config, ["epic-wc-900"]),
    /Merchant API unavailable/,
  );
  assert.deepEqual(calls, []);
});

test("does not synchronize an empty or partial catalog", () => {
  const calls = [];
  const adapters = {
    getSource: () => eligibleSource(),
    getProducts: () => [],
    upsertProductInput: (...args) => calls.push(["upsert", ...args]),
    deleteProductInput: (...args) => calls.push(["delete", ...args]),
    saveManagedOfferIds: (...args) => calls.push(["save", ...args]),
  };

  assert.throws(
    () => context.syncCatalogWithAdapters(adapters, config, ["epic-wc-900"]),
    /empty catalog/i,
  );
  assert.deepEqual(calls, []);
});
