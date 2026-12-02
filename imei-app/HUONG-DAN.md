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
4. Đẩy thư mục `imei-app` lên GitHub. Vercel tự cập nhật, app sẽ chạy ở `https://<tên-miền>/imei-app/`.
5. Đăng nhập `admin` / `admin123` → **đổi mật khẩu ngay** (menu ☰ → Đổi mật khẩu).
6. Gửi đường link cho sale. Trên điện thoại, sale mở link bằng Chrome/Safari → **Thêm vào màn hình chính** để dùng như một app, rồi bấm **Bật nhắc**.

## Mẫu file phân công

Tab **Nhập file** có nút **Tải file mẫu**. Ví dụ:

| Ngày chấm | Mã sale | Tên sale | Shop | IMEI | Model | Ghi chú |
|---|---|---|---|---|---|---|
| 02/12/2026 | sale01 | Nguyễn Văn An | TGDĐ Lạng Sơn | 861234567890123 | OPPO A3 | |

- Ngày nhận các dạng `02/12/2026`, `2026-12-02` hoặc ô ngày của Excel.
- Nếu file không có cột ngày, chọn **Ngày chấm mặc định** khi nhập.
- Cùng IMEI + cùng ngày tải lại lần nữa thì **cập nhật** Sale/Shop, **giữ nguyên** trạng thái đã chấm.

## Lưu ý

- Thông báo hệ thống trên điện thoại hoạt động khi app đang mở hoặc chạy nền. Muốn nhắc cả khi sale đã tắt hẳn app (gửi qua Zalo/Telegram hoặc Web Push) thì cần thêm máy chủ gửi tin theo giờ. Đây là bước nâng cấp sau.
- Mật khẩu được mã hoá (bcrypt) trong cơ sở dữ liệu. Mọi thao tác đều qua hàm có kiểm tra quyền: sale chỉ thấy và chấm được IMEI của chính mình.
