import{createClient}from"https://esm.sh/@supabase/supabase-js@2.107.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"};
const json=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const esc=(x:any)=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]||c));
const clean=(x:any,n=1000)=>String(x??"").trim().slice(0,n);
async function hash(v:string){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("")}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({success:false,error:"Method not allowed"},405);
 const U=Deno.env.get("SUPABASE_URL")||"",K=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",M=Deno.env.get("MAILTRAP_API_TOKEN")||"",FROM=Deno.env.get("MAILTRAP_FROM_EMAIL")||"hello@skor.africa";
 // Recipients: comma-separated CONTACT_TO secret, defaulting to the SKOR inbox only.
 const TO=(Deno.env.get("CONTACT_TO")||"skorafrica.app@gmail.com").split(",").map(x=>x.trim()).filter(Boolean);
 if(!U||!K)return json({success:false,error:"Service unavailable"},500);
 const db=createClient(U,K,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=await req.json();
  if(clean(body.website,100))return json({success:true});
  const name=clean(body.name,120),email=clean(body.email,180).toLowerCase(),phone=clean(body.phone,80),country_code=clean(body.country_code,2).toUpperCase(),organisation=clean(body.organisation,180),subject=clean(body.subject,160)||"General enquiry",message=clean(body.message,5000);
  if(name.length<2||!email.includes("@")||message.length<10)return json({success:false,error:"Please complete your name, email and message."},400);
  const ip=req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown",ip_hash=await hash(ip);
  const since=new Date(Date.now()-60*60*1000).toISOString();
  const{count}=await db.from("contact_submissions").select("id",{count:"exact",head:true}).eq("ip_hash",ip_hash).gte("created_at",since);
  if((count||0)>=5)return json({success:false,error:"Too many messages from this connection. Please try again later."},429);
  const{data:row,error:dbError}=await db.from("contact_submissions").insert({name,email,phone:phone||null,country_code:country_code||null,organisation:organisation||null,subject,message,ip_hash,status:"received",user_agent:clean(req.headers.get("user-agent"),500)}).select("id").single();
  if(dbError)throw dbError;
  let delivered=false,delivery_error=null;
  if(M){
   const html=`<div style="font-family:Arial,sans-serif;max-width:700px"><h2>New SKOR Africa contact enquiry</h2><p><b>Subject:</b> ${esc(subject)}</p><p><b>Name:</b> ${esc(name)}</p><p><b>Email:</b> ${esc(email)}</p><p><b>Phone:</b> ${esc(phone||"—")}</p><p><b>Country:</b> ${esc(country_code||"—")}</p><p><b>Organisation:</b> ${esc(organisation||"—")}</p><hr/><p style="white-space:pre-wrap">${esc(message)}</p><hr/><p style="color:#777;font-size:12px">Submission ID: ${row.id}</p></div>`;
   // Sent through Mailtrap, the same provider as the rest of SKOR email.
   const r=await fetch("https://send.api.mailtrap.io/api/send",{method:"POST",headers:{Authorization:`Bearer ${M}`,"Content-Type":"application/json"},body:JSON.stringify({from:{email:FROM,name:"SKOR Africa"},to:TO.map(x=>({email:x})),reply_to:{email,name},subject:`SKOR Contact: ${subject}`,html,category:"contact_form",custom_variables:{contact_submission_id:row.id}})});
   const rd=await r.json().catch(()=>({}));
   if(r.ok)delivered=true;else delivery_error=clean((Array.isArray(rd?.errors)?rd.errors.join("; "):rd?.message)||`Mailtrap HTTP ${r.status}`,500);
  }else delivery_error="MAILTRAP_API_TOKEN is not configured";
  await db.from("contact_submissions").update({email_delivered:delivered,email_delivery_error:delivery_error,updated_at:new Date().toISOString()}).eq("id",row.id);
  return json({success:true,id:row.id,delivered});
 }catch(e:any){console.error("contact-form-v44",e);return json({success:false,error:"Your message could not be submitted right now."},500)}
});
