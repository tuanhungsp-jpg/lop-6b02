# App theo dõi chấm IMEI — Hướng dẫn

## Cách app vận hành

1. **Quản lý (admin)** tải file Excel/CSV phân công lên: mỗi dòng gồm IMEI, Sale, Ngày chấm, Shop (thêm Model, Ghi chú nếu có).
2. App tự nhận tên cột (có dấu hay không dấu đều được, ví dụ: `Số IMEI`, `Mã NV`, `Tên nhân viên`, `Ngày`, `Cửa hàng`). Anh xem trước, chỉnh cột nếu nhận sai, rồi bấm **Nhập**.
3. Sale chưa có tài khoản sẽ được **tạo tự động**: tên đăng nhập lấy từ cột *Mã sale* (nếu không có thì lấy *Tên sale* bỏ dấu, ví dụ `Lê Văn Cường` → `le.van.cuong`). Mật khẩu là mật khẩu mặc định anh nhập lúc tải file.
4. **Sale đăng nhập** sẽ thấy IMEI của mình, nhóm theo **ngày → shop**:
   - **Quá hạn** (đỏ): ngày phân công đã qua mà chưa chấm.
   - **Hôm nay** (cam): cần chấm trong ngày.
   - **Sắp tới** (xanh): lịch các ngày sau, chưa cần nhắc.
   - **Đã chấm** (xanh lá): đã tích, app không nhắc nữa.
5. Sale tích vào ô vuông cạnh IMEI khi đã chấm xong (hoặc bấm **Chấm cả shop**). Tích nhầm thì bấm **Hoàn tác**. Nút **Sao chép** để copy IMEI dán sang hệ thống chấm.
6. **Nhắc chấm**: còn IMEI quá hạn hoặc cần chấm hôm nay thì
   - vào app sẽ thấy ngay dòng cảnh báo đỏ/cam,
   - số IMEI chưa chấm hiện trên tab trình duyệt và trên icon app (nếu đã cài ra màn hình chính),
   - sale bấm **Bật nhắc** thì điện thoại hiện thông báo, nhắc lại sau mỗi 2 giờ (đổi trong `config.js`) khi app đang mở hoặc chạy nền.
7. **Quản lý** xem tab **Tổng quan**: tiến độ từng sale, số quá hạn, tiến độ từng ngày. Tab **Danh sách IMEI** để lọc, đánh dấu hộ, xoá, và **Xuất Excel** báo cáo.

## Dùng thử ngay (chưa cần cài gì)

Mở `index.html` qua web. Khi `config.js` còn trống, app chạy **chế độ dùng thử**, dữ liệu chỉ lưu trên trình duyệt đang mở:
- Quản lý: `admin` / `admin123`
- Sale: `sale01` / `123456`, `sale02` / `123456`

## Đưa vào dùng thật (miễn phí, khoảng 10 phút)

1. Vào https://supabase.com → tạo project mới (chọn vùng Singapore cho nhanh).
2. Mở **SQL Editor** → dán toàn bộ nội dung file `supabase.sql` → **Run**.
3. Vào **Project Settings → API**, copy **Project URL** và **anon public key** dán vào `config.js`:
   ```js
   supabaseUrl: "https://xxxx.supabase.co",
   supabaseAnonKey: "eyJ...",
   ```
   ⚠️ Chỉ dùng *anon public key*, **không** dùng *service_role key*.
4. Đẩy thư mục `imei-app` lên GitHub. Vercel tự cập nhật, app chạy ở `https://oppobnls.vercel.app` (project Vercel riêng, Root Directory = `imei-app`).
5. Đăng nhập `admin` / `admin123` → **đổi mật khẩu ngay** (menu ☰ → Đổi mật khẩu).
6. Gửi đường link cho sale. Trên điện thoại, sale mở link bằng Chrome/Safari → **Thêm vào màn hình chính** để dùng như một app, rồi bấm **Bật nhắc**.

## Nhắc chấm qua Zalo lúc 9h sáng

Mỗi sáng 9h, bot Zalo tự gửi cho từng sale còn IMEI chưa chấm (quá hạn và hôm nay), liệt kê theo ngày, shop và IMEI. Sale đã chấm đủ thì **không** nhận tin. Tài khoản quản lý đã liên kết Zalo nhận **báo cáo tiến độ cả đội**.

**Cài một lần (anh làm, khoảng 10 phút, sau khi đã cài Supabase ở trên):**

1. **Lấy token bot**: Zalo Bot Manager → bot "Bot TRẦN TUẤN HƯNG" → *Thiết lập chung* → copy **Token**. ⚠️ Token như mật khẩu của bot: **không gửi qua chat cho ai**, chỉ dán vào Supabase ở bước 3.
2. **Tạo Edge Function**: Supabase → *Edge Functions* → *Deploy a new function* → *Via Editor* → đặt tên **`zalo-webhook`** → xoá code mẫu, dán toàn bộ nội dung file `zalo-webhook/index.ts` → *Deploy*. Sau đó vào *Details/Settings* của function, **tắt "Verify JWT"** (Enforce JWT verification) → Save.
3. **Chạy file `zalo-setup.sql`** trong SQL Editor, lần lượt từng bước (bôi đen đoạn của bước đó rồi bấm Run):
   - Bước 1: dán token vào chỗ `DÁN_TOKEN_VÀO_ĐÂY`
   - Bước 2: tạo mã bí mật webhook (không cần sửa)
   - Bước 3: sửa link app thật của anh
   - Bước 4: sửa `XXXX` thành mã project Supabase. Chạy lệnh xem kết quả: thấy `status_code` = 200 là Zalo đã nhận.
   - Bước 5: hẹn giờ 9h sáng hằng ngày
4. Dán **Deeplink** của bot (Zalo Bot Manager → Thông tin → Chia sẻ → Deeplink) vào `zaloBotLink` trong `config.js`.

**Mỗi sale liên kết một lần:**

1. Mở app → menu ☰ → **Nhận nhắc qua Zalo** (hoặc bấm **Liên kết** ở dòng gợi ý màu cam).
2. Bấm **Mở bot trên Zalo** → gửi **mã 6 số** hiện trên app cho bot.
3. Bot trả lời "✅ Đã liên kết" là xong. Tab **Tài khoản** của quản lý hiện cột Zalo để anh biết ai đã liên kết.

Lệnh nhắn cho bot: `imei` (xem ngay danh sách cần chấm, quản lý nhận báo cáo cả đội), `huỷ` (ngừng nhận nhắc).

Thử gửi ngay, không cần đợi 9h: chạy `select public.zalo_send_reminders();` trong SQL Editor.

Gói miễn phí của Zalo Bot có giới hạn số người dùng và số tin mỗi tháng (theo một nguồn cộng đồng là khoảng 50 người mỗi bot, 3.000 tin mỗi tháng). Anh xem đúng con số trong Zalo Bot Manager. Mỗi người chỉ nhận 1 tin/ngày nên vẫn trong giới hạn.

## Mẫu file phân công

Tab **Nhập file** có nút **Tải file mẫu**. Ví dụ:

| Ngày chấm | Mã sale | Tên sale | Shop | IMEI | Model | Ghi chú |
|---|---|---|---|---|---|---|
| 02/12/2026 | sale01 | Nguyễn Văn An | TGDĐ Lạng Sơn | 861234567890123 | OPPO A3 | |

- Ngày nhận các dạng `02/12/2026`, `2026-12-02` hoặc ô ngày của Excel.
- Nếu file không có cột ngày, chọn **Ngày chấm mặc định** khi nhập.
- Cùng IMEI + cùng ngày tải lại lần nữa thì **cập nhật** Sale/Shop, **giữ nguyên** trạng thái đã chấm.

## Lưu ý

- Thông báo trên điện thoại (nút "Bật thông báo trên máy") chỉ chạy khi app đang mở hoặc chạy nền. Nhắc qua Zalo thì chạy cả khi sale đã tắt app.
- Mật khẩu được mã hoá (bcrypt) trong cơ sở dữ liệu. Mọi thao tác đều qua hàm có kiểm tra quyền: sale chỉ thấy và chấm được IMEI của chính mình.
