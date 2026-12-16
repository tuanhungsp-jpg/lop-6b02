// Cấu hình kết nối Supabase.
// Lấy 2 giá trị này trong Supabase: Project Settings → API (hoặc Data API).
// "anon key" là khoá công khai, được phép để ở đây; dữ liệu được bảo vệ bằng đăng nhập + RLS (xem schema.sql).
// TUYỆT ĐỐI không dán "service_role key" vào file này.
window.QTF_CONFIG = {
  url: 'https://srqnztfxeaidhjvlnrjh.supabase.co',
  anonKey: 'PASTE_ANON_KEY_HERE'
};
