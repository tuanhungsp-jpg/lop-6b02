// Supabase Edge Function "zalo-webhook": nhận tin nhắn Zalo gửi tới bot và chuyển cho database xử lý.
// Tạo trong Supabase → Edge Functions → Deploy a new function → Via Editor, đặt tên: zalo-webhook
// Sau khi tạo: vào Details của function, TẮT "Verify JWT" (Zalo không gửi JWT).

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "https://srqnztfxeaidhjvlnrjh.supabase.co";
// Khoá công khai (giống khoá trong config.js của web). Mã bí mật webhook được kiểm tra trong database.
const PUBLIC_KEY = "sb_publishable_ouAlKIwzn40sjU4Njlu96Q_k5Emlqdg";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Zalo webhook OK");
  const secret = req.headers.get("x-bot-api-secret-token") ?? "";
  let body: unknown = {};
  try { body = await req.json(); } catch { /* bỏ qua body lỗi */ }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/zalo_handle_update`, {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: secret, p_body: body }),
  });
  if (!r.ok) {
    console.error("zalo_handle_update", r.status, await r.text());
    return new Response("error", { status: r.status === 401 || r.status === 403 ? 403 : 500 });
  }
  return new Response("ok");
});
