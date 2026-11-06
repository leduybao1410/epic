# Kế hoạch hoàn thiện GA4 cho website EPIC

> **Đã ngừng áp dụng (06/11/2026).** GA4 đã được gỡ khỏi mã nguồn và thay bằng
> PostHog — xem `PLAN_MONITORING.md`. Tài liệu này giữ lại làm lịch sử quyết
> định và tham chiếu cho các quy tắc vẫn còn giá trị (consent, không gửi PII,
> đối soát với WooCommerce, nguyên tắc money/items).

Ngày khảo sát: 07/10/2026; cập nhật triển khai: 08/10/2026. Trạng thái: property riêng đã cấu hình, mã GA4 đã lên preview và build thành công; chưa phát hành production.

Yêu cầu đã chốt: dùng tài khoản Google Analytics và property GA4 riêng do người dùng sở hữu/quản trị. Không dùng Vercel Web Analytics làm hệ thống đo lường của kế hoạch này. Các số liệu Vercel bên dưới chỉ phục vụ kiểm tra chi phí hosting.

## 1. Mục tiêu và phạm vi

Đo được kênh mang khách tới website, sản phẩm khách quan tâm, bước khách rời checkout, hiệu quả FREESHIP và nguồn lead bán sỉ. Phạm vi là storefront `epic-coffee-roaster`; không gom hoạt động của dashboard nội bộ hay đơn điện thoại/Zalo vào doanh thu website.

WooCommerce vẫn là nguồn đối soát đơn và doanh thu kinh doanh. GA4 phục vụ phân tích marketing; người từ chối analytics, trình chặn quảng cáo và giới hạn trình duyệt có thể làm số liệu thấp hơn WooCommerce.

## 2. Hiện trạng trước triển khai

- `src/components/GoogleAnalytics.tsx` đã có Google tag, page view theo pathname và Web Vitals; chỉ bật khi có `NEXT_PUBLIC_GA_MEASUREMENT_ID`. Script ngoài tải `lazyOnload` để giữ hiệu năng mobile.
- `src/lib/analytics.ts` đã có các helper ecommerce. Các điểm gọi đã xuất hiện ở danh sách/chi tiết sản phẩm, giỏ hàng, checkout, success và form contact/wholesale/sample/newsletter/review.
- `AttributionCapture.tsx` lưu UTM; checkout đưa attribution vào đơn COD và luồng pending/IPN SePay. Đây là attribution riêng của EPIC, cần đối chiếu với GA4, không mặc định hai hệ thống có cùng quy tắc.
- HTML production `/vi` trong lần kiểm tra không chứa Measurement ID hoặc snippet GA4. Đây chỉ là quan sát HTML; chưa kiểm tra bundle/runtime, cấu hình Vercel hoặc quyền GA4 nên chưa kết luận nguyên nhân hay xác nhận tracking hoạt động.
- Success page lấy `purchase.value` từ tổng tiền receipt/URL và lấy items từ giỏ hàng. Effect có thể chạy trước khi receipt được đọc; giỏ trống hoặc khách không quay lại sau SePay có thể khiến mất sự kiện. Ref hiện tại chỉ chặn lặp trong một lần mount.
- Shipping/payment events đang có khả năng đưa phí ship vào `value`; lựa chọn COD mặc định không phát `add_payment_info` nếu khách không bấm radio.
- `analytics_storage` hiện mặc định `granted`; các quyền quảng cáo đều `denied`. Chưa có cơ chế lựa chọn analytics trong component này.
- Chưa xác minh Enhanced Measurement, filter, key events, referral của cổng thanh toán hoặc dữ liệu DebugView trong tài khoản GA4.

Nguồn kiến trúc: `../agents/epic-rag.md`, `../agents/web-rag.md`, `../agents/AI-MEMORY-GUIDELINES.md`; đối chiếu với mã hiện tại thay vì chỉ dựa vào tài liệu.

## 3. Phương án đề xuất

Thiết lập trực tiếp tại Google Analytics trong tài khoản của người dùng: chọn property EPIC hiện có nếu phù hợp, hoặc tạo property EPIC mới; tạo web stream cho `https://www.epicroastery.coffee`, đặt currency VND và múi giờ Việt Nam. Property thử nghiệm cũng thuộc tài khoản của người dùng. Người dùng giữ quyền Administrator; chỉ cấp quyền cần thiết cho người triển khai.

Luồng dữ liệu: trình duyệt → Google tag → property GA4 riêng; đợt 2 bổ sung máy chủ → Google Analytics Measurement Protocol → cùng property. Xem báo cáo tại Google Analytics. Vercel chỉ host website và lưu biến cấu hình `NEXT_PUBLIC_GA_MEASUREMENT_ID`; API secret của đợt 2 chỉ lưu ở môi trường server. Việc lưu cấu hình trên Vercel không chuyển quyền sở hữu property cho Vercel.

Giữ tích hợp `gtag` hiện có. Tập trung một module chuẩn hóa payload và cơ chế khởi tạo/hàng đợi để sự kiện ban đầu không mất khi component gọi trước lúc `window.gtag` tồn tại. Không cần thêm GTM ở đợt đầu; xem xét khi đội marketing cần tự quản lý nhiều tag.

Chọn một nguồn phát page view. Với cách thủ công hiện có, kiểm tra/tắt automatic history page views trong GA4 để tránh đếm hai lần. Test tải trực tiếp, chuyển route, back/forward, đổi ngôn ngữ và lần đồng ý analytics đầu tiên.

Tách production khỏi dev/preview bằng cấu hình môi trường và hostname. Dùng property thử nghiệm cho kiểm tra đơn; không đưa đơn test vào báo cáo kinh doanh.

## 3A. Tình trạng triển khai (2026-10-08)

- Đã cập nhật mã cục bộ: consent mặc định từ chối, banner bảy ngôn ngữ và nút mở lại cài đặt; gtag chỉ tải sau khi đồng ý; page view loại query tùy ý và giữ UTM đã làm sạch.
- Đã chuẩn hóa giá trị funnel để trừ coupon và tách phí giao hàng; chọn COD mặc định được ghi nhận khi gửi checkout. Purchase ở trang thành công lấy từ receipt, gồm slug/variation ổn định và chặn gửi trùng theo mã đơn. Không phát purchase chỉ từ URL.
- Property hiện có EPIC, ID `551077522`; web stream `EPIC Storefront`, URL `https://www.epicroastery.coffee`, stream ID `15478930850`, Measurement ID `G-M65RBLPHML`. Currency VND, múi giờ Việt Nam và nhóm ngành thực phẩm/đồ uống đã đúng.
- Đã cập nhật biến `NEXT_PUBLIC_GA_MEASUREMENT_ID` của Vercel project `epic-coffee-roaster` cho preview và production. Không dùng Vercel Web Analytics cho tracking này.
- GA4 đã loại email và 29 khóa query URL nhạy cảm/tìm kiếm; thời hạn lưu dữ liệu sự kiện và người dùng là 14 tháng. Enhanced Measurement đang bật (scroll, outbound click, search, form, video, file download); page view khi đổi history bị tắt để tránh trùng với page view theo route của Next.js. `purchase` đã là key event. Google Signals, User-ID và dữ liệu người dùng do Google Ads vẫn tắt.
- Preview `epic-coffee-roaster-pmylc3t26-uncle-baos-projects.vercel.app` build READY; xác nhận Measurement ID nằm trong client bundle và không có Google tag trong HTML trước đồng ý. Manifest preview không chứa `.env`. Preview đầu tiên có chứa `.env` đã được gỡ; `.vercelignore` hiện loại `.env` và `.env.*` khỏi các lần triển khai tiếp theo.
- GA4 Consent settings hiện cảnh báo không phát hiện tín hiệu đồng ý cho luồng. Cần xác minh lại sau khi production tag nhận sự kiện có đồng ý; hiện chưa có kiểm thử DebugView qua một lượt đồng ý thực tế.
- Chưa phát hành production. Phần gửi purchase phía máy chủ/Measurement Protocol, hoàn tiền, hàng đợi bền vững và kiểm thử end-to-end thanh toán vẫn chưa triển khai. Chỉ cần Measurement Protocol secret khi bắt đầu đợt server.
- Bước tiếp theo: chạy preview qua trình duyệt/DebugView sau khi có consent, rồi phát hành production theo quy trình của dự án. Không cần tạo property hoặc luồng GA4 mới.

## 4. Lộ trình và đầu ra

| Đợt | Công việc | Đầu ra | Ước lượng |
| --- | --- | --- | --- |
| 1A | Xác minh/tạo property và web stream trong tài khoản Google Analytics riêng của người dùng; cấu hình ID, VND, múi giờ Việt Nam; audit runtime và DebugView | Dữ liệu gửi vào property do người dùng sở hữu, không có tag trùng | 0,5–1 ngày |
| 1B | Chuẩn hóa tiền/items, page views, khởi tạo tag, consent, purchase và các bước checkout | Bộ tracking phía trình duyệt đúng hợp đồng, có test | 1–2 ngày |
| 1C | Hoàn thiện sự kiện còn thiếu, key events, dimensions, UTM và báo cáo | Funnel bán lẻ và lead bán sỉ dùng được | 0,5–1 ngày |
| 2 | Gửi purchase/refund phía máy chủ, lưu hàng đợi bền vững và chống trùng | Đơn hợp lệ vẫn được ghi nhận khi khách không mở success page | 2–3 ngày |
| Theo dõi | Đối soát sau 48 giờ và 7 ngày | Báo cáo sai lệch, sửa các điểm mất/trùng event | Theo lịch sau rollout |

Ước lượng 4–7 ngày công, phụ thuộc quyền GA4/Vercel và khả năng kiểm thử thanh toán. Từng đợt phải qua preview trước khi production.

## 5. Danh mục đo lường

| Nhóm | Event | Thời điểm và dữ liệu chính |
| --- | --- | --- |
| Trang | `page_view` | Một lần cho mỗi lượt điều hướng hợp lệ; URL đã lọc dữ liệu nhạy cảm, locale và nhóm trang |
| Danh sách | `view_item_list`, `select_item` | Danh sách được hiển thị và sản phẩm được chọn; ID danh sách ổn định |
| Sản phẩm | `view_item` | Trang chi tiết/quick view được mở; thay lựa chọn biến thể không tự tạo thêm lượt xem |
| Giỏ | `add_to_cart`, `remove_from_cart`, `view_cart` | Đo thay đổi số lượng thực tế, gồm nút tăng/giảm; mở giỏ có sản phẩm |
| Checkout | `begin_checkout`, `add_shipping_info`, `add_payment_info` | Vào checkout, xác nhận bước giao hàng, gửi lựa chọn thanh toán; bao phủ COD mặc định |
| Đơn | `purchase`, `refund` | Đơn website được server xác nhận, hoàn tiền thực tế; transaction ID thống nhất |
| Lead | `generate_lead` | Form contact/wholesale/sample được API chấp nhận; `lead_type` phân loại |
| Tương tác | `newsletter_signup`, `review_submitted`, `contact_click` | Tách đăng ký tin/review khỏi lead bán hàng; click gọi/chat chỉ là tương tác |
| Khuyến mãi | `view_promotion`, `select_promotion` | FREESHIP/modal/banner hiển thị và CTA được bấm; promotion ID ổn định |

Tránh bật key event cho mọi tương tác. Ưu tiên `purchase` và sự kiện lead đủ điều kiện được tạo từ `generate_lead`; không tính newsletter, review và click chat là lead đã gửi. Chỉ đánh dấu key events sau khi payload được kiểm chứng.

Custom dimensions đề xuất: `site_locale`, `page_type`, `lead_type`, `contact_channel`, `payment_type`. Giữ giá trị ít và ổn định; không đăng ký transaction ID, email, mã tra cứu hay chuỗi lỗi làm dimensions. Dùng các trường ecommerce chuẩn cho coupon, promotion và sản phẩm.

## 6. Quy tắc tiền, sản phẩm và xác nhận đơn

- Tất cả giá là số VND. `value` là giá trị hàng sau giảm giá, không gồm ship/thuế; `shipping` và `tax` gửi riêng. Giá và số lượng trong items phải cộng lại khớp `value`; phân bổ giảm giá đơn vào dòng hàng có quy tắc làm tròn rõ ràng.
- Purchase lấy dữ liệu từ đơn/receipt do server xây dựng sau xác nhận, không từ giỏ đang thay đổi hay query string. Receipt dành cho analytics chỉ chứa các trường cần thiết, tách khỏi thông tin khách hàng.
- Giữ quy tắc item ID hiện có (`slug` hoặc `slug-variationId`) nếu không có yêu cầu đổi; đối chiếu với WooCommerce và dùng thống nhất trên cả client/server, bảy ngôn ngữ. Tên sản phẩm báo cáo dùng tên chuẩn ổn định; biến thể gồm pack/grind/roast, bổ sung brand/category/list ID.
- COD: đề xuất ghi nhận purchase khi WooCommerce tạo đơn thành công, kèm `payment_type=cod`. Báo cáo phải ghi rõ đây là đơn đặt thành công, chưa đồng nghĩa đã thu tiền. Đơn hủy được đối soát riêng; chỉ gửi `refund` khi có hoàn tiền thực tế.
- SePay: purchase chỉ dựa trên kết quả IPN hợp lệ và WooCommerce tạo đơn thành công. Trang redirect không xác nhận thanh toán. Chuyển tiền lỗi, thiếu tiền, pending hoặc expired không phát purchase.
- Dùng transaction ID từ WooCommerce thống nhất và cơ chế chống trùng bền vững. Kiểm tra IPN gửi lại, reload, mở tab mới và retry gửi GA4.
- Đợt 1: browser chỉ phát purchase từ xác nhận server đã có; ghi nhớ giao dịch đã phát, không phụ thuộc giỏ còn sản phẩm. Công bố giới hạn mất sự kiện khi khách không quay lại.
- Đợt 2: server là nguồn phát purchase duy nhất; gỡ browser purchase cùng rollout. Lưu bản ghi gửi analytics bền vững, retry có giới hạn, không làm lỗi GA4 ảnh hưởng tạo đơn/IPN. Thiết kế xử lý riêng cửa sổ crash sau tạo đơn và trước lưu bản ghi; không hứa exactly-once chỉ bằng transaction ID.
- Measurement Protocol giữ API secret ở server. Khi khách cho phép analytics, lưu `client_id`, `session_id`, thời điểm và trạng thái consent vào context đơn/pending để nối hành trình; không tự bịa ID khi thiếu hoặc gửi để vượt lựa chọn từ chối. Kiểm tra attribution trong property thử nghiệm. HTTP thành công chưa đủ chứng minh event hợp lệ.

## 7. Consent, URL và attribution

Đề xuất giao diện đồng ý/từ chối analytics bằng bảy ngôn ngữ, cho phép đổi lựa chọn. Lưu lựa chọn cần thiết và đặt consent trước config/event. Chốt Basic hay Advanced Consent Mode trước triển khai; đề xuất Basic cho đợt đầu: chỉ tải/gửi analytics sau đồng ý. Quyền quảng cáo tiếp tục denied khi chưa có nhu cầu Ads. Consent Mode không thay cho giao diện lựa chọn của khách.

Không gửi tên, số điện thoại, email, địa chỉ, nội dung form, delivery note, order key, token hoặc mã tra cứu. Lọc cả `page_location`, `page_referrer`, URL click và tham số tự động; tránh account/order detail có định danh vào GA4. Chỉ giữ query cho chiến dịch trong danh sách cho phép đã kiểm tra; rà soát các event Enhanced Measurement trước khi bật.

Quy ước UTM dùng ổn định `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`; không gắn UTM lên link nội bộ. Kiểm tra việc capture UTM khi điều hướng client và vòng đời lưu attribution. Kiểm tra referral thực tế từ SePay rồi cấu hình unwanted referrals phù hợp; không thêm cross-domain sang cổng thanh toán khi không quản lý tag ở đó.

## 8. Báo cáo và tiêu chí nghiệm thu

Ba báo cáo ban đầu: (1) nguồn truy cập → đơn/doanh thu hàng, (2) xem sản phẩm → thêm giỏ → checkout → purchase theo thiết bị/locale/payment, (3) lead contact/wholesale/sample theo landing page và chiến dịch. FREESHIP cần xem coupon, promotion, phí ship và conversion riêng.

Nghiệm thu bằng Tag Assistant, DebugView, payload network và đơn WooCommerce thử nghiệm:

- Không trùng page view trên bảy locale; first load và hành động nhanh trước khi tag tải không làm mất event đã được phép gửi.
- Không gửi event/storage analytics trái lựa chọn đã chốt; đổi/rút consent hoạt động; không lộ thông tin khách qua URL/referrer/payload.
- Tổng hàng 200.000, giảm 20.000, ship 30.000: GA4 `value=180000`, `shipping=30000`, tổng đơn 210.000; items khớp 180.000. Bao phủ FREESHIP, nhiều dòng/biến thể và làm tròn.
- COD mặc định có payment event và purchase sau tạo đơn; SePay không có purchase trước IPN. Không dùng redirect hoặc tự sửa URL để tạo purchase.
- Reload, tab mới, IPN retry không tạo giao dịch trùng; trường hợp giỏ trống vẫn ghi nhận đúng receipt. Đợt 2 bao phủ khách không quay lại, GA4 timeout và retry bền vững.
- Form API lỗi hoặc chỉ click CTA không tạo lead thành công; newsletter/review không làm tăng lead bán hàng.
- Test tự động tập trung serializer, redaction, consent/queue và purchase/idempotency; chạy lint, TypeScript, build và các kiểm tra checkout liên quan. Cập nhật `agents/web-rag.md` và freshness gate khi sửa source.
- Đối soát riêng các đơn website đủ điều kiện tracking sau 48 giờ/7 ngày. Ghi lý do chênh lệch; không đặt kỳ vọng GA4 khớp 100% mọi đơn WooCommerce.

## 9. Hiệu năng và Vercel

Đã mở lại team Usage dashboard: cửa sổ Sep 7–Oct 7 hiển thị Fluid Active CPU 3h17m/4h (~82%), ISR Writes 154.981/200.000 (~77,5%), Function Invocations 136.099. Đây là số toàn team, không quy toàn bộ cho EPIC. Baseline EPIC riêng trong `../Business/Plans/VERCEL_USAGE_NOTES.md` là snapshot; cần đo lại project và môi trường khi rollout.

Giữ tải script muộn và gửi event trình duyệt trực tiếp đến Google sau consent. Không thêm API Vercel cho từng click/page view, polling analytics hoặc đọc WooCommerce riêng cho tracking. Đợt server chỉ bổ sung gửi ở giao dịch thật, dùng snapshot sẵn có và worker/retry có giới hạn. Không thay cache/freshness sản phẩm và không đưa session/payment vào shared cache. So sánh mobile performance, CPU/request và ISR theo lượng truy cập trước/sau rollout.

## 10. Đầu vào còn cần cho các đợt tiếp theo

Đợt production cần quy trình phát hành sau khi kiểm thử preview qua trình duyệt và DebugView. Đợt 2 cần Measurement Protocol secret server và nơi lưu hàng đợi bền vững. Không đưa giá trị secret vào tài liệu hoặc mã nguồn.

## Tài liệu đối chiếu

- [Google: ecommerce](https://developers.google.com/analytics/devguides/collection/ga4/ecommerce)
- [Google: event parameters và quy tắc value](https://developers.google.com/analytics/devguides/collection/ga4/reference/events)
- [Google: tránh trùng page views trong SPA](https://developers.google.com/analytics/devguides/collection/ga4/measure-spa-gtm)
- [Google: Consent Mode](https://developers.google.com/tag-platform/security/guides/consent)
- [Google: Measurement Protocol](https://developers.google.com/analytics/devguides/collection/protocol/ga4/sending-events)
