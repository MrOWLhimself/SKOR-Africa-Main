import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.107.0';
import {channelPayload,deliveryFailure} from './delivery.mjs';
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
 const secret=req.headers.get('X-Worker-Secret');
 if(!secret)return Response.json({error:'Authentication required'},{status:401});
 const auth=await db.rpc('telegram_worker_authorized_v154',{p_secret:secret});
 if(auth.error||auth.data!==true)return Response.json({error:'Authentication required'},{status:401});
 const token=Deno.env.get('TELEGRAM_BOT_TOKEN');
 if(!token)return Response.json({error:'Bot is not configured'},{status:503});
 const claimed=await db.rpc('claim_telegram_channel_v154',{p_limit:20});
 if(claimed.error)return Response.json({error:'Could not claim channel deliveries'},{status:500});
 let sent=0,failed=0;
 for(const job of claimed.data||[]){
  try{
   const current=await db.from('matches').select('id,tournaments!inner(is_public,status)').eq('id',job.match_id).maybeSingle();
   if(current.error)throw new Error('Could not check match publication');
   const tournament=Array.isArray(current.data?.tournaments)?current.data.tournaments[0]:current.data?.tournaments;
   if(!current.data||!tournament?.is_public||['draft','cancelled','canceled'].includes(String(tournament.status).toLowerCase())){
    await db.from('telegram_channel_outbox').update({status:'cancelled',locked_at:null,error:'Match is no longer published'}).eq('id',job.id);continue;
   }
   const response=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(channelPayload(job)),signal:AbortSignal.timeout(12000)});
   const result=await response.json();
   if(!response.ok||!result.ok){const error:any=new Error(result.description||`Telegram HTTP ${response.status}`);error.code=result.error_code||response.status;error.retry_after=result.parameters?.retry_after;throw error;}
   const saved=await db.from('telegram_channel_outbox').update({status:'sent',message_id:String(result.result.message_id),sent_at:new Date().toISOString(),locked_at:null,error:null}).eq('id',job.id);
   if(saved.error)throw new Error('Telegram accepted the post but its receipt could not be saved');
   await db.from('telegram_channel_config').update({last_sent_at:new Date().toISOString(),last_error:null}).eq('id','main');sent++;
  }catch(error:any){
   await db.from('telegram_channel_outbox').update(deliveryFailure(error,job.attempts)).eq('id',job.id);
   await db.from('telegram_channel_config').update({last_error:String(error.message||error).slice(0,500),...(error.code===403?{enabled:false}:{})}).eq('id','main');failed++;
  }
 }
 return Response.json({success:true,claimed:(claimed.data||[]).length,sent,failed});
});
