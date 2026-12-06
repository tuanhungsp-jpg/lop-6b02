// Điền 2 giá trị lấy ở Supabase → Project Settings → API.
// Để trống = chế độ DÙNG THỬ (dữ liệu chỉ lưu trên trình duyệt đang mở).
// Dùng "Publishable key" (sb_publishable_...) hoặc "anon public key". TUYỆT ĐỐI KHÔNG dùng "Secret key" / "service_role key".
window.IMEI_CONFIG = {
  supabaseUrl: "https://srqnztfxeaidhjvlnrjh.supabase.co",
  supabaseAnonKey: "sb_publishable_ouAlKIwzn40sjU4Njlu96Q_k5Emlqdg",
  deadlineDays: 6,          // hạn chấm: trong N ngày kể từ ngày sau ngày active
  maxPerChannel: 4,         // 1 sale tối đa N máy cùng 1 kênh trong 1 ngày (quá thì web cảnh báo)
  zaloBotLink: "",          // Deeplink của Zalo Bot (Zalo Bot Manager → Thông tin → Chia sẻ → Deeplink)
  remindEveryMinutes: 120   // nhắc lại sau bao nhiêu phút nếu còn IMEI chưa chấm (khi app đang mở)
};
