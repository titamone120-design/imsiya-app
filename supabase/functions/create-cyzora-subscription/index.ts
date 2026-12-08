import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
function serviceKey(){
  const direct=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(direct) return direct;
  const raw=Deno.env.get("SUPABASE_SECRET_KEYS");
  if(raw){try{return JSON.parse(raw).default as string;}catch{}}
  return "";
}
function cleanPhone(value:unknown){
  let p=String(value??"").replace(/[^0-9+]/g,"");
  if(p.startsWith("+")) p=p.slice(1);
  if(p.startsWith("0")) p="254"+p.slice(1);
  if(p.startsWith("7")||p.startsWith("1")) p="254"+p;
  if(!/^254[17][0-9]{8}$/.test(p)) throw new Error("Geli telefoon M-Pesa sax ah oo Kenya ah.");
  return p;
}
class ProviderHttpError extends Error {
  status:number;
  constructor(status:number,message:string){super(message);this.name="ProviderHttpError";this.status=status;}
  get definitelyRejected(){return this.status>=400 && this.status<500 && ![408,409,425,429].includes(this.status);}
}
async function createCharge(apiKey:string,amountKes:number,phone:string,accountRef:string,metadata:Record<string,string>,idempotencyKey=accountRef){
 const r=await fetch("https://api.cyzora.co.ke/api/v1/charges",{method:"POST",headers:{"X-API-Key":apiKey,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},body:JSON.stringify({amount:amountKes*100,phone,account_ref:accountRef,metadata})});
 const raw=await r.text(); let data:any={}; try{data=JSON.parse(raw)}catch{}
 if(!r.ok){console.error("Cyzora charge rejected",r.status,data);throw new ProviderHttpError(r.status,data?.error?.message||data?.message||"Cyzora M-Pesa payment could not be started.");}
 const charge=data.charge??data;
 if(!charge.id||!["pending","succeeded"].includes(String(charge.status))) throw new Error("Cyzora returned an unclear charge response. The pending record was kept safely; check Cyzora before retrying.");
 return charge;
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return reply({error:"Method not allowed"},405);
 let subId:string|null=null;
 let chargeRequestStarted=false;
 try{
  const url=Deno.env.get("SUPABASE_URL")??"";
  const anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??"";
  const service=serviceKey(), apiKey=Deno.env.get("CYZORA_API_KEY")??"";
  if(!url||!anon||!service||!apiKey.startsWith("sk_live_")) throw new Error("Cyzora LIVE payment configuration is incomplete.");
  const authHeader=req.headers.get("Authorization");
  if(!authHeader?.startsWith("Bearer ")) return reply({error:"Please sign in first."},401);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const {data:auth,error:authError}=await userClient.auth.getUser();
  if(authError||!auth.user) return reply({error:"Invalid login session."},401);
  const body=await req.json();
  if(typeof body.shop_id!=="string") return reply({error:"shop_id is required."},400);
  const phone=cleanPhone(body.phone);
  const admin=createClient(url,service);
  const {data:shop,error:shopError}=await admin.from("shops").select("id,owner_id,shop_name").eq("id",body.shop_id).eq("owner_id",auth.user.id).maybeSingle();
  if(shopError) throw shopError;
  if(!shop) return reply({error:"Shop not found or not owned by you."},403);
  const {data:active,error:activeError}=await admin.from("shop_subscriptions").select("id").eq("shop_id",shop.id).eq("status","paid").gt("expires_at",new Date().toISOString()).limit(1).maybeSingle();
  if(activeError) throw activeError;
  if(active) return reply({error:"Your shop already has an active subscription."},409);
  const {data:pending,error:pendingError}=await admin.from("shop_subscriptions").select("id,cyzora_reference,cyzora_charge_id,cyzora_amount_kes").eq("shop_id",shop.id).eq("status","pending").not("cyzora_reference","is",null).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(pendingError) throw pendingError;

  let amountKes:number;
  let accountRef:string;
  let idempotencyKey:string;
  let paymentSubscriptionId:string;
  let createdSubscription=false;

  if(pending){
    // Keep the original subscription/application. Only retry after Cyzora confirms
    // the previous STK charge ended as failed, timed out, or expired.
    if(!pending.cyzora_charge_id) return reply({error:"Your payment request is safely saved, but its M-Pesa result is not yet known. Please wait while we verify it; do not submit another payment.",pending:true},409);
    const statusResponse=await fetch("https://api.cyzora.co.ke/api/v1/charges/"+encodeURIComponent(String(pending.cyzora_charge_id)),{headers:{"X-API-Key":apiKey,Accept:"application/json"}});
    if(!statusResponse.ok) return reply({error:"We could not confirm the previous M-Pesa attempt. Your shop application is still saved; please try again after the payment status is checked.",pending:true},503);
    const statusPayload=await statusResponse.json();
    const previousCharge=statusPayload.charge??statusPayload;
    const previousStatus=String(previousCharge.status??"").toLowerCase();
    if(previousStatus==="pending") return reply({error:"The previous M-Pesa prompt is still pending. Please wait for its result before retrying.",pending:true},409);
    if(previousStatus==="succeeded") return reply({error:"Cyzora confirms that payment succeeded. Your shop is waiting for payment confirmation to sync; please refresh Shop Status and do not pay again.",pending:true,paid:true},409);
    if(!["failed","timeout","expired"].includes(previousStatus)) return reply({error:"The previous M-Pesa attempt has an unclear status. Your application is saved; please contact support before another payment.",pending:true},409);
    amountKes=Number(pending.cyzora_amount_kes);
    if(!Number.isSafeInteger(amountKes)||amountKes<1) throw new Error("Saved subscription amount is invalid.");
    accountRef=String(pending.cyzora_reference);
    paymentSubscriptionId=String(pending.id);
    // Reusing this key makes a network retry safe: Cyzora returns the same attempt.
    idempotencyKey=accountRef+"-retry-"+String(pending.cyzora_charge_id);
    subId=paymentSubscriptionId;
  }else{
    const fxRes=await fetch("https://open.er-api.com/v6/latest/USD",{headers:{Accept:"application/json"}});
    if(!fxRes.ok) throw new Error("Fresh USD/KES exchange rate is unavailable.");
    const fx=await fxRes.json();
    const rate=Number(fx?.rates?.KES), updated=Number(fx?.time_last_update_unix);
    if(fx?.result!=="success"||!Number.isFinite(rate)||rate<=0||!Number.isFinite(updated)||Date.now()/1000-updated>36*60*60) throw new Error("Fresh USD/KES exchange rate is unavailable.");
    amountKes=Math.ceil(5*rate);
    if(!Number.isSafeInteger(amountKes)||amountKes<1) throw new Error("Invalid subscription conversion amount.");
    const {data:sub,error:insertError}=await admin.from("shop_subscriptions").insert({shop_id:shop.id,amount:5,currency:"USD",status:"pending",cyzora_amount_kes:amountKes}).select("id").single();
    if(insertError) throw insertError;
    subId=sub.id;
    paymentSubscriptionId=sub.id;
    createdSubscription=true;
    accountRef="IMSIYA-SUB-"+sub.id;
    idempotencyKey=accountRef;
    const {error:referenceError}=await admin.from("shop_subscriptions").update({cyzora_reference:accountRef,cyzora_amount_kes:amountKes}).eq("id",sub.id).eq("status","pending");
    if(referenceError) throw referenceError;
  }

  chargeRequestStarted=true;
  const charge=await createCharge(apiKey,amountKes,phone,accountRef,{subscription_id:paymentSubscriptionId,shop_id:shop.id,subscription_usd:"5.00"},idempotencyKey);
  const {error:updateError}=await admin.from("shop_subscriptions").update({cyzora_reference:accountRef,cyzora_charge_id:String(charge.id),cyzora_amount_kes:amountKes}).eq("id",paymentSubscriptionId).eq("status","pending");
  if(updateError) throw updateError;
  return reply({success:true,provider:"cyzora",amount_usd:"5.00",amount_kes:amountKes,charge_id:charge.id,reference:charge.reference??accountRef,status:charge.status,message:"M-Pesa prompt sent. Your saved shop application stays pending until payment and admin approval are both complete."});
 }catch(e){
  console.error("Cyzora subscription start failed",e);
  const safeToCancel=!chargeRequestStarted || (e instanceof ProviderHttpError && e.definitelyRejected);
  if(subId&&createdSubscription&&safeToCancel){
   try{
    const url=Deno.env.get("SUPABASE_URL")??"",key=serviceKey();
    if(url&&key){
     const {error}=await createClient(url,key).from("shop_subscriptions").update({status:"cancelled"}).eq("id",subId).eq("status","pending");
     if(error) console.error("Could not cancel definitely unstarted/rejected subscription",error);
    }
   }catch(cancelError){console.error("Subscription cleanup failed",cancelError);}
  }
  return reply({error:e instanceof Error?e.message:"Could not start Cyzora subscription.",pending_review:!!subId&&!safeToCancel},500);
 }
});
