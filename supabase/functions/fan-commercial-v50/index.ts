import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"};
const json=(data:any,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const ok=(data:any)=>json({success:true,data}); const fail=(error:string,status=400)=>json({success:false,error},status);
const level=(xp:number)=>xp>=10000?'SKOR Elite':xp>=5000?'Club Legend':xp>=2000?'Super Fan':xp>=750?'Ultra':xp>=200?'Supporter':'Rookie';

Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS') return new Response('ok',{headers:cors});
 if(req.method!=='POST') return fail('Method not allowed',405);
 try{
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const auth=req.headers.get('Authorization')||''; if(!auth.startsWith('Bearer ')) return fail('Sign in required',401);
  const {data:{user}}=await admin.auth.getUser(auth.slice(7)); if(!user) return fail('Sign in required',401);
  const body=await req.json(); const action=String(body.action||'');
  const roles=(await admin.from('user_roles').select('role').eq('user_id',user.id)).data||[];
  const isAdmin=roles.some((r:any)=>['admin','super_admin','master_admin'].includes(String(r.role)));
  const now=new Date().toISOString();


  if(action==='award_action'){
   const points=Math.max(0,Math.min(1000,Number(body.points)||0)); if(!points)return ok({awarded:0});
   const sourceId=[body.target_type||'fan',body.target_id||'',body.reaction_type||'action'].join(':').slice(0,500);
   const payload={user_id:user.id,source_type:String(body.reaction_type||'action').slice(0,80),source_id:sourceId,points,club_id:body.club_id||null,tournament_id:body.tournament_id||null,metadata:{target_type:body.target_type||null,target_id:body.target_id||null}};
   const {data,error}=await admin.from('fan_xp_ledger').upsert(payload,{onConflict:'user_id,source_type,source_id',ignoreDuplicates:true}).select().maybeSingle(); if(error)throw error;return ok({awarded:data?points:0});
  }
  if(action==='list_missions'){
   const {data,error}=await admin.from('fan_missions').select('*,fan_commercial_campaigns(sponsor_name,sponsor_logo_url,name)').eq('status','active').order('created_at',{ascending:false}); if(error) throw error;
   const ids=(data||[]).map((x:any)=>x.id); let done=new Set<string>(); if(ids.length){const c=(await admin.from('fan_mission_completions').select('mission_id').eq('user_id',user.id).eq('status','completed').in('mission_id',ids)).data||[];done=new Set(c.map((x:any)=>x.mission_id));}
   return ok((data||[]).filter((m:any)=>(!m.starts_at||m.starts_at<=now)&&(!m.ends_at||m.ends_at>=now)).map((m:any)=>({...m,sponsor_name:m.fan_commercial_campaigns?.sponsor_name||null,completed:done.has(m.id)})));
  }
  if(action==='complete_mission'){
   const mission=(await admin.from('fan_missions').select('*').eq('id',body.mission_id).eq('status','active').maybeSingle()).data; if(!mission) return fail('Mission is not active',404);
   if(mission.starts_at&&mission.starts_at>now) return fail('Mission has not started'); if(mission.ends_at&&mission.ends_at<now) return fail('Mission has ended');
   const existing=(await admin.from('fan_mission_completions').select('*').eq('mission_id',mission.id).eq('user_id',user.id).maybeSingle()).data; if(existing?.status==='completed') return ok({already_completed:true,points:existing.points_awarded});
   if(mission.max_completions){const {count}=await admin.from('fan_mission_completions').select('id',{count:'exact',head:true}).eq('mission_id',mission.id).eq('status','completed'); if((count||0)>=mission.max_completions)return fail('Mission limit reached');}
   const status=mission.verification_mode==='manual'?'pending':'completed'; const pts=status==='completed'?mission.points:0;
   const {data:completion,error}=await admin.from('fan_mission_completions').upsert({mission_id:mission.id,user_id:user.id,status,points_awarded:pts,evidence_url:body.evidence_url||null,metadata:body.metadata||{},completed_at:now},{onConflict:'mission_id,user_id'}).select().single(); if(error) throw error;
   if(status==='completed') await admin.from('fan_xp_ledger').upsert({user_id:user.id,source_type:'mission',source_id:String(mission.id),points:mission.points,club_id:mission.club_id||null,tournament_id:mission.tournament_id||null,metadata:{mission_type:mission.mission_type,title:mission.title}},{onConflict:'user_id,source_type,source_id'});
   return ok(completion);
  }
  if(action==='my_wallet'){
   const rows=(await admin.from('fan_xp_ledger').select('points,created_at,source_type,source_id').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100)).data||[]; const total=rows.reduce((a:number,r:any)=>a+Number(r.points||0),0);
   const claims=(await admin.from('fan_reward_claims').select('*,fan_reward_catalog(title,image_url)').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20)).data||[]; const spent=claims.filter((c:any)=>['pending','approved','fulfilled'].includes(c.status)).reduce((a:number,c:any)=>a+Number(c.points_spent||0),0); const available=Math.max(0,total-spent);
   return ok({total_xp:available,lifetime_xp:total,spent_xp:spent,level:level(total),activities:rows,claims});
  }
  if(action==='list_rewards'){const {data,error}=await admin.from('fan_reward_catalog').select('*').eq('status','active').order('points_cost');if(error)throw error;return ok(data||[])}
  if(action==='claim_reward'){
   const reward=(await admin.from('fan_reward_catalog').select('*').eq('id',body.reward_id).eq('status','active').maybeSingle()).data;if(!reward)return fail('Reward is unavailable',404);
   const ledger=(await admin.from('fan_xp_ledger').select('points').eq('user_id',user.id)).data||[];const spent=(await admin.from('fan_reward_claims').select('points_spent').eq('user_id',user.id).in('status',['pending','approved','fulfilled'])).data||[];
   const balance=ledger.reduce((a:number,x:any)=>a+Number(x.points||0),0)-spent.reduce((a:number,x:any)=>a+Number(x.points_spent||0),0);if(balance<reward.points_cost)return fail('Not enough SKOR XP');
   if(reward.stock!=null){const {count}=await admin.from('fan_reward_claims').select('id',{count:'exact',head:true}).eq('reward_id',reward.id).in('status',['pending','approved','fulfilled']);if((count||0)>=reward.stock)return fail('Reward is sold out');}
   const {data,error}=await admin.from('fan_reward_claims').insert({reward_id:reward.id,user_id:user.id,points_spent:reward.points_cost,status:'pending'}).select().single();if(error)throw error;return ok(data);
  }
  if(action==='pulse'){
   const tid=body.tournament_id||null; const since=new Date(Date.now()-24*3600*1000).toISOString();
   let xpq=admin.from('fan_xp_ledger').select('id,user_id,points,club_id').gte('created_at',since);if(tid)xpq=xpq.eq('tournament_id',tid);const xp=(await xpq).data||[];
   let cq=admin.from('fan_mission_completions').select('id,user_id').eq('status','completed').gte('completed_at',since);const comps=(await cq).data||[];
   let pq=admin.from('fan_predictions').select('id,user_id').gte('created_at',since);if(tid)pq=pq.eq('tournament_id',tid);const preds=(await pq).data||[];
   let rq=admin.from('fan_reactions').select('id,user_id').gte('created_at',since);if(tid)rq=rq.eq('tournament_id',tid);const reacts=(await rq).data||[];
   let fq=admin.from('club_followers').select('id,user_id,club_id').gte('created_at',since);const follows=(await fq).data||[];
   let postq=admin.from('fan_posts').select('id,user_id').gte('created_at',since);if(tid)postq=postq.eq('tournament_id',tid);const posts=(await postq).data||[];
   let matchq=admin.from('matches').select('id').eq('status','live');if(tid)matchq=matchq.eq('tournament_id',tid);const live=(await matchq).data||[];
   const campaigns=(await admin.from('fan_commercial_campaigns').select('id').eq('status','active')).data||[];const missions=(await admin.from('fan_missions').select('id').eq('status','active')).data||[];
   const fans=new Set([...xp,...comps,...preds,...reacts,...follows,...posts].map((x:any)=>x.user_id).filter(Boolean)); const clubScore=new Map<string,number>();xp.forEach((x:any)=>{if(x.club_id)clubScore.set(x.club_id,(clubScore.get(x.club_id)||0)+Number(x.points||0))});let trending:any=null; if(clubScore.size){const [club_id,val]=[...clubScore.entries()].sort((a,b)=>b[1]-a[1])[0];const club=(await admin.from('clubs').select('name').eq('id',club_id).maybeSingle()).data;trending={id:club_id,name:club?.name||'Club',xp:val};}
   const raw=xp.length*1.5+comps.length*3+preds.length*1.5+reacts.length*.5+posts.length*2+follows.length;const score=Math.min(100,Math.round(15*Math.log10(1+raw)));
   return ok({pulse_score:score,active_fans:fans.size,xp_actions:xp.length,missions_completed:comps.length,predictions:preds.length,reactions:reacts.length,fan_posts:posts.length,followers:follows.length,live_matches:live.length,active_campaigns:campaigns.length,active_missions:missions.length,trending_club:trending});
  }
  if(action==='commercial_overview'){if(!isAdmin)return fail('Admin access required',403);const [c,m,r,k]=await Promise.all([admin.from('fan_commercial_campaigns').select('*').order('created_at',{ascending:false}).limit(50),admin.from('fan_missions').select('*').order('created_at',{ascending:false}).limit(100),admin.from('fan_reward_catalog').select('*').order('created_at',{ascending:false}).limit(50),admin.from('fan_mission_completions').select('id',{count:'exact',head:true})]);return ok({campaigns:c.data||[],missions:m.data||[],rewards:r.data||[],completions:k.count||0})}
  if(['save_campaign','save_mission','save_reward'].includes(action)){if(!isAdmin)return fail('Admin access required',403);const map:any={save_campaign:'fan_commercial_campaigns',save_mission:'fan_missions',save_reward:'fan_reward_catalog'};const key=action==='save_campaign'?'campaign':action==='save_mission'?'mission':'reward';const payload={...(body[key]||{}),created_by:user.id,updated_at:now};const {data,error}=await admin.from(map[action]).insert(payload).select().single();if(error)throw error;return ok(data)}
  return fail('Unknown action',404);
 }catch(e:any){console.error('fan-commercial-v50',e);return fail(String(e?.message||e),500)}
});
