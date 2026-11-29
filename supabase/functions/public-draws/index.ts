const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  await fetch(`${projectUrl}/rest/v1/rpc/sync_automatic_draws`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  }).catch(() => null);
  const response = await fetch(
    `${projectUrl}/rest/v1/demo_draws?select=id,market,draw_name,draw_date,opens_at,closes_at,status,result_three,result_two,result_full&deleted_at=is.null&order=draw_date.asc&limit=500`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
  );
  if (!response.ok) {
    return new Response(JSON.stringify({ error: "โหลดข้อมูลงวดไม่สำเร็จ" }), {
      status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const rows = await response.json();
  const serverTime = new Date().toISOString();
  const payload = {
    server_time: serverTime,
    configured: rows.length > 0,
    draws: rows.filter((draw: { status: string; opens_at: string | null; closes_at: string | null }) =>
      draw.status === "open"
      && (!draw.opens_at || Date.parse(draw.opens_at) <= Date.now())
      && (!draw.closes_at || Date.parse(draw.closes_at) > Date.now()))
      .map((draw: Record<string, unknown>) => ({
        id: draw.id, market: draw.market, draw_name: draw.draw_name,
        draw_date: draw.draw_date, opens_at: draw.opens_at,
        closes_at: draw.closes_at, status: draw.status,
      })),
    results: rows.filter((draw: { status: string }) => draw.status === "resulted")
      .map((draw: Record<string, unknown>) => ({
        market: draw.market, draw_name: draw.draw_name,
        result_three: draw.result_three, result_two: draw.result_two, result_full: draw.result_full,
      })),
  };
  return new Response(JSON.stringify(payload), {
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" },
  });
});


