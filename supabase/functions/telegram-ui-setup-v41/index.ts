import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.107.0';
import {saveChannel} from '../telegram-bot-v41/channel.mjs';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
const json=(body:any,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({success:false,error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',token=Deno.env.get('TELEGRAM_BOT_TOKEN')||'',webhookSecret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const machine=req.headers.get('X-Worker-Secret');let userId=null;
  if(machine){const checked=await db.rpc('telegram_worker_authorized_v154',{p_secret:machine});if(checked.error||checked.data!==true)return json({success:false,error:'Authentication required'},401);}
  else{
   const bearer=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');
   if(!bearer)return json({success:false,error:'Authentication required'},401);
   const {data:{user}}=await db.auth.getUser(bearer);
   if(!user)return json({success:false,error:'Authentication required'},401);
   const role=(await db.from('app_users').select('role').eq('id',user.id).maybeSingle()).data?.role;
   if(!['admin','super_admin','superadmin'].includes(String(role||'').toLowerCase()))return json({success:false,error:'Admin access required'},403);
   userId=user.id;
  }
  if(!url||!token||!webhookSecret)throw new Error('Telegram configuration is incomplete');
  const call=async(method:string,p:any)=>{const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),signal:AbortSignal.timeout(10000)});const data=await response.json();if(!data.ok)throw new Error(`${method}: ${data.description||'failed'}`);return data;};
  const body=await req.json().catch(()=>({}));
  const commands=[{command:'menu',description:'SKOR matchday desk'},{command:'today',description:"Today's fixtures and results"},{command:'live',description:'Live scores'},{command:'competitions',description:'Browse competitions'},{command:'fixtures',description:'Competition fixtures'},{command:'results',description:'Latest results'},{command:'table',description:'Standings'},{command:'topscorers',description:'Top scorers'},{command:'follows',description:'My follows'},{command:'settings',description:'Choose alerts'},{command:'admin',description:'Organizer centre'},{command:'channel',description:'Connect SKOR channel (admin)'},{command:'cancel',description:'Return home'}];
  if(body.action!=='status'){
   await call('setMyCommands',{commands});
   await call('setChatMenuButton',{menu_button:{type:'web_app',text:'Open SKOR',web_app:{url:'https://skor.africa/telegram-app'}}});
   await call('setWebhook',{url:`${url}/functions/v1/telegram-bot-v41`,secret_token:webhookSecret,allowed_updates:['message','callback_query'],drop_pending_updates:false});
  }
  const info=(await call('getWebhookInfo',{})).result;
  const configured=body.channel_id||Deno.env.get('TELEGRAM_CHANNEL_ID')||Deno.env.get('SKOR_TELEGRAM_CHANNEL_ID')||Deno.env.get('TELEGRAM_CHANNEL_USERNAME');
  if(configured&&body.action!=='status')await saveChannel(db,call,configured,userId);
  const {data:channel,error}=await db.from('telegram_channel_config').select('chat_id,title,enabled,verified_at,last_error,last_sent_at').eq('id','main').maybeSingle();
  if(error)throw error;
  return json({success:true,commands:commands.length,channel,webhook:{url:info.url,pending_update_count:info.pending_update_count,last_error_message:info.last_error_message||null},channel_action:channel?.enabled?'ready':'In the bot, send /channel and forward a post from the SKOR channel.'});
 }catch(error:any){return json({success:false,error:String(error.message||error)},500);}
});
