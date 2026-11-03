# EPIC Merchant Center sync

This Apps Script syncs public WooCommerce storefront products into the existing
Merchant Center API source **EPIC WooCommerce - Vietnam**. It is designed for
Google Free listings only and has no billing, ads campaign, Cloud Run, or paid
hosting component.

It submits one offer per public WooCommerce product page, matching the base
price and product URL in the storefront's Product/Offer structured data. It
does not split pack sizes into separate Google offers because the storefront
does not select a specific pack size from the landing-page URL. Only products
from a source configured for Vietnam and Vietnamese, with Free listings
enabled, pass the safety checks. Product inputs explicitly exclude Shopping
ads. A daily run removes only old `epic-wc-{numeric WooCommerce ID}` offers
previously recorded by this script, and only after every current product has
been inserted successfully.

## Install

1. Sign in to Apps Script with the Merchant Center administrator account that
   will own and authorize the sync, then create a standalone project named
   **EPIC Merchant Center Sync**.
2. Link it to the existing standard Google Cloud project `epic-website-506516`
   in Project Settings. Apps Script asks for the Cloud **project number**; the
   number is shown on the Google Cloud project dashboard. Do not create a new
   Cloud project or enable billing.
3. Enable “Show `appsscript.json` manifest file in editor”. Replace the default
   `Code.gs` and manifest with the files in this folder. The manifest enables
   Merchant API Data Sources and Products services.
4. Save, then run `previewMerchantSync`. Review the execution log; it should
   identify account `5869850579`, the Vietnam API source, Free listings, and the
   public product count. If source settings differ, the script stops without
   writing products.
5. Run `syncProductsToMerchantCenter` once to upload the catalog. Google will
   request Merchant Center content access. This scope permits product updates
   and deletions, so approve it only when ready to run the sync.
6. After checking the initial products in Merchant Center, run
   `installDailyMerchantSync` to add one daily trigger at 03:00 Vietnam time.

The project must also be registered with Merchant Center as an API developer.
After the account owner authorizes it, run `registerMerchantApiProject` once.
Google will register the linked Cloud project and assign the existing
`epicfactory0407@gmail.com` user API developer access and Merchant API update
notifications. The project registration and OAuth authorization are
account-level steps, not part of running the local tests.

## Local checks

Run `node --test integrations/merchant-center-sync/test/mapper.test.cjs` from
the `Product/website/` directory. The tests exercise product mapping, source-country
and destination guards, and safe retry/cleanup ordering without contacting
Google or WooCommerce.
