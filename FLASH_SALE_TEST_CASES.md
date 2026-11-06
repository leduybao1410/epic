# Flash sale — Kenya Kiambu 12g · bảng test case

**Phạm vi:** biến thể túi mẫu 12g của *Kenya — Kiambu Kiratina* (WooCommerce), banner flash sale trên trang chủ, giới hạn 10 gói và việc tự trả giá gốc khi bán hết.

**Môi trường chạy mẫu:** production `https://epicroastery.coffee` + dữ liệu WooCommerce thật, ngày 06/11/2026.

**Cách chạy phần tự động**

```bash
cd Product/website

# Kiểm tra 20 case qua HTTP (banner, popup, trang sản phẩm, chặn số lượng) — chỉ đọc,
# không tạo đơn. Mặc định trỏ localhost:3100, truyền URL để chạy trên site thật:
FLASH_SALE_E2E_URL=https://epicroastery.coffee node scripts/e2e/flash-sale.mjs

# Unit test của logic thuần (cửa hàng giới hạn, URL sản phẩm, quy cách mặc định,
# quy cách chỉ định qua query `?package-size=`):
npm test
```

Ký hiệu: ✅ tự động · ☑️ đã kiểm tra thủ công · ⬜ chưa chạy tay (cần QA trên trình duyệt).

## 1. Dữ liệu WooCommerce

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-D-01 | Sản phẩm Kenya — Kiambu Kiratina (ID 435) | Mở sản phẩm, xem biến thể 12g | Biến thể 12g tồn tại: SKU `epic-kenya-kiambu-kiratina-12g`, giá gốc 50.000₫, giá sale 15.000₫, tồn 10 | wp-admin / MCP | ☑️ Pass |
| TC-D-02 | Như trên | Xem danh sách quy cách | Có 4 quy cách: 12g, 250g, 500g, 1kg | Trang sản phẩm | ☑️ Pass |
| TC-D-03 | Như trên | Kiểm tra meta biến thể | Có `_epic_flash_sale_qty=10`, `_epic_flash_sale_regular_price=50000` | wp-admin / MCP | ☑️ Pass |

## 2. Banner trang chủ

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-B-01 | Đang trong thời gian sale, còn tồn | Mở `/vi` | Banner trên hero: "Flash sale · Cà phê Kenya Kiambu Kiratina · Túi mẫu 12g · 15.000₫ ~~50.000₫~~ −70% · Chỉ còn 10 gói · Mua ngay" | `TC-B-vi` | ✅ Pass |
| TC-B-02 | Như trên | Mở `/en` | Bản tiếng Anh ("Sample pack 12g", "Shop now", "Only 10 packs left") | `TC-B-en` | ✅ Pass |
| TC-B-03 | Như trên | Mở `/ru` | Bản tiếng Nga | `TC-B-ru` | ✅ Pass |
| TC-B-04 | Như trên | Mở `/hi` | Bản tiếng Hindi | `TC-B-hi` | ✅ Pass |
| TC-B-05 | Như trên | Mở `/zh` | Bản tiếng Trung | `TC-B-zh` | ✅ Pass |
| TC-B-06 | Như trên | Mở `/ko` | Bản tiếng Hàn | `TC-B-ko` | ✅ Pass |
| TC-B-07 | Như trên | Mở `/ja` | Bản tiếng Nhật | `TC-B-ja` | ✅ Pass |
| TC-B-08 | Như trên | Bấm "Mua ngay" trên banner | Đi tới `https://epicroastery.coffee/<locale>/coffee/kenya-kiambu-kiratina?package-size=12g` (URL tuyệt đối, đúng ngôn ngữ, mở sẵn chip 12g) | `TC-B-*` (kiểm tra href) | ✅ Pass |
| TC-Q-01 | Đã bỏ QR | Mở trang chủ | Không còn markup QR (`flash-sale/qr`, `qrAlt`) | `TC-Q-01` | ✅ Pass |
| TC-Q-02 | Đã bỏ QR | Gọi `/assets/flash-sale/qr-vi.svg` | Trả 404 | `TC-Q-02` | ✅ Pass |

## 2b. Popup khuyến mãi (một lần/ngày)

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-F-01 | Đang trong thời gian sale | Mở `/vi`, chờ ~1,4s | Popup hiện poster; nút "Mua ngay" trỏ `/vi/coffee/kenya-kiambu-kiratina?package-size=12g` | `TC-F-01` | ✅ Pass |
| TC-F-02 | Như trên | Bấm "Mua ngay" trên popup | Sang trang chi tiết sản phẩm, chip **12g · 15.000₫** đã chọn sẵn (không phải 250g), giá chính 15.000₫, giá gốc 50.000₫ gạch ngang | `TC-P-08` + trình duyệt | ✅ Pass (SSR) · ⬜ bấm tay |
| TC-F-03 | Đã xem popup hôm nay | Mở lại `/vi` trong cùng ngày | Popup không hiện lại (localStorage `epic.flash-sale.promotion_seen.<variationId>.<ngày>`) | Trình duyệt | ⬜ |

## 3. Trang sản phẩm & quick view

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-P-01 | Còn tồn | Mở `/vi/coffee/kenya-kiambu-kiratina` | Payload có biến thể 12g với giá 15.000₫ và giá gốc 50.000₫ | `TC-P-01` | ✅ Pass |
| TC-P-02 | Như trên | Như trên | Biến thể 12g trả `stockLeft: 10` | `TC-P-02` | ✅ Pass |
| TC-P-03 | Như trên | Như trên | Mặc định mở gói **250g · 350.000₫**, không nhảy sang túi mẫu | `TC-P-03` | ✅ Pass |
| TC-P-04 | Như trên | Chọn chip "12g · 15.000₫" | Giá chính 15.000₫, giá gốc 50.000₫ gạch ngang, badge −70% | Trình duyệt | ⬜ |
| TC-P-05 | Như trên | Bấm `+` ở ô số lượng | Dừng ở 10, nút `+` bị vô hiệu hoá, hiện "Chỉ còn 10 gói" | Trình duyệt | ⬜ |
| TC-P-06 | Như trên | Mở quick view từ thẻ sản phẩm | Mặc định 250g; chọn 12g thì ô số lượng cũng dừng ở 10 | Trình duyệt | ⬜ |
| TC-P-07 | Như trên | Đang để số lượng 50 ở 1kg, chuyển sang 12g | Số lượng tự hạ về 10 | Trình duyệt | ⬜ |
| TC-P-08 | Như trên | Mở `/vi/coffee/kenya-kiambu-kiratina?package-size=12g` | Trang mở sẵn chip **12g**, giá chính 15.000₫, giá gốc 50.000₫ gạch ngang — ngay ở lần vẽ đầu tiên (server đọc query, không nháy 250g) | `TC-P-08` | ✅ Pass |
| TC-P-09 | Như trên | Mở `?package-size=999g` (quy cách không tồn tại) | Bỏ qua tham số, mở mặc định **250g · 350.000₫** | `TC-P-09` | ✅ Pass |
| TC-P-10 | Như trên | Mở `?package-size=1kg` | Trang mở sẵn chip 1kg kèm bảng giá sỉ | Trình duyệt / `?package-size=1kg` | ✅ Pass (SSR) |

## 4. Giỏ hàng & thanh toán (server)

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-C-01 | Còn 10 gói | Thêm 10 gói 12g, báo giá | Subtotal 150.000₫ (10 × 15.000₫) | `TC-C-01` | ✅ Pass |
| TC-C-02 | Như trên | Thêm 11 gói 12g, báo giá | HTTP 400: "… (12g) only has 10 left — reduce that pack size to 10." | `TC-C-02` | ✅ Pass |
| TC-C-03 | Như trên | 6 gói "nguyên hạt" + 5 gói "pha phin" (cùng biến thể) | Bị chặn như TC-C-02 (giới hạn tính theo biến thể, không theo dòng) | `TC-C-03` | ✅ Pass |
| TC-C-04 | Như trên | 5 + 5 gói chia 2 kiểu xay | Hợp lệ, subtotal 150.000₫ | `TC-C-04` | ✅ Pass |
| TC-C-05 | Như trên | Bấm `+` trong giỏ hàng | Không vượt quá 10 cho biến thể đó | Trình duyệt | ⬜ |
| TC-C-06 | Như trên | Thêm 10 gói, quay lại trang sản phẩm thêm tiếp | Giỏ không vượt 10 (chặn ở `addToBag`) | Trình duyệt | ⬜ |

## 5. Kết thúc khuyến mãi (EPIC Flash Sale)

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-E-01 | Còn 1 gói cuối | Bán/đặt đơn gói thứ 10 (tồn về 0) | Giá sale bị xoá, giá về **50.000₫**, tắt quản lý kho, vẫn `instock`, xoá meta khuyến mãi | Đã chạy thật: set tồn 0 → kiểm tra → phục hồi 10 gói | ☑️ Pass |
| TC-E-02 | Đã hết 10 gói | Mở trang chủ | Banner tự biến mất (không còn giá sale) | Logic + dữ liệu | ☑️ Pass (logic) |
| TC-E-03 | Đã về giá gốc | Mở trang sản phẩm | Gói 12g hiện 50.000₫, không còn gạch giá, ô số lượng không còn giới hạn 10 | Trình duyệt | ⬜ |
| TC-E-04 | Đã về giá gốc | Mua gói thứ 11 | Được phép, tính 50.000₫ | Trình duyệt | ⬜ |

## 6. Hồi quy

| ID | Tiền điều kiện | Bước | Kết quả mong đợi | Cách kiểm tra | Kết quả |
|---|---|---|---|---|---|
| TC-R-01 | Còn sale | Báo giá 1 gói 250g | 350.000₫ — khuyến mãi không lan sang quy cách khác | `TC-R-01` | ✅ Pass |
| TC-R-02 | — | Chạy toàn bộ test | 204 test pass, `tsc` sạch, ESLint sạch, `next build` OK | `npm test` | ✅ Pass |

## Kết quả chạy mẫu — 06/11/2026

Chạy `FLASH_SALE_E2E_URL=https://epicroastery.coffee node scripts/e2e/flash-sale.mjs` trên bản deploy **v62**:

```
PASS TC-B-vi   PASS TC-B-en   PASS TC-B-ru   PASS TC-B-hi
PASS TC-B-zh   PASS TC-B-ko   PASS TC-B-ja
PASS TC-Q-01   PASS TC-Q-02   PASS TC-F-01
PASS TC-P-01   PASS TC-P-02   PASS TC-P-03
PASS TC-P-08   PASS TC-P-09
PASS TC-C-01   PASS TC-C-02   PASS TC-C-03   PASS TC-C-04
PASS TC-R-01
All 20 checks passed.
```

Trang chủ được cache ISR (`s-maxage=60, stale-while-revalidate`), nên ngay sau khi deploy một ngôn ngữ có thể còn phục vụ bản render cũ vài giây. Script tự thử lại (3 lần × 5 giây) và in trạng thái cache (`HIT`/`STALE`) để phân biệt lỗi thật với cache chưa hâm nóng.

Các case ⬜ cần QA bấm tay trên trình duyệt (hành vi ô số lượng, popup và giỏ hàng); phần logic tương ứng đã được unit test phủ (`findOverRequestedPack`, `defaultPackVariation`, `packVariationFromSizeParam`, `flashSalePackSizeQuery`).
