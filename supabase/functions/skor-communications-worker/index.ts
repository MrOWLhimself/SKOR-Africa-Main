import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.107.0';
import webpush from 'npm:web-push@3.6.7';
import {emailRequest,followerAllows,pushPayload} from './delivery.mjs';
Deno.serve(async(request:Request)=>{
 if(request.method!=='POST')return Response.json({error:'POST required'},{status:405});
 const secret=request.headers.get('X-Worker-Secret');
 if(!secret||secret.length<32)return Response.json({error:'Worker authentication required'},{status:401});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const authorized=await db.rpc('telegram_worker_authorized_v154',{p_secret:secret});
 if(authorized.error||authorized.data!==true)return Response.json({error:'Worker authentication failed'},{status:401});
 const input=await request.json().catch(()=>({}));
 if(input.action==='health')return Response.json({success:true,email_configured:!!Deno.env.get('MAILTRAP_API_TOKEN'),telegram_configured:!!Deno.env.get('TELEGRAM_BOT_TOKEN')});
 const {data:jobs,error}=await db.rpc('claim_communication_jobs',{p_secret:secret,p_limit:20});
 if(error)return Response.json({error:'Worker authentication failed'},{status:401});
 const env=Object.fromEntries(['MAILTRAP_API_TOKEN','MAILTRAP_FROM_EMAIL'].map(k=>[k,Deno.env.get(k)]));
 let sent=0,failed=0,skipped=0,vapid:any=null;
 for(const job of jobs||[]){
  try{
   // fan_push: Predict, Fan MOTM, Team of the Week, banter and fantasy alerts (see migration 20261103170000_fan_alerts).
   const telegram=job.kind==='follower_telegram',push=job.kind==='follower_push'||job.kind==='fan_push';
   const pref=await db.from('notification_preferences').select('*').eq('user_id',job.recipient_user_id).maybeSingle();
   if(pref.error)throw pref.error;
   let allowed=pref.data?.[push?'web_push':telegram?'telegram':'email']!==false;
   if(String(job.kind).startsWith('follower_')){
    const matchId=String(job.action_url||'').split('/').pop();
    const match=await db.from('matches').select('id,tournament_id,competition_id,publication_status,status,match_period').eq('id',matchId).maybeSingle();
    if(match.error)throw match.error;
    const m=match.data;
    const tournament=m?.tournament_id?await db.from('tournaments').select('is_public,status,competition_id').eq('id',m.tournament_id).maybeSingle():{data:null,error:null};
    if(tournament.error)throw tournament.error;
    const t=tournament.data;
    allowed=allowed&&!!m&&t?.is_public===true&&String(m.publication_status).toUpperCase()!=='DRAFT'&&!['draft','cancelled','canceled'].includes(String(t?.status).toLowerCase())&&pref.data?.competition_updates!==false;
    const kind=job.event_key.includes(':fulltime:')?'fulltime':job.event_key.includes(':halftime:')?'halftime':job.event_key.includes(':live:')?'live':'goals';
    if(['live','goals'].includes(kind)&&!['live','half time','halftime','in progress'].includes(String(m?.status).toLowerCase()))allowed=false;
    if(kind==='halftime'&&!['half_time','half time','halftime'].includes(String(m?.match_period).toLowerCase()))allowed=false;
    if(kind==='goals'){const eventId=String(job.event_key).split(':')[2];const event=await db.from('match_events').select('status').eq('id',eventId).eq('match_id',matchId).maybeSingle();if(event.error)throw event.error;if(!['approved','confirmed'].includes(String(event.data?.status).toLowerCase()))allowed=false;}
    if(kind==='fulltime'&&pref.data?.results===false)allowed=false;
    if(push&&kind!=='fulltime'&&pref.data?.push_live!==true)allowed=false;
    const follows=await db.from('tournament_followers').select('*').eq('user_id',job.recipient_user_id);
    if(follows.error)throw follows.error;
    allowed=allowed&&(follows.data||[]).some(f=>(f.tournament_id===m?.tournament_id||f.competition_id&&f.competition_id===(m?.competition_id||t?.competition_id))&&followerAllows(f,kind,push?'push':telegram?'telegram':'email'));
   }
   if(!allowed){await db.rpc('cancel_communication_job_v156',{p_secret:secret,p_job_id:job.id});skipped++;continue;}
   if(push){
    // Standard Web Push (VAPID keys from the vault); expired devices are switched off.
    const subs=await db.from('push_subscriptions').select('id,token').eq('user_id',job.recipient_user_id).eq('provider','webpush').eq('is_active',true);
    if(subs.error)throw subs.error;
    if(!(subs.data||[]).length){await db.rpc('cancel_communication_job_v156',{p_secret:secret,p_job_id:job.id});skipped++;continue;}
    if(!vapid){const v=await db.rpc('get_web_push_vapid_config');if(v.error||!v.data?.web_push_vapid_public_key||!v.data?.web_push_vapid_private_key)throw new Error('Web push keys are not configured');vapid=v.data;webpush.setVapidDetails(vapid.web_push_vapid_subject||'mailto:hello@skor.africa',vapid.web_push_vapid_public_key,vapid.web_push_vapid_private_key);}
    let delivered=0,lastError='';
    for(const sub of subs.data){
     try{await webpush.sendNotification(JSON.parse(sub.token),pushPayload(job),{TTL:6*3600,urgency:'normal'});delivered++;}
     catch(e){const code=(e as any)?.statusCode;if(code===404||code===410)await db.from('push_subscriptions').update({is_active:false,updated_at:new Date().toISOString()}).eq('id',sub.id);else lastError=`Push ${code||''} ${(e as any)?.body||(e as any)?.message||e}`.slice(0,300);}
    }
    if(!delivered){if(lastError)throw new Error(lastError);await db.rpc('cancel_communication_job_v156',{p_secret:secret,p_job_id:job.id});skipped++;continue;}
   }else if(telegram){
    const link=await db.from('telegram_admins').select('chat_id').eq('user_id',job.recipient_user_id).eq('chat_id',job.recipient_chat_id).maybeSingle();
    if(link.error||!link.data)throw new Error('Telegram account is no longer linked');
    const token=Deno.env.get('TELEGRAM_BOT_TOKEN');if(!token)throw new Error('Telegram is not configured');
    const response=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:job.recipient_chat_id,text:job.subject+'\n'+job.body,disable_web_page_preview:true}),signal:AbortSignal.timeout(12000)});
    const receipt=await response.json();if(!response.ok||!receipt.ok)throw new Error(receipt.description||'Telegram delivery failed');
   }else{
    const spec=emailRequest(job,env);const response=await fetch(spec.url,{method:'POST',headers:spec.headers,body:JSON.stringify(spec.body),signal:AbortSignal.timeout(12000)});
    if(!response.ok){const receipt=await response.json().catch(()=>({}));throw new Error(`Email provider ${response.status}: ${JSON.stringify(receipt.errors||receipt.message||receipt).slice(0,400)}`);}
   }
   const done=await db.rpc('complete_communication_job',{p_secret:secret,p_job_id:job.id,p_sent:true});if(done.error)throw done.error;sent++;
  }catch(e){failed++;await db.rpc('complete_communication_job',{p_secret:secret,p_job_id:job.id,p_sent:false,p_error:e instanceof Error?e.message:typeof e==='object'&&e?String((e as any).message||JSON.stringify(e)):String(e)});}
 }
 return Response.json({claimed:(jobs||[]).length,sent,failed,skipped});
});
