import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function serviceKey() {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) { try { return JSON.parse(raw).default as string; } catch {} }
  return "";
}
function cleanPhone(value: unknown) {
  let phone = String(value ?? "").replace(/[^0-9]/g, "");
  if (phone.startsWith("0")) phone = "254" + phone.slice(1);
  if (phone.startsWith("7") || phone.startsWith("1")) phone = "254" + phone;
  if (!/^254[17][0-9]{8}$/.test(phone)) throw new Error("Geli lambar M-Pesa Kenya oo sax ah.");
  return phone;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  let requestId: string | null = null;
  let admin: ReturnType<typeof createClient> | null = null;
  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
    const key = serviceKey();
    const apiKey = Deno.env.get("CYZORA_API_KEY") ?? "";
    if (!url || !anon || !key || !apiKey.startsWith("sk_live_")) {
      return reply({ error: "Cyzora LIVE payout configuration is incomplete." }, 503);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return reply({ error: "Please sign in first." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) return reply({ error: "Invalid login session." }, 401);

    // Only an authenticated IMSIYA administrator may approve and send a payout.
    const { data: isAdmin, error: roleError } = await userClient.rpc("is_imsiya_admin");
    if (roleError) throw roleError;
    if (isAdmin !== true) return reply({ error: "Only IMSIYA administrators can approve seller payouts." }, 403);

    const body = await req.json();
    requestId = String(body?.request_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return reply({ error: "A valid payout request ID is required." }, 400);

    admin = createClient(url, key);
    const { data: row, error: readError } = await admin.from("payout_requests")
      .select("id,seller_id,amount,status,payout_method,payout_account,cyzora_payout_id,cyzora_idempotency_key")
      .eq("id", requestId).maybeSingle();
    if (readError) throw readError;
    if (!row) return reply({ error: "Payout request not found." }, 404);
    if (row.status === "paid") return reply({ success: true, status: "paid", payout_id: row.cyzora_payout_id });
    if (row.status === "rejected" || row.status === "cancelled") return reply({ error: "This payout request is already closed." }, 409);
    if (row.status === "processing") {
      return reply({ success: true, status: "processing", payout_id: row.cyzora_payout_id, message: "This payout has already been approved or submitted. Check its status; do not create another request." }, 202);
    }
    if (row.status !== "pending") return reply({ error: "Only pending payout requests can be approved." }, 409);
    if (row.payout_method !== "mpesa") return reply({ error: "Only M-Pesa payouts are supported." }, 400);

    const amountKes = Number(row.amount);
    if (!Number.isSafeInteger(amountKes) || amountKes < 30) return reply({ error: "Payout minimum is KES 30 and amount must be a whole shilling." }, 400);
    const phone = cleanPhone(row.payout_account);
    const { data: payoutChannel, error: channelError } = await admin
      .from("seller_payout_channels")
      .select("phone,cyzora_channel_id,status")
      .eq("seller_id", row.seller_id)
      .maybeSingle();
    if (channelError) throw channelError;
    if (!payoutChannel || payoutChannel.status !== "verified" || !payoutChannel.cyzora_channel_id) {
      throw new Error("Your M-Pesa payout number has not yet been verified by IMSIYA. Please contact support.");
    }
    if (cleanPhone(payoutChannel.phone) !== phone) {
      throw new Error("Your verified Cyzora payout channel does not match your saved M-Pesa number. Please contact IMSIYA support.");
    }
    const channelId = String(payoutChannel.cyzora_channel_id);
    const idem = row.cyzora_idempotency_key || ("imsiya-payout-" + row.id);

    if (row.cyzora_payout_id && row.status === "processing") {
      return reply({ success: true, status: "processing", payout_id: row.cyzora_payout_id, message: "Payout is already being processed." });
    }

    const { data: claimed, error: claimError } = await admin.from("payout_requests")
      .update({ status: "processing", cyzora_idempotency_key: idem, admin_note: "Approved by IMSIYA admin; submitted to Cyzora." })
      .eq("id", row.id).eq("status", "pending")
      .select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return reply({ error: "This payout request is already being processed. Refresh your wallet." }, 409);

    const walletRes = await fetch("https://api.cyzora.co.ke/api/v1/wallets", {
      headers: { "X-API-Key": apiKey, "Accept": "application/json" },
    });
    const walletRaw = await walletRes.text();
    let wallets: any = {};
    try { wallets = JSON.parse(walletRaw); } catch {}
    if (!walletRes.ok) throw new Error(wallets?.error?.message || wallets?.message || "Could not check Cyzora wallet balance.");

    const wallet = wallets.api_payout_wallet === "payouts" ? "payouts" : "collections";
    const availableCents = Number(wallets[wallet]);
    if (!Number.isSafeInteger(availableCents)) throw new Error("Cyzora returned an invalid payout wallet balance.");

    const amountCents = amountKes * 100;
    const previewRes = await fetch(
      "https://api.cyzora.co.ke/api/v1/payouts/fee-preview?amount=" + amountCents + "&wallet=" + wallet + "&destination=mobile",
      { headers: { "X-API-Key": apiKey, "Accept": "application/json" } },
    );
    const previewRaw = await previewRes.text();
    let preview: any = {};
    try { preview = JSON.parse(previewRaw); } catch {}
    if (!previewRes.ok) throw new Error(preview?.error?.message || preview?.message || "Could not calculate the M-Pesa payout fee.");
    const feeCents = Number(preview.fee);
    if (!Number.isSafeInteger(feeCents) || feeCents < 0) throw new Error("Cyzora returned an invalid payout fee.");
    if (availableCents < amountCents + feeCents) throw new Error("Cyzora balance is not enough to cover this payout and its fee.");

    const payoutRes = await fetch("https://api.cyzora.co.ke/api/v1/payouts", {
      method: "POST",
      headers: {
        "X-API-Key": apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": idem,
      },
      body: JSON.stringify({
        amount: amountCents,
        wallet,
        channel_id: channelId,
      }),
    });
    const payoutRaw = await payoutRes.text();
    let result: any = {};
    try { result = JSON.parse(payoutRaw); } catch {}
    if (!payoutRes.ok) {
      const status = payoutRes.status;
      const message = result?.error?.message || result?.message || "Cyzora rejected this payout.";
      if (status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)) {
        await admin.from("payout_requests").update({
          status: "rejected", processed_at: new Date().toISOString(), payout_fee: feeCents / 100,
          payout_wallet: wallet, admin_note: "Cyzora rejected payout: " + String(message).slice(0, 300),
        }).eq("id", row.id).eq("status", "processing");
        return reply({ error: message, status: "rejected" }, 400);
      }
      console.error("Cyzora payout response is ambiguous", status, result);
      return reply({ error: "Cyzora is still checking this payout. Do not submit another request; refresh your wallet shortly.", status: "processing" }, 202);
    }

    const payout = result.payout ?? result;
    const payoutId = String(payout.id ?? payout.payout_id ?? "");
    const payoutStatus = String(payout.status ?? "");
    if (!payoutId || !["processing", "paid"].includes(payoutStatus)) {
      console.error("Unexpected Cyzora payout response", result);
      return reply({ error: "Cyzora received the request but returned an unclear status. The same request is protected against duplicate payment.", status: "processing" }, 202);
    }

    const { error: saveError } = await admin.from("payout_requests").update({
      status: "processing",
      cyzora_payout_id: payoutId,
      cyzora_idempotency_key: idem,
      payout_fee: Number.isSafeInteger(Number(payout.fee)) ? Number(payout.fee) / 100 : feeCents / 100,
      payout_wallet: String(payout.wallet ?? wallet),
    }).eq("id", row.id);
    if (saveError) throw saveError;

    if (payoutStatus === "paid") {
      const { error } = await admin.rpc("finalize_cyzora_payout", {
        p_payout_id: payoutId, p_event_status: "paid",
        p_amount_cents: amountCents,
        p_fee_cents: Number.isSafeInteger(Number(payout.fee)) ? Number(payout.fee) : feeCents,
        p_transaction_id: String(payout.transaction_id ?? ""),
      });
      if (error) throw error;
    }
    return reply({
      success: true, status: payoutStatus, payout_id: payoutId,
      amount_kes: amountKes, fee_kes: feeCents / 100,
      message: payoutStatus === "paid" ? "Cyzora confirmed the M-Pesa payout." : "Payout sent to Cyzora and is processing.",
    });
  } catch (error) {
    console.error("Cyzora seller payout start failed", error);
    return reply({ error: error instanceof Error ? error.message : "Could not start M-Pesa payout." }, 500);
  }
});
