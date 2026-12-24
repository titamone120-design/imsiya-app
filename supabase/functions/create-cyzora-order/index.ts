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
async function createCharge(apiKey:string,amountKes:number,phone:string,accountRef:string,metadata:Record<string,string>){
 const r=await fetch("https://api.cyzora.co.ke/api/v1/charges",{method:"POST",headers:{"X-API-Key":apiKey,"Content-Type":"application/json","Idempotency-Key":accountRef},body:JSON.stringify({amount:amountKes*100,phone,account_ref:accountRef,metadata})});
 const raw=await r.text(); let data:any={}; try{data=JSON.parse(raw)}catch{}
 if(!r.ok){console.error("Cyzora charge rejected",r.status,data);throw new Error(data?.error?.message||data?.message||"Cyzora M-Pesa payment could not be started.");}
 const charge=data.charge??data;
 if(!charge.id||!["pending","succeeded"].includes(String(charge.status))) throw new Error("Cyzora did not return a valid charge reference.");
 return charge;
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return reply({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")??"";
  const anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??"";
  const service=serviceKey(),apiKey=Deno.env.get("CYZORA_API_KEY")??"";
  if(!url||!anon||!service||!apiKey.startsWith("sk_live_")) throw new Error("Cyzora LIVE payment configuration is incomplete.");
  const authHeader=req.headers.get("Authorization");
  if(!authHeader?.startsWith("Bearer ")) return reply({error:"Please sign in first."},401);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const {data:auth,error:authError}=await userClient.auth.getUser();
  if(authError||!auth.user) return reply({error:"Invalid login session."},401);
  const body=await req.json(),delivery=body.delivery??{};
  for(const field of ["full_name","phone","county","town","address"]) if(typeof delivery[field]!=="string"||!delivery[field].trim()) return reply({error:"Complete all required delivery details."},400);
  const payerPhone=cleanPhone(delivery.phone);
  if(!Array.isArray(body.items)||body.items.length===0||body.items.length>50) return reply({error:"Cart items are required."},400);
  const admin=createClient(url,service),seen=new Set<string>(),items:any[]=[];
  const reservedByProduct=new Map<string,number>();
  let totalKes=0;
  for(const item of body.items){
   if(typeof item.product_id!=="string"||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99) return reply({error:"Invalid cart item."},400);
   const variantId=typeof item.variant_id==="string"&&item.variant_id.trim()?item.variant_id.trim():null;
   const lineKey=item.product_id+":"+(variantId??"base");
   if(seen.has(lineKey)) return reply({error:"Duplicate product option in cart."},400);
   seen.add(lineKey);
   const {data:product,error:pe}=await admin.from("products").select("id,seller_id,shop_id,name,price,stock,active,product_variants").eq("id",item.product_id).maybeSingle();
   if(pe) throw pe;
   const alreadyReserved=reservedByProduct.get(item.product_id)||0;
   if(!product||product.active!==true||Number(product.stock)<alreadyReserved+item.quantity) return reply({error:"A product is unavailable or stock is insufficient."},400);
   reservedByProduct.set(item.product_id,alreadyReserved+item.quantity);
   let price=Number(product.price);
   let variantDetails:Record<string,string>={};
   if(variantId){
    const variants=Array.isArray(product.product_variants)?product.product_variants:[];
    const variant=variants.find((v:any)=>String(v?.id??"")===variantId);
    if(!variant) return reply({error:"The selected product option no longer exists. Please refresh the product."},400);
    if(!Number.isInteger(Number(variant.stock))||Number(variant.stock)<item.quantity) return reply({error:"The selected product option is out of stock."},400);
    price=Number(variant.price);
    if(!Number.isFinite(price)||price<=0) return reply({error:"Invalid product option price."},400);
    variantDetails={id:variantId,label:String(variant.label??"")};
   }else if(Array.isArray(product.product_variants)&&product.product_variants.length){
    return reply({error:"Please choose a product option before checkout."},400);
   }
   const {data:shop,error:shErr}=await admin.from("shops").select("id,active").eq("id",product.shop_id).maybeSingle();
   if(shErr) throw shErr;
   const {data:seller,error:spErr}=await admin.from("seller_profiles").select("id,approved").eq("id",product.seller_id).maybeSingle();
   if(spErr) throw spErr;
   if(!shop?.active||!seller?.approved) return reply({error:"A seller shop is not active or approved."},400);
   const {data:paid,error:subErr}=await admin.from("shop_subscriptions").select("id").eq("shop_id",product.shop_id).eq("status","paid").gt("expires_at",new Date().toISOString()).limit(1).maybeSingle();
   if(subErr) throw subErr;
   if(!paid) return reply({error:"A seller shop subscription is expired or unpaid."},400);
   if(!Number.isFinite(price)||price<=0) return reply({error:"Invalid product price."},400);
   totalKes+=price*item.quantity;
   items.push({product_id:product.id,seller_id:product.seller_id,quantity:item.quantity,unit_price:price,variant_details:variantDetails});
  }
  totalKes=Math.ceil(totalKes);
  const {data:order,error:oe}=await admin.from("orders").insert({
   customer_id:auth.user.id,total_amount:totalKes,currency:"KES",status:"pending",payment_status:"unpaid",payment_method:"cyzora",
   delivery_full_name:delivery.full_name.trim(),delivery_phone:delivery.phone.trim(),delivery_county:delivery.county.trim(),delivery_town:delivery.town.trim(),delivery_address:delivery.address.trim(),delivery_notes:typeof delivery.notes==="string"?delivery.notes.trim()||null:null
  }).select("id").single();
  if(oe) throw oe;
  const accountRef="IMSIYA-ORDER-"+order.id;
  const {error:refError}=await admin.from("orders").update({cyzora_reference:accountRef}).eq("id",order.id);
  if(refError) throw refError;
  const {error:itemsError}=await admin.from("order_items").insert(items.map(i=>({...i,order_id:order.id})));
  if(itemsError){await admin.from("orders").delete().eq("id",order.id);throw itemsError;}
  try{
   const charge=await createCharge(apiKey,Math.round(totalKes),payerPhone,accountRef,{order_id:order.id});
   const {error:updateError}=await admin.from("orders").update({cyzora_reference:accountRef,cyzora_charge_id:String(charge.id)}).eq("id",order.id);
   if(updateError) throw updateError;
   return reply({success:true,provider:"cyzora",order_id:order.id,amount_kes:totalKes,charge_id:charge.id,reference:charge.reference??accountRef,status:charge.status,message:"M-Pesa prompt sent. The order is confirmed only after payment verification."});
  }catch(e){
   console.error("Cyzora order charge failed",e);
   await admin.from("orders").update({payment_status:"unpaid"}).eq("id",order.id);
   throw e;
  }
 }catch(e){console.error("Cyzora order start failed",e);return reply({error:e instanceof Error?e.message:"Could not start Cyzora payment."},500);}
});
