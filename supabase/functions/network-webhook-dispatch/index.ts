import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
const sign=async(secret:string,body:string)=>{const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body)));};

Deno.serve(async req=>{
 if(req.method!=="POST") return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:{"Content-Type":"application/json"}});
 const auth=req.headers.get("authorization")||"";
 const client=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
 const {data:{user}}=await client.auth.getUser();
 if(!user) return new Response(JSON.stringify({error:"authentication_required"}),{status:401});
 const {data:isAdmin}=await client.rpc("is_platform_admin");
 if(!isAdmin) return new Response(JSON.stringify({error:"platform_admin_required"}),{status:403});
 const admin=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const {data:jobs}=await admin.from("partner_webhook_deliveries").select("*,partner_webhook_endpoints!inner(endpoint_url,encrypted_signing_secret,status)").in("status",["queued","retry"]).lte("next_attempt_at",new Date().toISOString()).limit(25);
 let delivered=0,failed=0;
 for(const job of jobs||[]){
  const endpoint=Array.isArray(job.partner_webhook_endpoints)?job.partner_webhook_endpoints[0]:job.partner_webhook_endpoints;
  if(endpoint.status!=="active"||!endpoint.encrypted_signing_secret) continue;
  const body=JSON.stringify({id:job.event_id,type:job.event_type,created_at:job.created_at,data:job.payload});
  const signature=await sign(endpoint.encrypted_signing_secret,body);
  try{const res=await fetch(endpoint.endpoint_url,{method:"POST",headers:{"Content-Type":"application/json","X-SKOR-Signature":`v1=${signature}`,"X-SKOR-Event":job.event_type,"Idempotency-Key":job.idempotency_key},body});
   const ok=res.ok; await admin.from("partner_webhook_deliveries").update({status:ok?"delivered":job.attempt_count>=5?"failed":"retry",attempt_count:job.attempt_count+1,last_status_code:res.status,next_attempt_at:ok?null:new Date(Date.now()+Math.min(3600,2**job.attempt_count*60)*1000).toISOString(),delivered_at:ok?new Date().toISOString():null}).eq("id",job.id); ok?delivered++:failed++;
  }catch{await admin.from("partner_webhook_deliveries").update({status:job.attempt_count>=5?"failed":"retry",attempt_count:job.attempt_count+1,last_error_code:"network_error",next_attempt_at:new Date(Date.now()+Math.min(3600,2**job.attempt_count*60)*1000).toISOString()}).eq("id",job.id);failed++;}
 }
 return new Response(JSON.stringify({processed:(jobs||[]).length,delivered,failed}),{headers:{"Content-Type":"application/json"}});
});
