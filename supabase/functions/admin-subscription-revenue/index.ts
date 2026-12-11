import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

function serviceKey() {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) { try { return JSON.parse(raw).default as string; } catch {} }
  return "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET" && req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
    const key = serviceKey();
    const apiKey = Deno.env.get("CYZORA_API_KEY") ?? "";
    if (!url || !anon || !key) return reply({ error: "Admin revenue service is not configured." }, 503);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return reply({ error: "Please sign in first." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) return reply({ error: "Invalid login session." }, 401);
    const { data: allowed, error: roleError } = await userClient.rpc("is_imsiya_admin");
    if (roleError || allowed !== true) return reply({ error: "Admin access required." }, 403);

    const admin = createClient(url, key);
    const { data: subscriptions, error: subError } = await admin
      .from("shop_subscriptions")
      .select("amount,currency,status,shop_id,cyzora_amount_kes,expires_at,created_at");
    if (subError) throw subError;

    const rows = subscriptions ?? [];
    const paid = rows.filter((row: any) => String(row.status).toLowerCase() === "paid");
    const pending = rows.filter((row: any) => String(row.status).toLowerCase() === "pending");
    const usdRevenue = paid.filter((row: any) => String(row.currency).toUpperCase() === "USD")
      .reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);
    const kesRecorded = paid.reduce((sum: number, row: any) => sum + Number(row.cyzora_amount_kes || 0), 0);
    const activeShopIds = new Set(paid.filter((row: any) => row.expires_at && new Date(row.expires_at).getTime() > Date.now()).map((row: any) => row.shop_id));

    let cyzoraWallet: Record<string, unknown> | null = null;
    let cyzoraError: string | null = null;
    if (apiKey.startsWith("sk_live_")) {
      try {
        const response = await fetch("https://api.cyzora.co.ke/api/v1/wallets", {
          headers: { "X-API-Key": apiKey, "Accept": "application/json" },
        });
        const raw = await response.text();
        let payload: any = {};
        try { payload = JSON.parse(raw); } catch {}
        if (!response.ok) throw new Error(payload?.error?.message || payload?.message || "Could not read Cyzora wallet.");
        const walletName = payload.api_payout_wallet === "payouts" ? "payouts" : "collections";
        const cents = Number(payload[walletName]);
        cyzoraWallet = {
          currency: "KES",
          selected_wallet: walletName,
          available_kes: Number.isSafeInteger(cents) ? cents / 100 : null,
          collections_kes: Number.isSafeInteger(Number(payload.collections)) ? Number(payload.collections) / 100 : null,
          payouts_kes: Number.isSafeInteger(Number(payload.payouts)) ? Number(payload.payouts) / 100 : null,
          payout_channel: payload.api_payout_wallet ?? null,
        };
      } catch (error) {
        cyzoraError = error instanceof Error ? error.message : "Cyzora wallet unavailable.";
      }
    } else {
      cyzoraError = "Cyzora LIVE API key is not configured.";
    }

    return reply({
      success: true,
      currency: "USD",
      paid_subscription_count: paid.length,
      pending_subscription_count: pending.length,
      active_paid_shop_count: activeShopIds.size,
      subscription_revenue_usd: Number(usdRevenue.toFixed(2)),
      subscription_collected_kes: Number(kesRecorded.toFixed(2)),
      cyzora_wallet: cyzoraWallet,
      cyzora_error: cyzoraError,
      note: "Cyzora wallet balance includes all collections and payouts, not subscriptions alone. Subscription revenue is calculated from paid shop_subscriptions records.",
    });
  } catch (error) {
    console.error("Admin subscription revenue summary failed", error);
    return reply({ error: error instanceof Error ? error.message : "Could not load subscription revenue." }, 500);
  }
});
