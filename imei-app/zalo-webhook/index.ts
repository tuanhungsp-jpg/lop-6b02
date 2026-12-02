// Supabase Edge Function: nhận tin nhắn Zalo gửi tới bot và chuyển cho database xử lý.
// Tạo trong Supabase → Edge Functions → Deploy a new function → Via Editor, đặt tên: zalo-webhook
// Sau khi tạo: vào Settings của function, TẮT "Verify JWT" (Zalo không gửi JWT).
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Zalo webhook OK");
  const secret = req.headers.get("x-bot-api-secret-token") ?? "";
  let body: unknown = {};
  try { body = await req.json(); } catch { /* bỏ qua body lỗi */ }

  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;

  const r = await fetch(`${url}/rest/v1/rpc/zalo_handle_update`, {
    method: "POST", headers, body: JSON.stringify({ p_secret: secret, p_body: body }),
  });
  if (!r.ok) {
    console.error("zalo_handle_update", r.status, await r.text());
    return new Response("error", { status: r.status === 403 || r.status === 401 ? 403 : 500 });
  }
  return new Response("ok");
});
