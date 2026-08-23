# SePay Payment Gateway — migration status & next steps

The site has been switched from SePay's bank-sync "Webhooks" product (on-page VietQR + transfer-matching webhook) to SePay's hosted **Payment Gateway** (signed form → SePay's hosted checkout page → IPN confirms). The code migration is done and compiles (typecheck + lint + `next build` all pass); what's below is what's left before this can safely handle real orders, roughly in order.

## What changed in the code

- `src/lib/sepay.ts` — rewritten as a gateway client: `buildCheckoutForm()` (HMAC-SHA256 signed form, signed-field order matching SePay's docs), `getCheckoutInitUrl()` (sandbox/prod via `IS_PRODUCTION`), `getCallbackBaseUrl()`, `verifyInboundWebhook()` (now verifies the `X-Secret-Key` header = merchant secret key instead of the old `Apikey` header).
- `src/app/api/sepay/checkout/route.ts` — builds the signed gateway form (with locale-aware success/error/cancel URLs back to `/checkout/sepay`) instead of a QR image URL; response now returns `{ orderId, form: { action, fields }, totals... }`.
- `src/app/api/sepay/webhook/route.ts` — parses the gateway IPN shape (`notification_type`, `order.order_invoice_number`, `order.order_amount`, `order.order_status === "CAPTURED"`) and verifies `X-Secret-Key`. The claim / amount-check / order-creation core is unchanged.
- `src/app/api/sepay/test-payment/route.ts` — simulates a gateway IPN (new payload shape + `X-Secret-Key`).
- `src/app/[lang]/checkout/sepay/page.tsx` — shows the order summary + "Continue to SePay payment" button that POSTs the signed form; handles `?status=success|error|cancel` returns; keeps polling `/api/sepay/status` (the IPN is the only confirmation that counts).
- `src/app/[lang]/checkout/page.tsx` — stashes `{ form, totals }` instead of QR data, sends `locale` for the return URLs.
- i18n + `.env.example` + README updated. Old SePay env vars (`SEPAY_BANK_*`, `SEPAY_WEBHOOK_API_KEY`, `SEPAY_ORDER_CODE_PREFIX`) are no longer read.

## Phase 1 — Config you still need to do (blocked on the SePay dashboard)

1. **Get gateway credentials** from `my.sepay.vn` → Cổng thanh toán → Thông tin tích hợp (Sandbox tab first): `SEPAY_MERCHANT_ID` + `SEPAY_SECRET_KEY`. Put them in `.env` (replace the stale `SEPAY_BANK_*`/`SEPAY_WEBHOOK_API_KEY` block, which nothing reads anymore).
2. **Set the gateway IPN** (`Cổng thanh toán → Cấu hình → IPN`) to `https://www.epicroastery.coffee/api/sepay/webhook` (use the `www` host — Vercel 308-redirects the bare apex and SePay doesn't follow redirects; same gotcha as the old webhook). Auth type **SECRET_KEY** so the `X-Secret-Key` header is sent.
3. For local testing set `SEPAY_CALLBACK_BASE_URL` to your tunnel URL (e.g. `ngrok http 3000`) so the sandbox hosted page sends the browser back somewhere reachable.
4. Verify the merchant account has the payment methods you want enabled (VietQR bank transfer activates online ~30 min; NAPAS/card need the business dossier and 3–5 days to 2 weeks approval).

## Phase 2 — Validate

5. **Local round-trip** (no internet): the dev-only "Test payment →" button on `/checkout/sepay` (or `POST /api/sepay/test-payment`) simulates the gateway IPN in-process — verifies the real `X-Secret-Key` auth + claim + WooCommerce order creation. Re-run the failure paths too: amount mismatch → no order + `status: "failed"`; duplicate IPN → silent no-op; expired pending order → ack with nothing created.
6. **Real sandbox round-trip**: with the site reachable via tunnel, complete a payment on SePay's sandbox hosted page (`pay-sandbox.sepay.vn`), confirm the browser returns to `/checkout/sepay?status=success`, the poll picks up `paid`, and the order lands in WooCommerce.
7. **Walk the real deployed URL** (or a preview deploy) once Phase 1 is done — cold starts, env propagation, and the `www` IPN host are only fully checkable there.

## Phase 3 — Cleanup

8. Old bank-sync files (`buildQrImageUrl` etc.) were removed from `src/lib/sepay.ts`; the old bank-sync webhook config on `my.sepay.vn` (Test-mode and "EPIC Production" webhooks) and the linked bank account can be deleted/deactivated once you're confident in the gateway. The `epic-payment-store` plugin is provider-agnostic and unchanged.
