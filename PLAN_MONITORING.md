# Monitoring & đo lường chiến dịch — website EPIC (PostHog)

Cập nhật: 06/11/2026. Phạm vi: storefront Next.js 16.2.12 tại `epicroastery.coffee` (production trên Vibehost).
Trạng thái: **GA4 và Vercel Speed Insights đã được gỡ; PostHog đã được tích hợp vào mã nguồn**, chờ cấu hình env trên Vibehost và kiểm thử bằng dữ liệu thật.

---

## 0. Kết luận ngắn

- **Đã bỏ:** `gtag.js`/GA4 (`GoogleAnalytics.tsx`, toàn bộ `gtag` trong `src/lib/analytics.ts`) và `@vercel/speed-insights` — cái sau vốn đã chết vì production không còn chạy trên Vercel.
- **Đã thay bằng:** PostHog (US Cloud, project `715536`), tải qua proxy cùng origin `/ingest`, chỉ khởi động sau khi khách đồng ý analytics.
- **Đã có đo lường chiến dịch:** banner flash-sale, popup flash-sale, banner + modal Tháng Cà Phê phát `view_promotion` / `select_promotion` / `promotion_dismiss`; click được lưu lại và ghi vào đơn hàng WooCommerce qua `_epic_promotion_*` + `_epic_analytics_id`.
- **Chưa có:** purchase phía server (hiện vẫn client-side), error tracking, health check, alerting (API alert của PostHog đang ở dạng beta, schema chưa ổn định — tạo trong UI). Đó là các đợt tiếp theo ở §6.
- **Đã kiểm chứng:** token + proxy `/ingest` + đường mạng tới PostHog US Cloud (probe trả `200`, xem §5). **Chưa kiểm chứng:** chưa có traffic thật chạy qua SDK trên production — việc còn lại là đặt env trên Vibehost rồi chạy `node scripts/posthog/verify.mjs https://epicroastery.coffee`.

---

## 1. Vì sao đổi sang PostHog

| Nhu cầu | GA4 | PostHog |
| --- | --- | --- |
| Phễu mua hàng | Có, nhưng phải dựng exploration thủ công | Có sẵn Funnel, Trends, Paths |
| Đo promotion | Phải tự định nghĩa `view_promotion` (chưa từng làm) | Cùng event, kèm breakdown theo property |
| Doanh thu theo chiến dịch | Không join được với đơn WooCommerce | Event + property, join với order meta qua `promotion_id` |
| Đo hiệu quả tăng thêm | Không có | Feature flags + Experiments (holdout/A-B) |
| Lỗi client | Không có | `$exception` + Error tracking |
| Hiệu năng | Web vitals → GA4 | `$web_vitals` tự động (`capture_performance`) |
| Chặn quảng cáo | gtag hay bị chặn | Proxy `/ingest` cùng origin |
| Chi phí | Miễn phí | Free tier 1M event/tháng; theo dõi usage |

Đánh đổi: dữ liệu người dùng rời sang một nhà cung cấp thứ ba (US Cloud) → phải giữ nguyên nguyên tắc không gửi PII, và ghi rõ trong chính sách riêng tư.

---

## 2. Đã triển khai trong mã nguồn

| File | Thay đổi |
| --- | --- |
| `package.json` | + `posthog-js@^1.447.3`; − `@vercel/speed-insights` |
| `next.config.ts` | Rewrite `/ingest/*` → PostHog US Cloud (ingest + static assets), `skipTrailingSlashRedirect` |
| `src/proxy.ts` | Loại `/ingest` khỏi matcher i18n (nếu không sẽ bị redirect sang `/vi/ingest/...`) |
| `src/lib/analytics.ts` | Transport mới: consent gate, dynamic import, hàng đợi event, `trackPageview`, `applyAnalyticsConsent`, `getAnalyticsDistinctId`, `identifyAnalytics`; toàn bộ helper e-commerce giữ nguyên tên |
| `src/lib/promotion.ts` | **(mới)** định danh promotion, lưu exposure 7 ngày, sanitize, sinh order meta |
| `src/components/PostHogAnalytics.tsx` | **(mới, thay `GoogleAnalytics.tsx`)** pageview theo route + sanitize UTM, phản ứng khi đổi consent |
| `src/components/PromotionTracking.tsx` | **(mới)** `PromotionSurface` (impression ≥50% trong 1s, 1 lần/session) và `PromotionLink` (click + lưu exposure) |
| `src/components/AnalyticsConsent.tsx` | Đổi sang hằng số analytics chung, giữ nguyên copy 7 ngôn ngữ |
| `src/components/FlashSaleBanner.tsx` | Bọc `PromotionSurface` + `PromotionLink`, slot `home_top_strip` |
| `src/components/FlashSalePromotionModal.tsx` | `view_promotion` khi mở, `select_promotion` + exposure khi bấm CTA, `promotion_dismiss` kèm `time_visible_ms` và `dismiss_method` |
| `src/components/CoffeeMonthBanner.tsx` | Nhận `slot` (`catalog_banner` / `product_banner` / `checkout_banner`) và đo impression |
| `src/components/CoffeeMonthPromotionModal.tsx` | Cùng bộ event; đóng do hết hạn ghi nhận là `auto` |
| `src/app/[lang]/checkout/page.tsx` | Gửi `promotion` (exposure) + `analyticsId` trong body checkout |
| `src/app/api/checkout/route.ts` | Sanitize và ghi `_epic_promotion_*`, `_epic_analytics_id` vào order meta |
| `src/app/api/sepay/checkout/route.ts` + `webhook/route.ts` + `src/lib/pendingOrders.ts` | Mang promotion/analyticsId qua luồng pending → đơn sau IPN |
| `src/app/[lang]/checkout/success/page.tsx` | `purchase` mang `promotion_id` + `creative_slot` |
| `src/lib/__tests__/analytics.test.ts` | Test consent gate, hàng đợi, revoke, không gửi promotion khi chưa đồng ý |
| `scripts/posthog/verify.mjs` | **(mới)** gửi probe qua proxy của site để kiểm tra token/proxy sau mỗi lần deploy |
| `scripts/posthog/setup.mjs` | **(mới)** tạo dashboard + insight + feature flag qua PostHog API (idempotent) |

Đã chạy: `tsc --noEmit`, `eslint src`, `vitest run` (213 test), `next build` — tất cả xanh. Proxy `/ingest` đã kiểm tra bằng HTTP: trả về lỗi hợp lệ từ PostHog thay vì 307/404 của Next.

---

## 3. Luồng dữ liệu

```
Trình duyệt
  ├─ chưa đồng ý  → không import posthog-js, không gửi gì
  └─ đã đồng ý
       ├─ $pageview (đã lọc query nhạy cảm, giữ UTM đã sanitize)
       ├─ view_item_list / view_item / add_to_cart / begin_checkout / purchase …
       ├─ view_promotion / select_promotion / promotion_dismiss
       ├─ $web_vitals (LCP, INP, CLS, FCP)
       └─ cập nhật localStorage `epic.promotion.exposure.v1` khi bấm CTA

Checkout (COD hoặc SePay)
  → body { attribution, promotion, analyticsId }
  → order meta: _epic_utm_*, _epic_promotion_id|name|creative|slot|exposed_at,
                _epic_analytics_id
  → WooCommerce là nguồn sự thật về đơn/doanh thu
```

Hai hệ gặp nhau ở **`promotion_id`**: PostHog cho impression/click, WooCommerce cho doanh thu. Không hệ nào phải tin hệ kia.

---

## 4. Mô hình đo lường chiến dịch

### 4.1 Định danh

- Flash sale: `flash_sale_<slug>_<weight>` — sinh tự động từ offer WooCommerce, không cần sửa code khi đổi chiến dịch.
- Tháng Cà Phê: `coffee_month_freeship_2026_10`.
- Slot: `home_top_strip`, `home_modal`, `site_modal`, `catalog_banner`, `product_banner`, `checkout_banner`.

### 4.2 Event

| Event | Khi nào | Property chính |
| --- | --- | --- |
| `view_promotion` | ≥50% diện tích, ≥1s, 1 lần/session/promotion | `promotion_id`, `promotion_name`, `creative_name`, `creative_slot` |
| `select_promotion` | Bấm CTA | như trên + `items` (nếu có) |
| `promotion_dismiss` | Đóng popup | `dismiss_method` (`button`/`backdrop`/`escape`/`auto`), `time_visible_ms` |
| `promotion_suppressed` | Đủ điều kiện nhưng bị chặn tần suất | `reason` |
| `purchase` | Đơn xác nhận | `transaction_id`, `value`, `coupon`, `promotion_id`, `creative_slot`, `items` |

Cheat sheet PostHog: property **không** cần đăng ký trước như GA4 — cứ dùng, breakdown sau.

### 4.3 KPI (dựng bằng Funnel/Trends)

| KPI | Cách tính trong PostHog |
| --- | --- |
| Reach | Unique persons có `view_promotion`, breakdown `promotion_id` |
| CTR | `select_promotion` / `view_promotion` (Funnel 2 bước) |
| Dismiss rate | `promotion_dismiss` / `view_promotion` |
| Time-to-dismiss | median `time_visible_ms` |
| CVR exposed | Funnel `view_promotion → add_to_cart → begin_checkout → purchase` |
| RPM | doanh thu WooCommerce theo `_epic_promotion_id` ÷ (impression/1000) |
| Incremental lift | Experiment: nhóm thấy popup vs holdout |

### 4.4 Quy ước trung thực

- Impression chỉ tính khi đã hiển thị thật; HTML render không tính.
- Exposure (ghi vào đơn) chỉ đặt khi **bấm CTA** — không phải khi chỉ nhìn thấy. Banner đầu trang được gần như toàn bộ khách thấy; nếu ghi exposure theo impression thì mọi đơn đều bị quy cho chiến dịch.
- View-through và hiệu quả tăng thêm đo bằng **holdout**, không bằng attribution.
- TTL exposure 7 ngày; quá hạn thì đơn không còn gắn promotion.
- Không gửi email/SĐT/địa chỉ/mã đơn vào PostHog. `autocapture` và session replay đang **tắt** vì sẽ chụp form checkout/account.

---

## 5. Cấu hình PostHog

Project: `715536` · Region: US Cloud (`https://us.posthog.com`).
Project token nằm ở `NEXT_PUBLIC_POSTHOG_KEY` (write-only, an toàn khi lộ).

**Đã kiểm chứng ingest:** gửi probe trực tiếp tới `us.i.posthog.com/capture/` → `200 {"status":"Ok"}`; gửi lại qua proxy của app (`http://localhost:3000/ingest/capture/`) → cũng `200`. Tức là token đúng, proxy đúng, đường mạng thông. Dùng lại bất cứ lúc nào sau khi deploy:

```bash
node scripts/posthog/verify.mjs https://epicroastery.coffee
# hoặc kiểm tra không qua proxy:
node scripts/posthog/verify.mjs --direct
```

### 5.1 Env trên Vibehost (bắt buộc)

Dán vào môi trường **production** và **preview**, rồi build lại (biến `NEXT_PUBLIC_*` được nhúng lúc build, sửa env mà không build lại thì không có tác dụng):

```
NEXT_PUBLIC_POSTHOG_KEY=phc_xk6eEBqxkZqiuFUR6dgoXs9xsEopWFrEmpe57r5bTVz
NEXT_PUBLIC_POSTHOG_HOST=/ingest
```

Xoá `NEXT_PUBLIC_GA_MEASUREMENT_ID` nếu còn (không còn tác dụng, nhưng để lại dễ gây nhầm).

### 5.2 Đã tạo sẵn trong PostHog

Project đã đổi tên thành **EPIC Storefront**. Dashboard: [EPIC Storefront — Campaign & Purchase Health](https://us.posthog.com/project/715536/dashboard/2313977) với 8 tile:

| Tile | Ý nghĩa |
| --- | --- |
| Promotion impressions | `view_promotion` breakdown `promotion_id` |
| Promotion CTA clicks | `select_promotion` |
| Promotion dismissals | `promotion_dismiss` |
| Promotion → purchase funnel | 5 bước, breakdown `promotion_id` |
| Web revenue (VND) | `purchase` → sum `value` |
| Purchase funnel | `view_item → add_to_cart → begin_checkout → purchase` |
| Checkout errors | `checkout_error` breakdown `error_code` |
| Web vitals — LCP p75 | `$web_vitals` → p75 |

Đã tạo feature flag **`popup-holdout`** (10%, `active: false`) — **chưa nối vào code**, chỉ bật khi triển khai holdout.

Tạo lại/đồng bộ bằng script (idempotent, khớp theo tên nên chạy lại không nhân đôi):

```bash
node scripts/posthog/setup.mjs --dry-run   # xem sẽ tạo gì
node scripts/posthog/setup.mjs             # tạo thật
```

Personal API key lưu ở `~/.config/epic/posthog.env` (quyền 600, **ngoài repo**), `scripts/posthog/setup.mjs` đọc từ đó. Không đặt key này trong `.env` của site: nó có quyền ghi toàn project, không phải key để chạy trình duyệt.

### 5.3 Việc còn lại trong PostHog UI

1. **Project settings → General**: Data retention = **12 months** (mặc định 7 năm quá dài cho dữ liệu hành vi).
2. **Web analytics**: bật, domain `epicroastery.coffee`.
3. **Session replay**: giữ tắt. Nếu bật sau này phải mask input + text ở `/checkout`, `/account`, `/track`.
4. **Autocapture**: giữ tắt (code đã tắt) để không thu dữ liệu form.
5. **Alert** (tuỳ chọn, UI): `purchase` giảm >50% so với tuần trước; `checkout_error` tăng >50%. API alert hiện là beta và từ chối payload chuẩn, nên làm trong UI.

> Sau khi có ~1 tuần dữ liệu, kiểm tra `promotion_id` có tách được `flash_sale_*` với `coffee_month_*` không, rồi đặt dashboard làm mặc định.


---

## 6. Đợt tiếp theo (chưa làm)

| Đợt | Việc | Vì sao | Ước lượng |
| --- | --- | --- | --- |
| 2 | Purchase phía server (`posthog-node` trong `/api/checkout` + webhook), dùng `_epic_analytics_id` | Khách không quay lại trang success hiện làm mất event; GA4 cũng từng có lỗ hổng này | 1–1.5 ngày |
| 2 | `view_cart`, `refund`, `coupon_apply` | Phễu thiếu bước giỏ; chưa đo coupon FREESHIP | 0.5 ngày |
| 3 | Holdout popup bằng PostHog feature flag (10%) + experiment | Trả lời “popup có tạo thêm đơn không” | 1 ngày |
| 4 | Error tracking: `$exception` client + `posthog-node` capture ở API route | Hiện lỗi chỉ nằm trong console/log host | 1 ngày |
| 4 | `/api/health` + uptime monitor + alert Telegram cho luồng tiền | Không biết checkout/SePay chết cho tới khi khách phàn nàn | 1–1.5 ngày |
| 5 | First/last-touch attribution + timestamp (hiện chỉ last-touch UTM) | So sánh kênh đầu và kênh chốt | 0.5 ngày |

---

## 7. Nghiệm thu

**Trước khi tin số liệu**
- Given chưa đồng ý analytics, When tải bất kỳ trang nào, Then không có request tới `/ingest` và không có cookie `ph_*`.
- Given đã đồng ý, When vào `/vi`, Then có đúng 1 `$pageview`; chuyển ngôn ngữ/route không tạo 2 event cho cùng một trang.
- Given bấm CTA popup, Then có `select_promotion` với `creative_slot=home_modal`, và localStorage có exposure.
- Given xem banner 1s, Then có `view_promotion`; cuộn qua lại không tăng.
- Given đặt hàng COD sau khi bấm popup, Then order meta có `_epic_promotion_id` (kiểm tra trong wp-admin).
- Given thanh toán SePay sau khi bấm popup, Then pending record và đơn sau IPN đều có promotion.
- Given từ chối analytics, Then không có `_epic_analytics_id` trên đơn.

**Không hồi quy**
- Popup vẫn cap 1 lần/ngày; banner vẫn tự biến mất khi hết hàng.
- Không có PII trong event; `$current_url` đã lọc query.
- Không tăng LCP/INP: posthog-js là dynamic import, không nằm trong bundle đầu.
- `npm run lint`, `tsc`, `vitest`, `next build` xanh.

---

## 8. Rủi ro & lưu ý

- **Consent bias**: chỉ người đồng ý mới được đo. Tỉ lệ chấp nhận chưa được đo — nếu cần, thêm bộ đếm first-party không cookie (đợt 5).
- **Ad blocker**: proxy `/ingest` giảm mất mát nhưng không về 0. Luôn đối chiếu doanh thu với WooCommerce.
- **Popup và SEO**: modal che nội dung ngay khi tải có thể bị coi là interstitial trên mobile; theo dõi bounce + LCP sau 7 ngày.
- **Session replay**: chỉ bật sau khi mask đầy đủ; mặc định tắt.
- **Chi phí**: free tier 1M event/tháng. `$web_vitals` + pageview + e-commerce có thể ~5–10 event/phiên; theo dõi usage tháng đầu.
- **Dữ liệu ở US Cloud**: cần ghi rõ trong chính sách riêng tư (đang nói “cookie phân tích”, nên bổ sung tên nhà cung cấp và khu vực lưu trữ).

---

## 9. Cần bạn chốt

1. Đặt env `NEXT_PUBLIC_POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_HOST` trên Vibehost — bạn tự làm hay cần tôi hướng dẫn từng bước?
2. Có đồng ý holdout 10% cho popup (2–4 tuần) để đo hiệu quả tăng thêm không?
3. Kênh cảnh báo (Telegram/email) và người nhận cho các alert P1 (tạo đơn lỗi, SePay webhook lỗi)?
4. Có cần bật session replay (đã mask) để xem khách tương tác với popup thế nào không?
5. Cập nhật chính sách riêng tư để nêu PostHog (US Cloud) — ai duyệt nội dung?

---

## Tài liệu đối chiếu

- `PLAN_GA4.md` — kế hoạch GA4 cũ; **đã ngừng áp dụng**, giữ lại làm lịch sử quyết định.
- `FLASH_SALE_TEST_CASES.md` — hành vi banner/popup cần giữ.
- `PAGESPEED_PLAN.md` — baseline hiệu năng; thay `@vercel/speed-insights` bằng `$web_vitals` của PostHog.
- PostHog: [Next.js proxy](https://posthog.com/docs/advanced/proxy/nextjs), [capture events](https://posthog.com/docs/libraries/js), [funnels](https://posthog.com/docs/product-analytics/funnels), [experiments](https://posthog.com/docs/experiments).
