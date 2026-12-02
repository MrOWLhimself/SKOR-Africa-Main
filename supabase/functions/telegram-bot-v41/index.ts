import { homeButtons, moreCard, matchCard } from "./cards.mjs";
import { channelCommand } from "./channel.mjs";
import {editionPage,gameDestination} from "./directory.mjs";
import { followCompetition, competitionDestination } from "./follow.mjs";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.107.0";
const T=Deno.env.get("TELEGRAM_BOT_TOKEN")||"",S=Deno.env.get("TELEGRAM_WEBHOOK_SECRET")||"",U=Deno.env.get("SUPABASE_URL")||"",K=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",A=`https://api.telegram.org/bot${T}`,SITE="https://skor.africa";
const db=createClient(U,K,{auth:{persistSession:false,autoRefreshToken:false}});
const e=(x:any)=>String(x??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
async function tg(method:string,p:any){const r=await fetch(`${A}/${method}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)});return r.json()}
const kb=(rows:any[])=>({inline_keyboard:rows});
async function send(chat_id:number,text:string,rows:any[]=[]){return tg("sendMessage",{chat_id,text,parse_mode:"HTML",disable_web_page_preview:true,reply_markup:rows.length?kb(rows):undefined})}
async function edit(q:any,text:string,rows:any[]=[]){const p:any={chat_id:q.message.chat.id,message_id:q.message.message_id,text,parse_mode:"HTML",disable_web_page_preview:true,reply_markup:rows.length?kb(rows):undefined};const r=await tg("editMessageText",p);if(!r?.ok&&String(r?.description||"").includes("message is not modified"))return r;if(!r?.ok)return send(q.message.chat.id,text,rows);return r}
async function answer(id:string,text=""){return tg("answerCallbackQuery",{callback_query_id:id,text,show_alert:false})}
async function linked(chat:number){return (await db.from("telegram_admins").select("user_id").eq("chat_id",chat).maybeSingle()).data}
async function session(chat:number){return (await db.from("telegram_sessions").select("state").eq("chat_id",chat).maybeSingle()).data}
async function legacy(update:any){return fetch(`${U}/functions/v1/telegram-bot`,{method:"POST",headers:{"Content-Type":"application/json","X-Telegram-Bot-Api-Secret-Token":S},body:JSON.stringify(update)}).catch(()=>null)}
async function counts(){const [live,comps,clubs,players,trials]=await Promise.all([
 db.from("matches").select("id",{count:"exact",head:true}).in("status",["Live","Half Time"]),
 db.from("competition_registry").select("id",{count:"exact",head:true}).eq("visibility","public").eq("discovery_enabled",true),
 db.from("clubs").select("id",{count:"exact",head:true}).eq("is_public",true),
 db.from("player_profiles").select("id",{count:"exact",head:true}).eq("is_public",true),
 db.from("club_trials").select("id",{count:"exact",head:true}).eq("is_public",true).eq("status","open")
 ]);return{live:live.count||0,competitions:comps.count||0,clubs:clubs.count||0,athletes:players.count||0,trials:trials.count||0}}
async function home(chat:number,q:any=null,headline="Your matchday, in one place"){
 const admin=!!await linked(chat);
 const text=`<b>SKOR AFRICA</b>\n<code>MATCHDAY DESK</code>\n\n<b>${e(headline)}</b>\n\nCheck today's games, follow your competitions and choose the alerts you receive.\n\nAll match times are West Africa Time.`;
 return q?edit(q,text,homeButtons(admin)):send(chat,text,homeButtons(admin));
}
async function matchCards(chat:number,q:any=null,mode="today"){
 let query=db.from("matches").select("id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,tournaments!inner(is_public,status)").eq("tournaments.is_public",true).not("tournaments.status","in","(Draft,draft,Cancelled,cancelled)");
 if(mode==="live")query=query.in("status",["Live","Half Time","In Progress"]);
 else query=query.eq("match_date",new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const {data,error}=await query.order("match_time",{ascending:true}).limit(8);
 if(error)throw error;
 const card=matchCard(mode==='live'?'Live scores':"Today's matches",data||[],mode==='live'?"No matches are live right now. Check today's schedule for the next kickoff.":'No published matches are scheduled for today.',mode);
 return q?edit(q,card.text,card.rows):send(chat,card.text,card.rows);
}
async function liveCard(q:any){return matchCards(q.message.chat.id,q,'live');}
async function competitionList(q:any,page=0,mode="active"){
 const d=await editionPage(db,mode,page);
 const text=`<b>${d.mode==="past"?"PAST COMPETITIONS":"ACTIVE COMPETITIONS"}</b>\n\n${d.rows.length?(d.mode==="past"?"Explore completed editions, results and sporting history.":"Choose a current or upcoming edition for fixtures, results and updates."):"No published editions are available in this view."}`;
 const rows:any[]=d.rows.map((r:any)=>[{text:r.name.slice(0,60),callback_data:r.kind==='game'?`v41:game:${r.id}`:`p:menu:${r.id}`}]);
 const nav:any[]=[];if(d.page>0)nav.push({text:"Previous",callback_data:`v41:competitions:${d.mode}:${d.page-1}`});if(d.hasNext)nav.push({text:"Next",callback_data:`v41:competitions:${d.mode}:${d.page+1}`});if(nav.length)rows.push(nav);
 rows.push([{text:d.mode==='past'?'Active competitions':'Past competitions',callback_data:`v41:competitions:${d.mode==='past'?'active':'past'}:0`}],[{text:"Home",callback_data:"v41:home"}]);return edit(q,text,rows);
}
async function gameCard(q:any,id:string,subscribe=false){
 const {data:g,error}=await db.from('multi_sport_games').select('id,name,status,slug,is_public').eq('id',id).eq('is_public',true).maybeSingle();if(error)throw error;if(!g||['draft','cancelled','canceled'].includes(String(g.status).toLowerCase()))return edit(q,'This Games edition is unavailable.',[[{text:'Competitions',callback_data:'v41:competitions'}]]);

 if(subscribe)await followCompetition(db,q.message.chat.id,{source_type:'game',source_id:g.id,visibility:'public',discovery_enabled:true});
 return edit(q,`<b>${e(g.name)}</b>\n${e(g.status)}\n\n${subscribe?'You are following this Games edition.':'Explore its sports, schedules and published results.'}`,[[{text:'Open Games',url:`${SITE}${gameDestination(g.slug)}`}],[{text:'Follow updates',callback_data:`v41:gamefollow:${g.id}`}],[{text:'My follows',callback_data:'v41:follows'},{text:'Competitions',callback_data:'v41:competitions'}]]);
}
async function competitionCard(q:any,id:string){const c=(await db.from("competition_registry").select("*").eq("id",id).eq("visibility","public").eq("discovery_enabled",true).maybeSingle()).data;if(!c)return answer(q.id,"Competition unavailable");let live=0,upcoming=0,done=0;if(c.source_type==="competition"&&c.source_id){const [l,u,d]=await Promise.all([db.from("matches").select("id",{count:"exact",head:true}).eq("competition_id",c.source_id).in("status",["Live","Half Time"]),db.from("matches").select("id",{count:"exact",head:true}).eq("competition_id",c.source_id).in("status",["Scheduled","Upcoming"]),db.from("matches").select("id",{count:"exact",head:true}).eq("competition_id",c.source_id).in("status",["Completed","Ended","Finished","FT","Full Time"])]);live=l.count||0;upcoming=u.count||0;done=d.count||0}else if(c.source_type==="tournament"&&c.source_id){const [l,u,d]=await Promise.all([db.from("matches").select("id",{count:"exact",head:true}).eq("tournament_id",c.source_id).in("status",["Live","Half Time"]),db.from("matches").select("id",{count:"exact",head:true}).eq("tournament_id",c.source_id).in("status",["Scheduled","Upcoming"]),db.from("matches").select("id",{count:"exact",head:true}).eq("tournament_id",c.source_id).in("status",["Completed","Ended","Finished","FT","Full Time"])]);live=l.count||0;upcoming=u.count||0;done=d.count||0}
 const text=`🏆 <b>${e(c.name)}</b>\n<code>${e(String(c.competition_type||"competition").toUpperCase())}${c.country?` · ${e(c.country.toUpperCase())}`:""}</code>\n\n${c.description?`${e(c.description).slice(0,480)}\n\n`:""}🔴 Live: <b>${live}</b>\n📅 Upcoming: <b>${upcoming}</b>\n✅ Completed: <b>${done}</b>\n${c.sport?`\nSport: <b>${e(c.sport)}</b>`:""}`;
 const rows:any[]=[[{text:"Open competition",web_app:{url:`${SITE}${competitionDestination(c)}`}}],[{text:"🔔 Follow",callback_data:`v41:follow:${id}`}],[{text:"‹ Competitions",callback_data:"v41:competitions:0"},{text:"⌂ Home",callback_data:"v41:home"}]];return edit(q,text,rows)}
async function follows(q:any){
 const chat=q.message.chat.id;
 const {data:d=[],error}=await db.from("telegram_subscribers").select("id,tournament_id,competition_id,game_id,team_id,club_id,player_id").eq("chat_id",chat).order("created_at").limit(40);
 if(error) throw error;
 const groups=[['game_id','multi_sport_games'],['competition_id','competitions'],['team_id','teams'],['club_id','clubs'],['player_id','player_profiles'],['tournament_id','tournaments']];
 const labels=new Map();
 await Promise.all(groups.map(async([field,table])=>{const ids=[...new Set(d.map((row:any)=>row[field]).filter(Boolean))];if(!ids.length)return;const {data,error}=await db.from(table).select(table==='player_profiles'?'id,full_name':'id,name').in('id',ids);if(error)throw error;for(const row of data||[])labels.set(`${field}:${row.id}`,row.name||row.full_name);}));
 const rows:any[]=d.map((row:any)=>{const field=groups.map(x=>x[0]).find(field=>row[field]);return [{text:`Unfollow ${labels.get(`${field}:${row[field]}`)||'followed item'}`.slice(0,60),callback_data:`v41:unfollow:${row.id}`}];});
 rows.push([{text:"Alert settings",callback_data:"v41:settings"}],[{text:"Home",callback_data:"v41:home"}]);
 return edit(q,`<b>MY FOLLOWS</b>\n\n${d.length?d.map((row:any)=>{const field=groups.map(x=>x[0]).find(field=>row[field]);return e(labels.get(`${field}:${row[field]}`)||'Followed item');}).join('\n'):'Open a competition and tap Follow.'}\n\nTap an item below to unfollow.`,rows);
}

async function handleMessage(update:any,m:any){const chat=m.chat.id,text=String(m.text||"").trim(),cmd=text.split(/\s+/)[0].toLowerCase(),s=await session(chat);if(await channelCommand(db,m,tg,send))return;if(cmd==="/waug"||(cmd==="/start"&&text.split(/\s+/)[1]==="waug_2026"))return home(chat);if(["/menu","/help","/cancel"].includes(cmd)) {await db.from("telegram_sessions").upsert({chat_id:chat,state:"idle",context:{},updated_at:new Date().toISOString()},{onConflict:"chat_id"});return home(chat);}if(s?.state&&s.state!=="idle")return legacy(update);if(cmd==="/admin")return legacy(update);if(cmd==="/start"){const token=text.split(/\s+/)[1];if(token&&token!=="gatig_2026"){await legacy(update);return home(chat,null,"Telegram connected. Welcome to SKOR.")}if(token==="gatig_2026"){await legacy(update);return}return home(chat)}if(cmd==="/past")return send(chat,"Explore past competitions.",[[{text:"Past competitions",callback_data:"v41:competitions:past:0"}]]);if(["/menu","/help"].includes(cmd))return home(chat);if(cmd==="/live"||cmd==="/today")return matchCards(chat,null,cmd==="/live"?"live":"today");if(cmd==="/competitions")return send(chat,"Choose competitions below.",[[{text:"🏆 Browse competitions",callback_data:"v41:competitions:0"}],[{text:"Open SKOR App",web_app:{url:`${SITE}/telegram-app`}}]]);if(["/fixtures","/results","/table","/topscorers","/follows","/settings"].includes(cmd))return legacy(update);return home(chat,null,"Use the buttons below instead of typing commands.")}
async function handleCallback(update:any,q:any){const z=String(q.data||""),chat=q.message.chat.id;if(z.startsWith("legacy:")){await answer(q.id);const cmd=z.slice(7);const map:any={admin:"/admin",settings:"/settings"};return legacy({message:{chat:{id:chat},text:map[cmd]||"/menu",from:q.from}})}if(z==="c:menu")return home(chat,q);if(z==="c:comps")return competitionList(q);if(["c:fix","c:res","c:tab","c:sc","c:set","c:fol"].includes(z))return legacy(update);if(z.startsWith("ed:"))return legacy(update);if(z.startsWith("a:")||z.startsWith("p:")||z.startsWith("tm:")||z.startsWith("f:")||z.startsWith("s:")||z.startsWith("c:adm"))return legacy(update);await answer(q.id);if(z==="v41:waug"||z==="v41:waug:follow")return home(chat,q);if(z==="v41:today")return matchCards(chat,q);if(z==="v41:more"){const card=moreCard();return edit(q,card.text,card.rows);}if(z==="v41:home")return home(chat,q);if(z==="v41:live")return liveCard(q);if(z==="v41:follows")return follows(q);if(z==="v41:settings")return legacy({message:{chat:{id:chat},text:"/settings",from:q.from}});if(z.startsWith("v41:competitions")){const parts=z.split(":");return competitionList(q,Math.max(0,Number(parts[3]||(/^[0-9]+$/.test(parts[2]||"")?parts[2]:0))),parts[2]==="past"?"past":"active");}if(z.startsWith("v41:game:"))return gameCard(q,z.split(":")[2]);if(z.startsWith("v41:gamefollow:"))return gameCard(q,z.split(":")[2],true);if(z.startsWith("v41:competition:"))return competitionCard(q,z.split(":")[2]);if(z.startsWith("v41:unfollow:")){
 const id=z.split(':')[2];const {data:row,error}=await db.from('telegram_subscribers').select('game_id').eq('id',id).eq('chat_id',chat).maybeSingle();if(error)throw error;
 if(row?.game_id){const {error:failure}=await db.from('game_notification_subscribers').delete().eq('chat_id',chat).eq('game_id',row.game_id).is('sport_id',null).is('institution_id',null).is('athlete_id',null);if(failure)throw failure;}
 const {error:failure}=await db.from('telegram_subscribers').delete().eq('id',id).eq('chat_id',chat);if(failure)throw failure;return follows(q);
}if(z.startsWith("v41:follow:")){
 const id=z.split(":")[2];
 const {data:c,error}=await db.from("competition_registry").select("source_type,source_id,name,visibility,discovery_enabled").eq("id",id).maybeSingle();
 try {
  if(error) throw error;
  await followCompetition(db,chat,c);
  return edit(q,`<b>Following ${e(c.name)}</b>\n\nYour supported match alerts are enabled. Use Alert settings to choose goals, kickoff, full time and reminders.`,[[{text:"Alert settings",callback_data:"v41:settings"}],[{text:"Back to competition",callback_data:`v41:competition:${id}`}],[{text:"My follows",callback_data:"v41:follows"}]]);
 } catch(err:any) {
  console.error("telegram-follow",err?.message);
  return edit(q,`<b>Could not follow this competition</b>\n\n${e(err?.message||"Please try again.")}`,[[{text:"Try again",callback_data:`v41:follow:${id}`}],[{text:"Home",callback_data:"v41:home"}]]);
 }
}return home(chat,q)}
Deno.serve(async(req:Request)=>{if(req.method!=="POST")return new Response("ok");if(!S||req.headers.get("X-Telegram-Bot-Api-Secret-Token")!==S)return new Response("forbidden",{status:403});try{const update=await req.json();if(update.message)await handleMessage(update,update.message);else if(update.callback_query)await handleCallback(update,update.callback_query)}catch(err){console.error("telegram-bot-v41",err)}return new Response("ok")});
