# Quang Trung Foods – Quản lý đặt hàng

Ứng dụng web nội bộ cho 2 cửa hàng **Quang Trung Foods** và **Bảo Tín Foods** (sau khi đăng nhập chọn cửa hàng, dữ liệu mỗi cửa hàng lưu riêng), gồm các tab: **Đặt hàng hôm nay** (nạp file KiotViet, tổng hợp theo nhà cung cấp), **Lịch sử**, **Đơn theo trường** (mã cân), **Chấm công Ship** và **Danh bạ nhà cung cấp**.

- Giao diện: một trang tĩnh (`index.html`), chạy trên **Vercel**.
- Dữ liệu và đăng nhập: **Supabase** (bảng `kv`, cập nhật trực tiếp giữa các máy).

## Các file

| File | Dùng để |
|---|---|
| `index.html` | Toàn bộ ứng dụng |
| `config.js` | Địa chỉ Supabase và anon key |
| `schema.sql` | Tạo bảng và quyền trong Supabase (chạy 1 lần) |
| `phan-quyen.sql` | Phân quyền: mỗi tài khoản chỉ thấy cửa hàng được cấp (chạy sau schema.sql) |

## Bước 1: Cài Supabase

1. Vào https://supabase.com/dashboard, mở dự án (hoặc tạo dự án mới, chọn vùng Singapore cho nhanh).
2. Vào **SQL Editor**, bấm **New query**, dán toàn bộ nội dung `schema.sql` rồi bấm **Run**.
3. **Tắt đăng ký tự do (bắt buộc):** vào **Authentication → Sign In / Providers**, tắt **Allow new users to sign up**. Nếu không tắt, người lạ có thể tự tạo tài khoản rồi xem được dữ liệu.
4. Tạo tài khoản cho từng người: vào **Authentication → Users → Add user → Create new user**, nhập email và mật khẩu, tick **Auto Confirm User**.
5. Vào **Project Settings → API Keys**, sao chép khoá **anon / public** (có thể ghi là *publishable*).

## Bước 2: Điền `config.js`

```js
window.QTF_CONFIG = {
  url: 'https://<mã-dự-án>.supabase.co',
  anonKey: '<dán anon key vào đây>'
};
```

Chỉ dán **anon key**. Tuyệt đối không dán **service_role key** vào file này.

## Bước 3: Đưa lên Vercel

1. Vào https://vercel.com, đăng nhập bằng GitHub.
2. Bấm **Add New → Project**, chọn kho `lop-6b02`.
3. **Root Directory**: chọn `quang-trung-foods`. **Framework Preset**: `Other`. Không cần lệnh build.
4. Bấm **Deploy**. Vercel sẽ cấp một đường link dạng `https://....vercel.app`.

Sau này mỗi lần sửa code và đẩy lên GitHub, Vercel sẽ tự cập nhật trang.

## Định dạng file

**File KiotViet** (.xlsx, .xls, .csv): ứng dụng tự nhận các cột *Tên hàng*, *Số lượng*, *ĐVT*, *Tên khách hàng* (trường) và *Mã hàng*. Nếu không nhận ra, ứng dụng sẽ hiện hộp thoại để chọn cột bằng tay.

**File Ship & tuyến**: cần có các cột *Tên ship*, *Tuyến* (hoặc *Trường*) và *Giá*.

## Quản trị tài khoản (trong web)

Làm 1 lần:
1. Supabase → SQL Editor: chạy nguyên văn file `phan-quyen.sql`.
2. Supabase → Project Settings → API Keys → Secret keys: sao chép khoá `sb_secret_...` (không gửi cho ai).
3. Vercel → dự án foods → Settings → Environment Variables, thêm:
   - `SUPABASE_SECRET_KEY` = khoá vừa sao chép
   - `ADMIN_EMAILS` = email quản trị (nhiều email cách nhau dấu phẩy)
   rồi Redeploy.

Sau đó đăng nhập bằng email quản trị → nút **Quản trị tài khoản**: tạo nhân viên, tick cửa hàng được vào, đổi mật khẩu, xoá tài khoản.
