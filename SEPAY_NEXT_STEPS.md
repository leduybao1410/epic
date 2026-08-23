# SePay integration — next steps

Where things stand as of 2026-08-20: the code migration from VietQR to SePay is done, and the sandbox has been validated for real — a simulated transaction in SePay's Test mode delivered a webhook whose payload, headers, and QR-image URL all matched this codebase exactly, and one real bug (`generateSepayOrderId()`'s alphanumeric suffix) was found and fixed as a result. What's below is what's left before this can safely replace VietQR in production, roughly in the order it makes sense to tackle them.

## Phase 1 — Finish validating the parts the sandbox test didn't touch

The Test mode simulation validated the *webhook delivery* (SePay → your endpoint) and this codebase's *parsing/auth logic*, but deliberately stopped short of running the real order-creation path, since that would have written a real order into your live WooCommerce store.

1. ~~**Full round-trip test, safely.**~~
   **✅ Done 2026-08-20.** Ran `scripts/sepay-round-trip-test.sh` against the local dev server and production WooCommerce (accepted a real test order landing in the live store, per the second option below, and deleted it afterward). `/api/sepay/checkout` → `/api/sepay/test-payment` (in-process webhook simulation) → `/api/sepay/webhook` → `/api/sepay/status` all confirmed working together: WooCommerce order #67 created paid (`date_paid` set), GHN sandbox shipment `L86BD7` attached via `attachShipmentToOrder`, and `/api/sepay/status` correctly reported `status: "paid"` with the order number and tracking code. Order #67 was deleted from production WooCommerce after verification. This also covered two of step 3's failure-path cases below — see their strikethroughs.
   - ~~Point `WC_URL` at a WooCommerce staging site (if you have or can spin one up) and re-run the sandbox simulate step with the real `npm run dev` server running and a tunnel (`ngrok http 3000`) so SePay can actually reach `/api/sepay/webhook`. This is the only way to test the *whole* path — order creation, GHN shipment, `pendingOrders` claim/idempotency — together.~~
   - ~~Or accept a real test order landing in the live store, delete it manually afterward, and run the same test directly against production WooCommerce.~~
   - Or use the dev-only **"Test payment →"** button on `/checkout/sepay` (calls `/api/sepay/webhook`'s handler in-process) — fastest, but it still hits real WooCommerce/GHN, so the same caution applies.
2. ~~**Confirm the WordPress plugin is actually wired up**, not just installed: WooCommerce → Payment Store has a shared secret pasted in, and it matches `EPIC_PAYMENT_SHARED_SECRET` in `.env`. Then hit `/wp-json/epic-payment/v1/pending` (POST) with that header from a REST client to confirm the route responds instead of 403/404.~~
   **✅ Done 2026-08-20.** Confirmed via `admin.epicroastery.coffee/wp-admin/admin.php?page=epic-payment-store`: the "Payment Store" submenu under WooCommerce loads, and its "Shared secret" field holds a value matching `EPIC_PAYMENT_SHARED_SECRET` in `.env` exactly (value redacted from this doc — see `.env`). Then curl-tested `/wp-json/epic-payment/v1/pending` (POST) directly against the live site:
   - Correct `X-Epic-Secret` header + empty body → `400 epic_payment_bad_request` ("order_id, amount and payload are required") — proves the secret is accepted and the request reaches `store_pending()`.
   - No header → `403 epic_payment_forbidden`.
   - Wrong header value → `403 epic_payment_forbidden`.

   All three match the plugin's `check_secret()`/`store_pending()` logic exactly — the plugin is correctly wired up end-to-end.
3. **Test the failure paths, not just the happy path** — these are exactly the cases that are easy to get wrong and hard to notice in a quick manual test:
   - ~~Amount mismatch (simulate a transfer for the wrong amount) → confirm no WooCommerce order gets created and `putCompletedOrder` records `status: "failed"`.~~
     **✅ Done 2026-08-20** (as part of step 1's round-trip test). A second pending order was created, then `/api/sepay/test-payment` was called with a deliberately wrong amount: `/api/sepay/webhook` returned `502`/`AMOUNT_MISMATCH`, `/api/sepay/status` reported `status: "failed"`, and no WooCommerce order was created for it.
   - ~~Duplicate webhook delivery (SePay's own retry logic, or replay the same payload twice manually from the dashboard's delivery log) → confirm the second call is a silent no-op, not a second order.~~
     **✅ Done 2026-08-20** (as part of step 1's round-trip test). The same simulated webhook payload for order #67 was replayed a second time; confirmed via the WooCommerce API that still only one order existed with that `_sepay_order_id`.
   - Expired pending order (wait out the ~15 min TTL, or shorten it temporarily for testing) → confirm the webhook acks cleanly with nothing created.
   - GHN shipment failure after a successful payment → confirm the order still gets created and flagged for manual shipping rather than being lost.
4. **Walk the actual checkout UI once end-to-end** in a browser: `/checkout` → select SePay → `/checkout/sepay` shows the QR → simulate the transfer in SePay's dashboard → confirm the page's polling picks up the result and redirects to `/checkout/success`. Everything above tests the API in isolation; this confirms the frontend polling loop actually works.

## Phase 2 — Pre-production hardening

5. ~~**Set the payment-code prefix rule on the Live account**, not just Test mode (Company → General settings in `my.sepay.vn`) — confirm it's set to `EPIC`.~~
   **✅ Done 2026-08-20.** Set via Cấu hình Công ty → Cấu hình chung → Cấu trúc mã thanh toán on the Live account; prefix saved as `EPIC` (example shown: `EPIC1111111111`).
6. ~~**Create a separate Live-mode webhook** with its own API Key — do not reuse the Test-mode key.~~
   **✅ Done 2026-08-20 — ⚠️ host needs updating.** Created webhook "EPIC Production" pointed at `https://epicroastery.coffee/api/sepay/webhook`, incoming-only, JSON, auto-retry on server error enabled, "Dùng để xác thực thanh toán" enabled with the payment-code filter locked to `EPIC`, auth method API Key (new key, not the Test-mode one). Its key is now `SEPAY_WEBHOOK_API_KEY` in `.env`. **But the URL must be the `www` host (`https://www.epicroastery.coffee/api/sepay/webhook`): Vercel 308-redirects the bare apex to `www`, and SePay does not follow the redirect, so apex deliveries log as failed (308) and orders never confirm.** Update it in `my.sepay.vn` → the webhook → URL.
7. ~~**Switch `.env` back to the real bank account** before deploying.~~
   **✅ Done 2026-08-20 — but not the account originally planned.** The Live my.sepay.vn account had no bank connected; the user connected **TPBank `00000903534` / LE DUY BAO** (Open Banking, done manually by the user — bank-login credentials aren't something Claude enters), not the VCB account this doc originally named. `.env`'s `SEPAY_BANK_CODE`/`SEPAY_BANK_ACCOUNT`/`SEPAY_ACCOUNT_NAME` now match TPBank. Double check that's the intended production account.
8. ~~**Turn on delivery-failure alerts** on the Live webhook.~~
   **Partially done 2026-08-20.** The webhook's "Bật cảnh báo khi webhook gặp lỗi liên tiếp" is on (3 consecutive failures, both Lỗi/Phục hồi events), but **no alert channel is configured yet** — my.sepay.vn had none set up (Telegram/Slack/Discord all require connecting your own account/workspace). Go to the webhook → Cảnh báo → Quản lý kênh → Tạo kênh nhanh to finish this.
9. **Switch `GHN_API_BASE` from the sandbox host** (`dev-online-gateway.ghn.vn`) to the production one (`online-gateway.ghn.vn`), with production `GHN_TOKEN`/`GHN_SHOP_ID` from `https://khachhang.ghn.vn` ("Chủ cửa hàng" tab) — **still open, blocked on the user**. `src/lib/ghn.ts`'s endpoints were verified 2026-08-20 against `api.ghn.vn/home/docs/detail` and match GHN's docs exactly, so no code changes are needed — this is purely a `.env` credential swap the user is doing themselves (login to the production dashboard isn't something Claude can do). Also confirm the shop's pickup address is set under "Quản lý cửa hàng" in that dashboard, since `createShipment` relies on it as the default origin. Swapping only the API base while keeping sandbox credentials will break shipment creation. Unrelated to SePay, but easy to miss since it's sitting right next to the SePay vars in `.env`.

## Phase 3 — Cleanup and go-live

10. **Delete the superseded VietQR files** once you're confident in the SePay migration — they were moved to `_to_delete/` folders (under `website/src/...`, `wordpress-plugins/...`) rather than deleted outright, since I can't delete files on your machine directly. Worth a final glance to make sure nothing was moved by mistake, then delete those folders yourself.
11. **Deactivate/delete the old `epic-vietqr-payment` WordPress plugin** if it's still installed alongside the new `epic-payment-store` one — the readme already calls this out, but easy to forget since both could technically coexist without erroring.
12. **Deploy and re-run the Phase 1/2 checks against the real deployed URL** before flipping the checkout page over for real customers — a tunnel-based test is a good proxy but isn't identical to your actual hosting environment (cold starts, env var propagation, etc.).

## Suggested order

Phase 1 is the highest-value next step — it's the only thing that actually exercises the code you'd be trusting with real orders. Phases 2 and 3 are mostly configuration/checklist items that can happen right before deployment, not urgent today.
