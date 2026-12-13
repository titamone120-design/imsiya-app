import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const encoder = new TextEncoder();
function hex(bytes: Uint8Array) { return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); }
function equal(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function signature(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
}
function serviceKey() {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) { try { return JSON.parse(raw).default as string; } catch {} }
  return "";
}
const reply = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  let eventIdForFailure: string | null = null;
  if (req.method === "GET") return reply({ ok: true, service: "cyzora-webhook", message: "Signed Cyzora charge and payout events are accepted." });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const signingSecret = Deno.env.get("CYZORA_WEBHOOK_SECRET") ?? "";
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const key = serviceKey();
    if (!signingSecret || !url || !key) return reply({ error: "Webhook receiver is not configured" }, 503);

    const raw = await req.text();
    const received = (req.headers.get("X-Cyzora-Signature") ?? "").trim().toLowerCase();
    if (!received) return reply({ error: "Missing signature" }, 401);
    const expected = await signature(signingSecret, raw);
    if (!equal(received, expected)) return reply({ error: "Invalid signature" }, 401);

    let event: any;
    try { event = JSON.parse(raw); } catch { return reply({ error: "Invalid JSON" }, 400); }
    if (!event || typeof event !== "object" || Array.isArray(event)) return reply({ error: "Invalid payload" }, 400);
    const eventType = String(event.event ?? req.headers.get("X-Cyzora-Event") ?? "unknown");
    const objectId = String(event.charge_id ?? event.payout_id ?? event.id ?? event.reference ?? "");
    const bodyHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(raw))));
    const eventId = objectId ? eventType + ":" + objectId : eventType + ":" + bodyHash;
    eventIdForFailure = eventId;
    const admin = createClient(url, key);

    const { error: saveError } = await admin.from("cyzora_webhook_events").upsert({
      provider_event_id: eventId, event_type: eventType,
      livemode: typeof event.livemode === "boolean" ? event.livemode : null, payload: event,
    }, { onConflict: "provider_event_id", ignoreDuplicates: true });
    if (saveError) throw saveError;
    const { data: stored, error: readError } = await admin.from("cyzora_webhook_events")
      .select("processed_at").eq("provider_event_id", eventId).single();
    if (readError) throw readError;
    if (stored.processed_at) return reply({ received: true, duplicate: true });

    if (eventType === "webhook.test") {
      const { error } = await admin.from("cyzora_webhook_events").update({
        processed_at: new Date().toISOString(), processing_error: null,
      }).eq("provider_event_id", eventId);
      if (error) throw error;
      return reply({ received: true, processed: true, test: true });
    }

    if (eventType === "payout.paid" || eventType === "payout.failed") {
      if (event.livemode !== true) {
        const { error } = await admin.from("cyzora_webhook_events").update({
          processed_at: new Date().toISOString(), processing_error: "Ignored non-live payout event",
        }).eq("provider_event_id", eventId);
        if (error) throw error;
        return reply({ received: true, processed: false, reason: "non_live_event" });
      }
      const payoutId = String(event.payout_id ?? "");
      const amountCents = Number(event.amount);
      const feeCents = event.fee == null ? null : Number(event.fee);
      const status = eventType === "payout.paid" ? "paid" : "failed";
      if (!payoutId || !Number.isSafeInteger(amountCents) || amountCents < 3000 || amountCents % 100 !== 0) {
        return reply({ error: "Invalid Cyzora payout event payload" }, 400);
      }
      if (feeCents !== null && (!Number.isSafeInteger(feeCents) || feeCents < 0)) {
        return reply({ error: "Invalid Cyzora payout fee" }, 400);
      }
      const { error } = await admin.rpc("finalize_cyzora_payout", {
        p_payout_id: payoutId,
        p_event_status: status,
        p_amount_cents: amountCents,
        p_fee_cents: feeCents,
        p_transaction_id: String(event.transaction_id ?? ""),
      });
      if (error) throw error;
    } else if (eventType === "charge.succeeded") {
      if (event.livemode !== true) {
        const { error } = await admin.from("cyzora_webhook_events").update({
          processed_at: new Date().toISOString(), processing_error: "Ignored non-live charge event",
        }).eq("provider_event_id", eventId);
        if (error) throw error;
        return reply({ received: true, processed: false, reason: "non_live_event" });
      }
      if (event.status !== "succeeded" || event.currency !== "KES" ||
          !Number.isSafeInteger(Number(event.amount)) || Number(event.amount) <= 0 || Number(event.amount) % 100 !== 0) {
        return reply({ error: "Invalid successful charge payload" }, 400);
      }
      const amountKes = Number(event.amount) / 100;
      const chargeId = String(event.charge_id ?? "");
      const accountRef = String(event.account_ref ?? "");
      const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
      const receipt = String(event.mpesa_receipt ?? "");
      if (!chargeId || !accountRef) return reply({ error: "Missing charge or account reference" }, 400);
      if (typeof metadata.order_id === "string") {
        const { error } = await admin.rpc("finalize_cyzora_paid_order", {
          p_order_id: metadata.order_id, p_charge_id: chargeId, p_reference: accountRef,
          p_receipt: receipt, p_amount_kes: amountKes,
        });
        if (error) throw error;
      } else if (typeof metadata.subscription_id === "string") {
        const { error } = await admin.rpc("finalize_cyzora_paid_subscription", {
          p_subscription_id: metadata.subscription_id, p_charge_id: chargeId, p_reference: accountRef,
          p_receipt: receipt, p_amount_kes: amountKes,
        });
        if (error) throw error;
      } else if (typeof metadata.advertisement_payment_id === "string") {
        const { error } = await admin.rpc("finalize_cyzora_advertisement_payment", {
          p_payment_id: metadata.advertisement_payment_id, p_charge_id: chargeId, p_reference: accountRef,
          p_receipt: receipt, p_amount_kes: amountKes,
        });
        if (error) throw error;
      } else {
        throw new Error("Cyzora success event has no recognized IMSIYA payment metadata.");
      }
    } else if (eventType === "charge.failed" || eventType === "charge.expired") {
      const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
      if (typeof metadata.advertisement_payment_id === "string") {
        const { error } = await admin.from("advertisement_payments")
          .update({ status: "failed" })
          .eq("id", metadata.advertisement_payment_id)
          .eq("status", "pending");
        if (error) throw error;
      }
    }

    const { error: doneError } = await admin.from("cyzora_webhook_events").update({
      processed_at: new Date().toISOString(), processing_error: null,
    }).eq("provider_event_id", eventId);
    if (doneError) throw doneError;
    return reply({ received: true, processed: true });
  } catch (error) {
    console.error("Cyzora webhook processing failed", error);
    try {
      const url = Deno.env.get("SUPABASE_URL") ?? "";
      const key = serviceKey();
      if (url && key && eventIdForFailure) {
        const admin = createClient(url, key);
        await admin.from("cyzora_webhook_events").update({
          processing_error: error instanceof Error ? error.message : "Unknown processing error",
        }).eq("provider_event_id", eventIdForFailure);
      }
    } catch {}
    return reply({ error: "Webhook processing failed; retry requested" }, 500);
  }
});
