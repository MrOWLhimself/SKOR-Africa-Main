import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";
const admin = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false, autoRefreshToken: false } });
const encoder = new TextEncoder();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function hex(buffer: ArrayBuffer) { return Array.from(new Uint8Array(buffer)).map(v => v.toString(16).padStart(2,"0")).join(""); }
async function hmacSha512(raw:string,secret:string){ const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]); return hex(await crypto.subtle.sign("HMAC",key,encoder.encode(raw))); }
async function paystackSecret(){ const envKey=Deno.env.get("PAYSTACK_SECRET_KEY"); if(envKey)return envKey; const {data,error}=await admin.rpc("get_platform_integration_secret",{p_integration:"paystack",p_secret_key:"SECRET_KEY"}); if(error)return ""; return String(data||"").trim(); }
async function markEvent(eventId:string,updates:Record<string,unknown>){ await admin.from("payment_webhook_events").update(updates).eq("id",eventId); }

async function syncRegistration(teamId:string,tournamentId:string,reference:string,paidMinor:number){
  const {data:team,error:teamError}=await admin.from("teams").select("id,tournament_id,competition_id,manager_user_id,manager_email,payer_email,amount_due,amount_paid,registration_status").eq("id",teamId).maybeSingle(); if(teamError)throw teamError; if(!team||String(team.tournament_id||"")!==tournamentId)throw new Error("Payment metadata does not match a registration");
  const {data:successful,error:paymentsError}=await admin.from("payment_records").select("amount_minor,amount").eq("team_id",teamId).eq("status","success"); if(paymentsError)throw paymentsError;
  const aggregateMinor=(successful||[]).reduce((sum:number,row:any)=>row.amount_minor!=null?sum+Number(row.amount_minor||0):sum+Math.round(Number(row.amount||0)*100),0); const amountDueMinor=Math.round(Number(team.amount_due||0)*100); const fullyPaid=amountDueMinor<=0?aggregateMinor>0:aggregateMinor>=amountDueMinor;
  const {error:updateTeamError}=await admin.from("teams").update({amount_paid:aggregateMinor/100,payment_status:fullyPaid?"fully_paid":"partial",paystack_reference:reference,registration_status:fullyPaid?"Paid":"Partial",player_registration_open:fullyPaid}).eq("id",teamId); if(updateTeamError)throw updateTeamError;
  const {error:registrationError}=await admin.from("team_registrations").update({amount_paid_kobo:Math.min(aggregateMinor,2147483647),amount_paid_minor:aggregateMinor,payment_status:fullyPaid?"paid":"partial",updated_at:new Date().toISOString()}).eq("team_id",teamId).eq("tournament_id",tournamentId); if(registrationError&&registrationError.code!=="42P01")throw registrationError;
  return {aggregateMinor,amountDueMinor,fullyPaid,paidMinor};
}

async function processClubSubscription(verified:any,data:any,metadata:any,reference:string,providerEventId:string){
  const clubId=String(metadata.club_id||"").trim(),planCode=String(metadata.plan_code||"").trim().toLowerCase(),userId=metadata.user_id?String(metadata.user_id):null;
  if(!clubId||!["club_pro","club_pro_plus"].includes(planCode)) return {status:"unmatched"};
  const [{data:plan,error:planError},{data:club,error:clubError},{data:pending}]=await Promise.all([
    admin.from("club_subscription_plans").select("code,monthly_price_minor,currency,checkout_enabled,is_active").eq("code",planCode).maybeSingle(),
    admin.from("clubs").select("id").eq("id",clubId).maybeSingle(),
    admin.from("club_subscription_payments").select("id,status,amount_minor,plan_code,club_id").eq("provider_reference",reference).maybeSingle(),
  ]);
  if(planError)throw planError; if(clubError)throw clubError; if(!plan||!club||!pending)return {status:"unmatched"};
  const verifiedMinor=Number(verified.amount||0),currency=String(verified.currency||"NGN").toUpperCase();
  if(!Number.isInteger(verifiedMinor)||verifiedMinor<=0||currency!=="NGN"||verifiedMinor!==Number(plan.monthly_price_minor)||verifiedMinor!==Number(pending.amount_minor)||pending.plan_code!==planCode||pending.club_id!==clubId)return {status:"amount_mismatch"};
  const paidAt=verified.paid_at||verified.paidAt||new Date().toISOString();
  const {error:updateError}=await admin.from("club_subscription_payments").update({status:"success",payer_user_id:userId,provider_transaction_id:String(verified.id||data.id||""),paid_at:paidAt,metadata:{paystack_transaction_id:verified.id||data.id||null,channel:verified.channel||null,authorization_code:verified.authorization?.authorization_code||null,webhook_event_id:providerEventId,source:"paystack-webhook-v72.9"},updated_at:new Date().toISOString()}).eq("id",pending.id); if(updateError)throw updateError;
  const {data:activation,error:activationError}=await admin.rpc("activate_club_subscription_from_webhook",{p_club_id:clubId,p_plan_code:planCode,p_reference:reference,p_paid_at:paidAt});
  if(activationError)throw activationError;
  return {status:"processed",payment_type:"club_subscription",activation};
}

Deno.serve(async(req:Request)=>{
  if(req.method!=="POST")return new Response("Method not allowed",{status:405});
  try{
    const secret=await paystackSecret(); if(!secret)return new Response("Paystack webhook is not configured",{status:503});
    const raw=await req.text(),given=req.headers.get("x-paystack-signature")||"",expected=await hmacSha512(raw,secret); if(!given||given!==expected)return new Response("Invalid signature",{status:401});
    const payload=JSON.parse(raw),eventType=String(payload?.event||""),data=payload?.data||{}; if(eventType!=="charge.success")return new Response("ok",{status:200});
    const reference=String(data.reference||"").trim(); if(!reference)return new Response("ok",{status:200}); const providerEventId=String(data.id||`${eventType}:${reference}`);
    const {data:existingEvent}=await admin.from("payment_webhook_events").select("id,status").eq("provider","paystack").eq("provider_event_id",providerEventId).maybeSingle(); if(existingEvent?.status==="processed")return new Response("ok",{status:200});
    const {data:eventRow,error:eventError}=await admin.from("payment_webhook_events").upsert({provider:"paystack",event_type:eventType,provider_event_id:providerEventId,reference,payload,status:"received"},{onConflict:"provider,provider_event_id"}).select("id").single(); if(eventError)throw eventError;
    const verifyResponse=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${secret}`}}),verifyPayload=await verifyResponse.json().catch(()=>({})),verified=verifyPayload?.data||{};
    if(!verifyResponse.ok||verifyPayload?.status!==true||verified.status!=="success"||String(verified.reference||"")!==reference){await markEvent(eventRow.id,{status:"verification_failed",processed_at:new Date().toISOString()});return new Response("ok",{status:200});}
    const metadata=verified.metadata||data.metadata||{};
    if(String(metadata.payment_type||"").toLowerCase()==="club_subscription"){
      const result=await processClubSubscription(verified,data,metadata,reference,providerEventId); await markEvent(eventRow.id,{status:result.status,processed_at:new Date().toISOString(),payload:{...payload,skor_processing:result}}); return new Response("ok",{status:200});
    }
    const teamId=String(metadata.team_id||"").trim(),tournamentId=String(metadata.tournament_id||"").trim(),userId=metadata.user_id?String(metadata.user_id):null; if(!teamId||!tournamentId){await markEvent(eventRow.id,{status:"unmatched",processed_at:new Date().toISOString()});return new Response("ok",{status:200});}
    const verifiedMinor=Number(verified.amount||0),currency=String(verified.currency||"NGN").toUpperCase(); if(!Number.isInteger(verifiedMinor)||verifiedMinor<=0||currency!=="NGN"){await markEvent(eventRow.id,{status:"invalid_amount",processed_at:new Date().toISOString()});return new Response("ok",{status:200});}
    const {data:existingPayment}=await admin.from("payment_records").select("id,status,amount_minor").eq("paystack_reference",reference).maybeSingle();
    if(!existingPayment){const {data:team,error:teamError}=await admin.from("teams").select("id,tournament_id,competition_id,manager_user_id,manager_email,payer_email,amount_due,amount_paid").eq("id",teamId).maybeSingle(); if(teamError)throw teamError; if(!team||String(team.tournament_id||"")!==tournamentId){await markEvent(eventRow.id,{status:"unmatched",processed_at:new Date().toISOString()});return new Response("ok",{status:200});} const outstandingMinor=Math.max(0,Math.round((Number(team.amount_due||0)-Number(team.amount_paid||0))*100)); if(outstandingMinor>0&&verifiedMinor!==outstandingMinor){await markEvent(eventRow.id,{status:"amount_mismatch",processed_at:new Date().toISOString()});return new Response("ok",{status:200});} const payerEmail=String(verified?.customer?.email||team.payer_email||team.manager_email||"").trim().toLowerCase()||null; const {error:paymentError}=await admin.from("payment_records").insert({team_id:teamId,tournament_id:tournamentId,competition_id:team.competition_id||null,user_id:userId||team.manager_user_id||null,payer_email:payerEmail,amount:verifiedMinor/100,amount_minor:verifiedMinor,currency,currency_minor_units:2,status:"success",paystack_reference:reference,payment_method:"paystack",country_code:"NG",metadata:{paystack_transaction_id:verified.id||data.id||null,channel:verified.channel||null,paid_at:verified.paid_at||verified.paidAt||null,authorization_code:verified.authorization?.authorization_code||null,webhook_event_id:providerEventId,source:"paystack-webhook"}}); if(paymentError&&paymentError.code!=="23505")throw paymentError;}
    const sync=await syncRegistration(teamId,tournamentId,reference,verifiedMinor); await markEvent(eventRow.id,{status:"processed",processed_at:new Date().toISOString(),payload:{...payload,skor_processing:sync}}); return new Response("ok",{status:200});
  }catch(error){console.error("paystack-webhook",error);return json({success:false,error:"Webhook processing failed"},500);}
});
