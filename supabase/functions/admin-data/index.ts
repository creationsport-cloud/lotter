const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function serviceHeaders(prefer?: string) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function readAdmin(userId: string) {
  const headers = serviceHeaders();
  const [membersResponse, betsResponse, drawsResponse, requestsResponse, bankResponse] = await Promise.all([
    fetch(`${projectUrl}/rest/v1/profiles?select=id,username,display_name,real_name,phone,bank_name,bank_account_name,bank_account_number,created_at,demo_balance&order=created_at.desc&limit=1000`, { headers }),
    fetch(`${projectUrl}/rest/v1/demo_bets?select=id,user_id,market,bet_type,number,amount,status,created_at&order=created_at.desc&limit=1000`, { headers }),
    fetch(`${projectUrl}/rest/v1/demo_draws?select=id,market,draw_name,draw_date,closes_at,status,result_three,result_two,result_full,created_at&deleted_at=is.null&order=draw_date.desc&limit=500`, { headers }),
    fetch(`${projectUrl}/rest/v1/demo_credit_requests?select=id,user_id,request_type,amount,status,transfer_time,proof_path,created_at,reviewed_at&order=created_at.desc&limit=500`, { headers }),
    fetch(`${projectUrl}/rest/v1/deposit_bank_settings?select=id,bank_name,account_name,account_number,enabled,updated_at&id=eq.1`, { headers }),
  ]);
  if (![membersResponse, betsResponse, drawsResponse, requestsResponse, bankResponse].every((response) => response.ok)) {
    return json({ error: "อ่านข้อมูลหลังบ้านไม่สำเร็จ" }, 500);
  }
  const [members, bets, draws, creditRequests, bankRows] = await Promise.all([
    membersResponse.json(), betsResponse.json(), drawsResponse.json(), requestsResponse.json(), bankResponse.json(),
  ]);
  await Promise.all(creditRequests.map(async (creditRequest: Record<string, unknown>) => {
    if (creditRequest.request_type !== "deposit" || typeof creditRequest.proof_path !== "string") return;
    const response = await fetch(`${projectUrl}/storage/v1/object/sign/deposit-proofs/${creditRequest.proof_path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ expiresIn: 600 }),
    });
    if (!response.ok) return;
    const signed = await response.json().catch(() => ({}));
    if (typeof signed.signedURL === "string") creditRequest.proof_url = signed.signedURL.startsWith("http") ? signed.signedURL : `${projectUrl}/storage/v1${signed.signedURL}`;
  }));
  return json({ members, bets, draws, creditRequests, bankSettings: bankRows[0] ?? null, adminId: userId });
}

async function saveDraw(body: Record<string, unknown>) {
  const id = typeof body.id === "string" ? body.id : "";
  const market = String(body.market ?? "").trim();
  const drawName = String(body.draw_name ?? "").trim();
  const drawDate = String(body.draw_date ?? "");
  const closesAt = body.closes_at ? String(body.closes_at) : null;
  const status = String(body.status ?? "open");
  const resultThree = body.result_three ? String(body.result_three) : null;
  const resultTwo = body.result_two ? String(body.result_two) : null;
  const resultFull = body.result_full ? String(body.result_full) : null;
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "รหัสงวดไม่ถูกต้อง" }, 400);
  if (market.length < 2 || market.length > 60 || /[\u0000-\u001f\u007f]/.test(market)) {
    return json({ error: "ชื่อหวยต้องมี 2–60 ตัวอักษรและไม่มีอักขระควบคุม" }, 400);
  }
  if (drawName.length < 2 || drawName.length > 100) return json({ error: "ชื่องวดต้องมี 2–100 ตัวอักษร" }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(drawDate) || Number.isNaN(Date.parse(`${drawDate}T00:00:00Z`))) {
    return json({ error: "วันที่งวดไม่ถูกต้อง" }, 400);
  }
  if (!["open", "closed", "resulted"].includes(status)) return json({ error: "สถานะงวดไม่ถูกต้อง" }, 400);
  if (resultThree && !/^\d{3}$/.test(resultThree)) return json({ error: "ผลสามตัวต้องเป็นตัวเลข 3 หลัก" }, 400);
  if (resultTwo && !/^\d{2}$/.test(resultTwo)) return json({ error: "ผลสองตัวต้องเป็นตัวเลข 2 หลัก" }, 400);
  if (resultFull && !/^\d{6}$/.test(resultFull)) return json({ error: "ผลเลขชุดต้องเป็นตัวเลข 6 หลัก" }, 400);
  if (status === "resulted" && !resultThree && !resultTwo && !resultFull) {
    return json({ error: "กรุณากรอกผลรางวัลอย่างน้อยหนึ่งประเภทก่อนปิดผล" }, 400);
  }
  const values = {
    market, draw_name: drawName, draw_date: drawDate, closes_at: closesAt,
    status, result_three: resultThree, result_two: resultTwo, result_full: resultFull,
  };
  const url = id
    ? `${projectUrl}/rest/v1/demo_draws?id=eq.${encodeURIComponent(id)}`
    : `${projectUrl}/rest/v1/demo_draws`;
  const response = await fetch(url, {
    method: id ? "PATCH" : "POST",
    headers: serviceHeaders("return=representation"),
    body: JSON.stringify(values),
  });
  const result = await response.json().catch(() => []);
  if (!response.ok || (id && !Array.isArray(result))) return json({ error: "บันทึกงวดหวยไม่สำเร็จ" }, 500);
  if (id && result.length === 0) return json({ error: "ไม่พบงวดหวยที่ต้องการแก้ไข" }, 404);
  return json({ draw: Array.isArray(result) ? result[0] : result });
}

async function deleteDraw(body: Record<string, unknown>) {
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "รหัสงวดไม่ถูกต้อง" }, 400);
  const response = await fetch(
    `${projectUrl}/rest/v1/demo_draws?id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,market,draw_name`,
    {
      method: "PATCH",
      headers: serviceHeaders("return=representation"),
      body: JSON.stringify({ status: "closed", deleted_at: new Date().toISOString() }),
    },
  );
  const rows = await response.json().catch(() => []);
  if (!response.ok) return json({ error: "ลบงวดหวยไม่สำเร็จ" }, 500);
  if (!Array.isArray(rows) || rows.length === 0) return json({ error: "ไม่พบงวดหวย หรือถูกลบไปแล้ว" }, 404);
  return json({ draw: rows[0] });
}

async function saveBankSettings(body: Record<string, unknown>, adminId: string) {
  const bankName = String(body.bank_name ?? "").trim();
  const accountName = String(body.account_name ?? "").trim();
  const accountNumber = String(body.account_number ?? "").replace(/[\s-]/g, "");
  const enabled = body.enabled !== false;
  if (bankName.length < 2 || bankName.length > 80) return json({ error: "ชื่อธนาคารต้องมี 2–80 ตัวอักษร" }, 400);
  if (accountName.length < 2 || accountName.length > 120) return json({ error: "ชื่อบัญชีต้องมี 2–120 ตัวอักษร" }, 400);
  if (!/^\d{6,34}$/.test(accountNumber)) return json({ error: "เลขบัญชีต้องเป็นตัวเลข 6–34 หลัก" }, 400);
  const response = await fetch(`${projectUrl}/rest/v1/deposit_bank_settings?id=eq.1&select=id,bank_name,account_name,account_number,enabled,updated_at`, {
    method: "PATCH",
    headers: serviceHeaders("return=representation"),
    body: JSON.stringify({ bank_name: bankName, account_name: accountName, account_number: accountNumber, enabled, updated_at: new Date().toISOString(), updated_by: adminId }),
  });
  const rows = await response.json().catch(() => []);
  if (!response.ok || !Array.isArray(rows) || rows.length === 0) return json({ error: "บันทึกบัญชีรับโอนไม่สำเร็จ" }, 500);
  return json({ bankSettings: rows[0] });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!["GET", "POST"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
  const authorization = request.headers.get("authorization");
  if (!authorization) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);

  const authResponse = await fetch(`${projectUrl}/auth/v1/user`, {
    headers: { apikey: publicKey, Authorization: authorization },
  });
  if (!authResponse.ok) return json({ error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
  const user = await authResponse.json();
  if (user.app_metadata?.role !== "admin") return json({ error: "บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล" }, 403);

  if (request.method === "GET") return await readAdmin(user.id);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "ข้อมูลคำขอไม่ถูกต้อง" }, 400);

  if (body.action === "set_member_credit") {
    const memberId = String(body.member_id ?? "");
    const amount = Number(body.demo_balance);
    if (!/^[0-9a-f-]{36}$/i.test(memberId) || !Number.isFinite(amount) || amount < 0 || amount > 10_000_000) {
      return json({ error: "ข้อมูลเครดิตทดลองไม่ถูกต้อง" }, 400);
    }
    const response = await fetch(`${projectUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(memberId)}&select=id,username,display_name,demo_balance`, {
      method: "PATCH",
      headers: serviceHeaders("return=representation"),
      body: JSON.stringify({ demo_balance: amount }),
    });
    const rows = await response.json().catch(() => []);
    if (!response.ok) return json({ error: "ปรับเครดิตทดลองไม่สำเร็จ" }, 500);
    if (!rows.length) return json({ error: "ไม่พบสมาชิกที่ต้องการแก้ไข" }, 404);
    return json({ member: rows[0] });
  }

  if (body.action === "update_member_profile") {
    const memberId = String(body.member_id ?? "");
    const displayName = String(body.display_name ?? "").trim();
    const realName = String(body.real_name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const bankName = String(body.bank_name ?? "").trim();
    const bankAccountName = String(body.bank_account_name ?? "").trim();
    const bankAccountNumber = String(body.bank_account_number ?? "").replace(/[\s-]/g, "");
    const amount = Number(body.demo_balance);
    if (!/^[0-9a-f-]{36}$/i.test(memberId)) return json({ error: "รหัสสมาชิกไม่ถูกต้อง" }, 400);
    if (displayName.length < 1 || displayName.length > 80) return json({ error: "ชื่อที่แสดงต้องมี 1–80 ตัวอักษร" }, 400);
    if (realName.length > 120 || bankName.length > 120 || bankAccountName.length > 120) return json({ error: "ข้อมูลชื่อหรือธนาคารยาวเกินกำหนด" }, 400);
    if (phone && (!/^[+0-9() .-]{7,32}$/.test(phone) || phone.length > 32)) return json({ error: "รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง" }, 400);
    if (bankAccountNumber && !/^\d{6,34}$/.test(bankAccountNumber)) return json({ error: "เลขบัญชีต้องเป็นตัวเลข 6–34 หลัก" }, 400);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return json({ error: "เครดิตทดลองต้องอยู่ระหว่าง 0 ถึง 10,000,000" }, 400);
    const values = {
      display_name: displayName,
      real_name: realName || null,
      phone: phone || null,
      bank_name: bankName || null,
      bank_account_name: bankAccountName || null,
      bank_account_number: bankAccountNumber || null,
      demo_balance: amount,
    };
    const response = await fetch(`${projectUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(memberId)}&select=id,username,display_name,real_name,phone,bank_name,bank_account_name,bank_account_number,demo_balance`, {
      method: "PATCH",
      headers: serviceHeaders("return=representation"),
      body: JSON.stringify(values),
    });
    const rows = await response.json().catch(() => []);
    if (!response.ok) return json({ error: "บันทึกข้อมูลสมาชิกไม่สำเร็จ" }, 500);
    if (!rows.length) return json({ error: "ไม่พบสมาชิกที่ต้องการแก้ไข" }, 404);
    return json({ member: rows[0] });
  }

  if (body.action === "save_draw") return await saveDraw(body);
  if (body.action === "delete_draw") return await deleteDraw(body);
  if (body.action === "save_bank_settings") return await saveBankSettings(body, user.id);

  if (body.action === "review_credit_request") {
    const requestId = String(body.request_id ?? "");
    const decision = String(body.decision ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(requestId) || !["approved", "rejected"].includes(decision)) {
      return json({ error: "ข้อมูลการตรวจสอบไม่ถูกต้อง" }, 400);
    }
    const response = await fetch(`${projectUrl}/rest/v1/rpc/admin_review_demo_credit_request`, {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ p_request_id: requestId, p_decision: decision, p_admin_id: user.id }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) return json({ error: result.message ?? result.error ?? "ตรวจคำขอไม่สำเร็จ หรือมีผู้ตรวจไปแล้ว" }, 409);
    return json({ result });
  }

  return json({ error: "ไม่รู้จักคำสั่งนี้" }, 400);
});


