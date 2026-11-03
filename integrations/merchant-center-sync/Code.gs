/**
 * Free-listings sync from EPIC's public WooCommerce Store API to Merchant Center.
 *
 * Product URLs and the base price mirror the canonical Product/Offer markup
 * served by Product/website/src/app/[lang]/coffee/[slug]/page.tsx. Pack-size variants
 * are intentionally not split into separate offers: the storefront does not
 * encode a selected pack size in the landing-page URL.
 */
const CONFIG = Object.freeze({
  accountId: "5869850579",
  dataSourceDisplayName: "EPIC WooCommerce - Vietnam",
  wooStoreApiUrl: "https://admin.epicroastery.coffee/wp-json/wc/store/v1",
  storefrontUrl: "https://www.epicroastery.coffee",
  contentLanguage: "vi",
  feedLabel: "VN",
  brand: "Epic Coffee Roaster",
  googleProductCategory: "1868",
  pageSize: 100,
  triggerHour: 3,
  managedOfferIdsProperty: "EPIC_MERCHANT_MANAGED_OFFER_IDS",
});

/** Entry point for a safe, read-only setup check. */
function previewMerchantSync() {
  const adapters = createMerchantSyncAdapters();
  const source = adapters.getSource();
  const scope = assertEligibleDataSource(source, CONFIG);
  const products = adapters.getProducts();
  const inputs = mapWooCatalog(products, Object.assign({}, CONFIG, scope));
  const preview = {
    accountId: CONFIG.accountId,
    dataSource: scope.dataSourceName,
    dataSourceDisplayName: CONFIG.dataSourceDisplayName,
    targetCountries: ["VN"],
    marketingMethods: ["FREE_LISTINGS"],
    productCount: inputs.length,
    sampleOfferIds: inputs.slice(0, 5).map(function (item) { return item.offerId; }),
  };
  console.log(JSON.stringify(preview));
  return preview;
}

/**
 * One-time registration of this linked Cloud project with Merchant Center.
 * Google will assign API_DEVELOPER access and API update notifications to the
 * supplied existing account user. Run only after the account owner authorizes.
 */
function registerMerchantApiProject() {
  return MerchantApiAccounts.Accounts.DeveloperRegistration.registerGcp(
    { developerEmail: "epicfactory0407@gmail.com" },
    "accounts/" + CONFIG.accountId + "/developerRegistration",
  );
}

/** Upserts the public EPIC catalog and removes only products this script previously managed. */
function syncProductsToMerchantCenter() {
  const adapters = createMerchantSyncAdapters();
  const oldIds = adapters.getManagedOfferIds();
  const result = syncCatalogWithAdapters(adapters, CONFIG, oldIds);
  console.log(JSON.stringify(result));
  return result;
}

/** Installs one daily trigger; it leaves unrelated Apps Script triggers alone. */
function installDailyMerchantSync() {
  const handler = "syncProductsToMerchantCenter";
  const exists = ScriptApp.getProjectTriggers().some(function (trigger) {
    return trigger.getHandlerFunction() === handler;
  });
  if (!exists) {
    ScriptApp.newTrigger(handler)
      .timeBased()
      .everyDays(1)
      .atHour(CONFIG.triggerHour)
      .create();
  }
  return { installed: true, alreadyExisted: exists, localHour: CONFIG.triggerHour };
}

function createMerchantSyncAdapters() {
  return {
    getSource: function () {
      const parent = "accounts/" + CONFIG.accountId;
      const matches = [];
      let pageToken;
      do {
        const response = MerchantApiDataSources.Accounts.DataSources.list(parent, {
          pageSize: 1000,
          pageToken: pageToken,
        });
        (response.dataSources || []).forEach(function (source) {
          if (source.displayName === CONFIG.dataSourceDisplayName) matches.push(source);
        });
        pageToken = response.nextPageToken;
      } while (pageToken);
      if (matches.length !== 1) {
        throw new Error("Expected exactly one API source named " + CONFIG.dataSourceDisplayName + "; found " + matches.length + ".");
      }
      return matches[0];
    },
    getProducts: function () {
      return fetchAllWooProducts();
    },
    upsertProductInput: function (input, dataSourceName) {
      MerchantApiProducts.Accounts.ProductInputs.insert(
        input,
        "accounts/" + CONFIG.accountId,
        { dataSource: dataSourceName },
      );
    },
    deleteProductInput: function (offerId, dataSourceName) {
      const name = "accounts/" + CONFIG.accountId + "/productInputs/vi~VN~" + offerId;
      try {
        MerchantApiProducts.Accounts.ProductInputs.delete(name, { dataSource: dataSourceName });
      } catch (error) {
        // A retry after a partly completed cleanup must be safe and idempotent.
        if (!/\b404\b|not found/i.test(String(error && error.message || error))) throw error;
      }
    },
    getManagedOfferIds: function () {
      const value = PropertiesService.getScriptProperties().getProperty(CONFIG.managedOfferIdsProperty);
      return value ? JSON.parse(value) : [];
    },
    saveManagedOfferIds: function (ids) {
      PropertiesService.getScriptProperties().setProperty(CONFIG.managedOfferIdsProperty, JSON.stringify(ids));
    },
  };
}

function fetchAllWooProducts() {
  const products = [];
  let page = 1;
  let totalPages = null;
  do {
    const url = CONFIG.wooStoreApiUrl + "/products?per_page=" + CONFIG.pageSize + "&page=" + page + "&orderby=id&order=asc";
    const response = UrlFetchApp.fetch(url, {
      method: "get",
      headers: { Accept: "application/json" },
      muteHttpExceptions: true,
    });
    const status = response.getResponseCode();
    if (status !== 200) throw new Error("WooCommerce Store API returned HTTP " + status + ".");
    const batch = JSON.parse(response.getContentText());
    if (!Array.isArray(batch)) throw new Error("WooCommerce Store API returned an invalid product page.");
    products.push.apply(products, batch);

    const headers = response.getHeaders();
    const pagesHeader = Object.keys(headers).filter(function (key) {
      return key.toLowerCase() === "x-wp-totalpages";
    })[0];
    if (pagesHeader) {
      totalPages = Number(headers[pagesHeader]);
      if (!Number.isInteger(totalPages) || totalPages < 1) throw new Error("WooCommerce returned an invalid total page count.");
    } else if (batch.length < CONFIG.pageSize) {
      totalPages = page;
    } else {
      throw new Error("WooCommerce omitted pagination metadata for a full page; refusing a possibly partial catalog.");
    }
    page += 1;
  } while (page <= totalPages);
  return products;
}

function assertEligibleDataSource(dataSource, config) {
  if (!dataSource || dataSource.input !== "API") throw new Error("The named product source is not an API source.");
  if (dataSource.displayName !== config.dataSourceDisplayName) throw new Error("The product source name did not match the configured EPIC source.");
  const expectedPrefix = "accounts/" + config.accountId + "/dataSources/";
  if (typeof dataSource.name !== "string" || dataSource.name.indexOf(expectedPrefix) !== 0) {
    throw new Error("The product source belongs to a different Merchant Center account.");
  }

  const primary = dataSource.primaryProductDataSource;
  if (!primary) throw new Error("The named source is not a primary product source.");
  const countries = (primary.countries || []).slice().sort();
  if (countries.length !== 1 || countries[0] !== "VN") {
    throw new Error("The API source must target Vietnam only before products can be synchronized.");
  }
  if (primary.contentLanguage && primary.contentLanguage !== config.contentLanguage) {
    throw new Error("The API source language must be Vietnamese (vi).");
  }
  if (primary.feedLabel && primary.feedLabel !== config.feedLabel) {
    throw new Error("The API source feed label must be VN.");
  }
  if (Boolean(primary.contentLanguage) !== Boolean(primary.feedLabel)) {
    throw new Error("The API source must set both language and feed label, or leave both unset.");
  }

  const enabledDestinations = (primary.destinations || [])
    .filter(function (destination) { return destination.state === "ENABLED"; })
    .map(function (destination) { return destination.destination; })
    .sort();
  if (enabledDestinations.indexOf("FREE_LISTINGS") === -1) {
    throw new Error("Free listings must be enabled for the API source before synchronization.");
  }

  return {
    dataSourceName: dataSource.name,
    contentLanguage: primary.contentLanguage || config.contentLanguage,
    feedLabel: primary.feedLabel || config.feedLabel,
  };
}

function mapWooCatalog(products, config) {
  if (!Array.isArray(products) || products.length === 0) throw new Error("WooCommerce returned an empty catalog; refusing to synchronize.");
  const parents = products.filter(function (product) { return product.type !== "variation"; });
  if (parents.length === 0) throw new Error("WooCommerce returned no parent products; refusing to synchronize.");
  const seenIds = {};
  const inputs = parents.map(function (product) {
    const mapped = mapWooProduct(product, config);
    if (seenIds[mapped.offerId]) throw new Error("WooCommerce returned a duplicate product ID: " + mapped.offerId + ".");
    seenIds[mapped.offerId] = true;
    return mapped;
  });
  return inputs;
}

function mapWooProduct(product, config) {
  if (!product || !Number.isSafeInteger(Number(product.id)) || Number(product.id) < 1) {
    throw new Error("WooCommerce product is missing a valid numeric ID.");
  }
  const title = plainText(product.name || "").slice(0, 150);
  const description = plainText(product.short_description || product.description || "").slice(0, 5000);
  const slug = String(product.slug || "").trim();
  const imageLink = product.images && product.images[0] && product.images[0].src;
  if (!title || !slug || !/^https:\/\//i.test(String(imageLink || ""))) {
    throw new Error("WooCommerce product " + product.id + " is missing its title, slug, or HTTPS image.");
  }
  const priceInfo = product.prices;
  if (!priceInfo || !priceInfo.price || !priceInfo.currency_code) {
    throw new Error("WooCommerce product " + product.id + " is missing its public price.");
  }
  if (config.feedLabel === "VN" && priceInfo.currency_code !== "VND") {
    throw new Error("WooCommerce product " + product.id + " has a non-VND price for the Vietnam catalog.");
  }
  const amountMicros = priceToMicros(priceInfo.price, priceInfo.currency_minor_unit);
  const productAttributes = {
    title: title,
    description: description,
    link: config.storefrontUrl.replace(/\/$/, "") + "/vi/coffee/" + encodeURIComponent(slug),
    imageLink: imageLink,
    price: { amountMicros: amountMicros, currencyCode: priceInfo.currency_code },
    availability: product.is_in_stock ? "IN_STOCK" : "OUT_OF_STOCK",
    brand: config.brand,
    condition: "NEW",
    googleProductCategory: config.googleProductCategory,
    includedDestinations: ["FREE_LISTINGS"],
    excludedDestinations: ["SHOPPING_ADS"],
  };
  return {
    offerId: "epic-wc-" + Number(product.id),
    contentLanguage: config.contentLanguage,
    feedLabel: config.feedLabel,
    productAttributes: productAttributes,
  };
}

function priceToMicros(priceMinorUnits, currencyMinorUnit) {
  const raw = String(priceMinorUnits);
  const digits = Number(currencyMinorUnit);
  if (!/^\d+$/.test(raw) || !Number.isInteger(digits) || digits < 0 || digits > 6) {
    throw new Error("WooCommerce returned an unsupported price format.");
  }
  const normalized = raw.replace(/^0+(?=\d)/, "");
  if (normalized === "0") throw new Error("WooCommerce returned a non-positive price.");
  return normalized + "0".repeat(6 - digits);
}

function plainText(html) {
  const value = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|br|tr)\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, function (entity, body) {
      if (body.charAt(0) === "#") {
        const codePoint = body.charAt(1).toLowerCase() === "x"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
        return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : " ";
      }
      return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[body.toLowerCase()];
    });
  return value.replace(/[\s\u00a0]+/g, " ").trim();
}

function syncCatalogWithAdapters(adapters, config, previousOfferIds) {
  const source = adapters.getSource();
  const scope = assertEligibleDataSource(source, config);
  const inputs = mapWooCatalog(adapters.getProducts(), Object.assign({}, config, scope));
  const currentIds = inputs.map(function (input) { return input.offerId; }).sort();
  const oldIds = validateManagedOfferIds(previousOfferIds || []);
  const current = {};
  currentIds.forEach(function (id) { current[id] = true; });

  inputs.forEach(function (input) { adapters.upsertProductInput(input, scope.dataSourceName); });
  const staleIds = oldIds.filter(function (id) { return !current[id]; });
  staleIds.forEach(function (id) { adapters.deleteProductInput(id, scope.dataSourceName); });
  adapters.saveManagedOfferIds(currentIds);
  return {
    accountId: config.accountId,
    dataSource: scope.dataSourceName,
    targetCountries: ["VN"],
    marketingMethods: ["FREE_LISTINGS"],
    upserted: inputs.length,
    removedPreviouslyManaged: staleIds.length,
  };
}

function validateManagedOfferIds(ids) {
  if (!Array.isArray(ids)) throw new Error("Stored Merchant sync state is not a list of offer IDs.");
  const seen = {};
  ids.forEach(function (id) {
    if (typeof id !== "string" || !/^epic-wc-\d+$/.test(id) || seen[id]) {
      throw new Error("Stored Merchant sync state contains an invalid or duplicate offer ID.");
    }
    seen[id] = true;
  });
  return ids.slice();
}
