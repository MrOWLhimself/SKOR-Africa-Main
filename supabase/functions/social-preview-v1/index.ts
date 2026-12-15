import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json','cache-control':'public, max-age=300, s-maxage=900'}});
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const clean=(v:unknown)=>String(v??'').trim();
const strip=(v:unknown)=>clean(v).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const clip=(v:unknown,n=200)=>strip(v).slice(0,n);
const absolute=(v:unknown)=>{const x=clean(v);if(!x)return'';if(/^https:\/\//i.test(x))return x;if(x.startsWith('/'))return`https://skor.africa${x}`;return''};
const defaults={title:'SKOR Africa | African Sports Competition Data',description:'Follow African competitions, clubs, players, fixtures, results and sports stories on SKOR Africa.',image:'https://skor.africa/icon-512.png',type:'website'};
const staticMeta:Record<string,{title:string;description:string}>={
 '/':{title:'SKOR Africa | African Sports Competition Data',description:'Competition operations, player profiles, fixtures, results, media and permanent sports records for African sport.'},
 '/about':{title:'About SKOR Africa | African Sports Data Platform',description:'SKOR Africa gives African competitions, clubs, players and sporting records a permanent digital home.'},
 '/competitions':{title:'African Competition Directory | SKOR Africa',description:'Discover leagues, tournaments and multi-sport competitions registered on SKOR Africa.'},
 '/players':{title:'African Player Directory | SKOR Africa',description:'Discover public player profiles, competition history, match records and verified SKOR identities.'},
 '/clubs':{title:'African Football Club Directory | SKOR Africa',description:'Discover clubs, squads, results, trophies, news and official club pages on SKOR Africa.'},
 '/news':{title:'SKOR News: African campus and grassroots sport',description:'Match reports, features and analysis from African campus and grassroots sport, built from the official match record.'},
 '/media':{title:'African Sports Media | SKOR Africa',description:'Discover competition photography, player galleries, videos and sports media on SKOR Africa.'},
 '/match-centre':{title:'Live Match Centre | SKOR Africa',description:'Follow fixtures, results, match events and competition data across SKOR Africa.'},
 '/contact':{title:'Contact SKOR Africa',description:'Contact SKOR Africa about competition technology, sports data, media and partnerships.'},
 '/help':{title:'SKOR Africa Help Centre',description:'Help for players, organizers, clubs, contributors and supporters using SKOR Africa.'},
 '/privacy':{title:'Privacy Policy | SKOR Africa',description:'Read how SKOR Africa collects, uses and protects platform data.'},
 '/terms':{title:'Terms and Conditions | SKOR Africa',description:'Read the terms and conditions for using SKOR Africa.'},
};
type Meta={title:string;description:string;image:string;url:string;type:string;image_alt:string;updated_at?:string};
const finish=(canonical:string,patch:Partial<Meta>):Meta=>({title:clip(patch.title||defaults.title,120),description:clip(patch.description||defaults.description,240),image:absolute(patch.image)||defaults.image,url:`https://skor.africa${canonical}`,type:patch.type||defaults.type,image_alt:clip(patch.image_alt||patch.title||defaults.title,140),updated_at:patch.updated_at});
async function currentUser(req:Request){const token=clean(req.headers.get('authorization')).replace(/^Bearer\s+/i,'');if(!token)return null;const{data}=await db.auth.getUser(token);return data.user||null}
async function isAdmin(user:any){if(!user)return false;const{data}=await db.from('app_users').select('role').eq('email',String(user.email||'').toLowerCase()).maybeSingle();return ['admin','super_admin','superadmin'].includes(String(data?.role||'').toLowerCase())}
const issueList=(row:any)=>{const issues=[];if(!clean(row.title))issues.push('Missing title');if(!clean(row.description))issues.push('Missing description');if(!absolute(row.image)||absolute(row.image)===defaults.image)issues.push('Missing page image');if(!clean(row.canonical_path))issues.push('Missing canonical path');return issues};

const titleCase=(v:string)=>{const x=String(v||'').trim();if(!x||x!==x.toUpperCase()||!/[A-Z]/.test(x))return x;const common=new Set('cup the of and for in on league games open super inter youth women men boys girls city state campus season final finals'.split(' '));return x.split(/\s+/).map(w=>{const l=w.replace(/[^A-Za-z]/g,'');if(/\d/.test(w)||(l.length<=5&&!common.has(l.toLowerCase())))return w;return w[0]+w.slice(1).toLowerCase();}).join(' ');};

async function bySlugOrId(table:string,slugColumn:string,value:string,columns:string,publicColumn?:string){
  let slugQuery=db.from(table).select(columns).eq(slugColumn,value);
  if(publicColumn)slugQuery=slugQuery.eq(publicColumn,true);
  const {data:bySlug}=await slugQuery.limit(1).maybeSingle();
  if(bySlug)return bySlug;
  let idQuery=db.from(table).select(columns).eq('id',value);
  if(publicColumn)idQuery=idQuery.eq(publicColumn,true);
  const {data:byId}=await idQuery.limit(1).maybeSingle();
  return byId;
}

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 try{
  const body=await req.json().catch(()=>({})),action=clean(body.action)||'resolve',user=await currentUser(req);
  if(action==='track'){
   const session=clip(body.session_key,100),path=clip(body.canonical_path,500);if(!path)return json({success:false,error:'Page path is required'},400);
   if(session){const since=new Date(Date.now()-60000).toISOString();const{count}=await db.from('social_share_events').select('id',{count:'exact',head:true}).eq('session_key',session).eq('canonical_path',path).gte('created_at',since);if(Number(count||0)>=10)return json({success:true,data:{recorded:false,reason:'rate_limited'}})}
   const{error}=await db.from('social_share_events').insert({entity_type:clip(body.entity_type||'page',40),entity_id:clip(body.entity_id,150)||null,canonical_path:path,platform:clip(body.platform||'native',40),event_type:['share','copy','preview','referral_visit'].includes(clean(body.event_type))?clean(body.event_type):'share',user_id:user?.id||null,session_key:session||null,referrer:clip(body.referrer,500)||null,user_agent:clip(body.user_agent,500)||null,metadata:body.metadata&&typeof body.metadata==='object'?body.metadata:{}});if(error)throw error;return json({success:true,data:{recorded:true}});
  }
  if(action==='admin_save'){
   if(!await isAdmin(user))return json({success:false,error:'Admin access required'},403);
   const path=clean(body.canonical_path);if(!path.startsWith('/'))return json({success:false,error:'Canonical path must start with /'},400);
   const row={entity_type:clean(body.entity_type),entity_id:clean(body.entity_id),canonical_path:path,custom_title:clip(body.custom_title,120)||null,custom_description:clip(body.custom_description,240)||null,custom_image_url:absolute(body.custom_image_url)||null,auto_card_enabled:body.auto_card_enabled!==false,image_version:Math.max(1,Number(body.image_version)||1),updated_at:new Date().toISOString(),updated_by:user.id};
   const{data,error}=await db.from('social_page_metadata').upsert(row,{onConflict:'entity_type,entity_id'}).select('*').single();if(error)throw error;return json({success:true,data});
  }
  if(action==='admin_refresh'){
   if(!await isAdmin(user))return json({success:false,error:'Admin access required'},403);
   const{data:existing,error:readError}=await db.from('social_page_metadata').select('*').eq('id',clean(body.id)).single();if(readError)throw readError;
   const issues=issueList({title:existing.custom_title||'auto',description:existing.custom_description||'auto',image:existing.custom_image_url||(!existing.auto_card_enabled?defaults.image:'https://skor.africa/social-card.php'),canonical_path:existing.canonical_path});
   const{data,error}=await db.from('social_page_metadata').update({image_version:Number(existing.image_version||1)+1,health_status:issues.length?'warning':'healthy',health_issues:issues,last_checked_at:new Date().toISOString(),updated_at:new Date().toISOString(),updated_by:user.id}).eq('id',existing.id).select('*').single();if(error)throw error;return json({success:true,data});
  }
  if(action==='admin_health'){
   if(!await isAdmin(user))return json({success:false,error:'Admin access required'},403);
   const [competitions,tournaments,clubs,players,matches,articles,overrides]=await Promise.all([
    db.from('competitions').select('id,name,slug,description,seo_title,seo_description,share_image_url,banner_url,logo_url,updated_at').eq('is_public',true).limit(500),
    db.from('tournaments').select('id,name,slug,description,banner_url,logo_url,updated_at').eq('is_public',true).limit(500),
    db.from('clubs').select('id,name,slug,description,seo_title,seo_description,logo_url,updated_at').eq('is_public',true).limit(500),
    db.from('player_profiles').select('id,public_slug,full_name,bio,seo_title,seo_description,cover_url,photo_url,updated_at').eq('is_public',true).limit(1000),
    db.from('single_match_events').select('id,event_slug,event_name,home_team_name,away_team_name,description,poster_url,banner_url,updated_at').eq('is_public',true).limit(500),
    db.from('blog_posts').select('id,slug,title,excerpt,seo_title,seo_description,cover_image,cover_image_url,updated_at').eq('status','Published').limit(500),
    db.from('social_page_metadata').select('*').order('updated_at',{ascending:false}),
   ]);
   const rows:any[]=[];const add=(entity_type:string,entity_id:string,canonical_path:string,title:any,description:any,image:any,updated_at:any)=>{const issues=issueList({title,description,image,canonical_path});rows.push({entity_type,entity_id,canonical_path,title:clip(title,120),description:clip(description,240),image:absolute(image)||defaults.image,updated_at,health_status:issues.length?'warning':'healthy',health_issues:issues})};
   for(const x of competitions.data||[])add('competition',x.id,`/competition/${x.slug}`,x.seo_title||x.name,x.seo_description||x.description,x.share_image_url||x.banner_url||x.logo_url,x.updated_at);
   for(const x of tournaments.data||[])add('tournament',x.id,`/tournament/${x.slug||x.id}`,x.name,x.description,x.banner_url||x.logo_url,x.updated_at);
   for(const x of clubs.data||[])add('club',x.id,`/club/${x.slug}`,x.seo_title||x.name,x.seo_description||x.description,x.logo_url,x.updated_at);
   for(const x of players.data||[])add('player',x.id,`/athlete/${x.public_slug||x.id}`,x.seo_title||x.full_name,x.seo_description||x.bio,x.cover_url||x.photo_url,x.updated_at);
   for(const x of matches.data||[])add('match',x.id,`/match/${x.event_slug||x.id}`,x.event_name||`${x.home_team_name} vs ${x.away_team_name}`,x.description,x.poster_url||x.banner_url,x.updated_at);
   for(const x of articles.data||[])add('article',x.id,`/news/${x.slug||x.id}`,x.seo_title||x.title,x.seo_description||x.excerpt,x.cover_image||x.cover_image_url,x.updated_at);
   const overrideMap=new Map((overrides.data||[]).map((x:any)=>[`${x.entity_type}:${x.entity_id}`,x]));for(const row of rows){const o:any=overrideMap.get(`${row.entity_type}:${row.entity_id}`);if(o){row.override=o;row.title=o.custom_title||row.title;row.description=o.custom_description||row.description;row.image=o.custom_image_url||row.image;row.health_issues=issueList({...row,canonical_path:o.canonical_path||row.canonical_path});row.health_status=row.health_issues.length?'warning':'healthy'}}
   return json({success:true,data:{rows,summary:{total:rows.length,healthy:rows.filter(x=>x.health_status==='healthy').length,warning:rows.filter(x=>x.health_status!=='healthy').length,default_images:rows.filter(x=>x.image===defaults.image).length}}});
  }
  const rawPath=clean(body.path)||'/',rawQuery=clean(body.query),params=new URLSearchParams(rawQuery),parts=rawPath.split('/').filter(Boolean),head=parts[0]||'',key=decodeURIComponent(parts[1]||'');
  let meta:Meta=finish(rawPath+(rawQuery?`?${rawQuery}`:''),staticMeta[rawPath]||{});
  let entityType='page',entityId=rawPath;let matchCard:any=null;let playerCard:any=null;let noindex=false;
  if(head==='competition'&&key){
   const r=await bySlugOrId('competitions','slug',key,'id,name,slug,description,logo_url,banner_url,share_image_url,seo_title,seo_description,location_city,location_state,updated_at','is_public');
   if(r){entityType='competition';entityId=r.id;meta=finish(`/competition/${r.slug}`,{title:r.seo_title||`${r.name} | SKOR Africa`,description:r.seo_description||r.description||`Fixtures, results, teams, players and history for ${r.name}.`,image:r.share_image_url||r.banner_url||r.logo_url,image_alt:`${r.name} competition`,updated_at:r.updated_at});}
  }else if(head==='tournament'){
   const id=clean(params.get('id')||params.get('slug')||key);
   if(id){const r=await bySlugOrId('tournaments','slug',id,'id,name,slug,description,logo_url,banner_url,sport,status,start_date,end_date,location_city,location_state,updated_at','is_public');if(r){entityType='tournament';entityId=r.id;meta=finish(`/tournament/${r.slug||r.id}`,{title:`${r.name} | Fixtures, Results and Standings`,description:r.description||`Follow ${r.name} on SKOR Africa. View fixtures, results, standings, teams and players.`,image:r.banner_url||r.logo_url,image_alt:r.name,updated_at:r.updated_at});}}
  }else if((head==='club'||head==='clubs'||(head==='site'&&parts[1]==='club'))){
   const slug=head==='site'?decodeURIComponent(parts[2]||''):key;
   if(slug){const r=await bySlugOrId('clubs','slug',slug,'id,name,slug,description,logo_url,seo_title,seo_description,city,state,total_matches,total_wins,total_trophies,updated_at','is_public');if(r){entityType='club';entityId=r.id;const {data:s}=await db.from('club_site_settings').select('hero_image_url,logo_url,seo_title,seo_description,updated_at').eq('club_id',r.id).eq('is_public',true).limit(1).maybeSingle();meta=finish(`/club/${r.slug}`,{title:s?.seo_title||r.seo_title||`${r.name} | SKOR Africa`,description:s?.seo_description||r.seo_description||r.description||`Follow ${r.name}, match results, squad, statistics and club news on SKOR Africa.`,image:s?.hero_image_url||s?.logo_url||r.logo_url,image_alt:`${r.name} football club`,updated_at:s?.updated_at||r.updated_at});}}
  }else if((head==='athlete'||head==='players')&&key||(head==='player'&&clean(params.get('id')))){
   const columns='id,public_slug,full_name,bio,photo_url,cover_url,seo_title,seo_description,primary_position,current_team,nationality,career_appearances,career_goals,updated_at';
   const ref=head==='player'?clean(params.get('id')):key;
   let r=await bySlugOrId('player_profiles','public_slug',ref,columns,'is_public');
   if(!r){const {data:old}=await db.from('player_profiles').select(columns).eq('is_public',true).contains('previous_slugs',[ref]).limit(1).maybeSingle();r=old}
   if(!r){const suffix=ref.match(/-([a-z0-9]{6})$/i)?.[1];if(suffix){const fallback=await db.from('player_profiles').select(columns).eq('is_public',true).ilike('public_slug',`%-${suffix}`).limit(1).maybeSingle();r=fallback.data}}
   if(r){entityType='player';entityId=r.id;
    // Athlete page: "Name · Position · Team | SKOR Africa" and a player card for the 1200×630 image.
    const {data:ap}=await db.rpc('athlete_profile',{p_ref:r.id});
    const pf=ap?.profile||{},tt=ap?.totals||{};const nm=ap?.display_name||titleCase(r.full_name||'');
    const tabs=['matches','career','stats','honours','media','news'];const tab=head==='athlete'&&tabs.includes(String(parts[2]||''))?String(parts[2]):'';
    const pos=pf.position||r.primary_position||'',team=pf.team||r.current_team||'';
    const rating=tt.rating!=null?Number(tt.rating).toFixed(1):null;
    const facts=[`${Number(tt.apps||0)} apps`,`${Number(tt.g||0)} goal${Number(tt.g||0)===1?'':'s'}`,`${Number(tt.a||0)} assist${Number(tt.a||0)===1?'':'s'}`,rating?`${rating} average SKOR rating`:null].filter(Boolean).join(', ');
    const off=(ap?.awards||[]).filter((x:any)=>x.kind==='official');const top=off.find((x:any)=>/golden boot|top scorer/i.test(x.label))||off[0];
    const keeper=/\b(gk|goal ?keeper|keeper)\b/i.test(pos);
    meta=finish(`/athlete/${r.public_slug||r.id}${tab?`/${tab}`:''}`,{title:r.seo_title||`${[nm,tab?tab[0].toUpperCase()+tab.slice(1):null,pos,team].filter(Boolean).join(' · ')} | SKOR Africa`,description:r.seo_description||`${nm}${pos?`, ${pos.toLowerCase()}`:''}${team?` for ${team}`:''}: ${facts}. Match-by-match record on SKOR Africa.`,image:ap?.cutout||r.photo_url||r.cover_url,image_alt:`${nm} player card`,type:'profile',updated_at:r.updated_at});
    playerCard={name:nm,position:pos||null,number:pf.number||null,team:team||null,competition:pf.competition||null,photo:ap?.cutout||r.photo_url||null,rating,honour:top?`${top.label}`:null,honour_comp:top?.tournament||null,verified:Number(tt.apps||0)>0,stats:keeper?[['Apps',tt.apps||0],['Clean sheets',tt.cs||0],['Saves',tt.saves||0],['MOTM',tt.motm||0]]:[['Apps',tt.apps||0],['Goals',tt.g||0],['Assists',tt.a||0],['MOTM',tt.motm||0]]};
    if(ap?.settings?.search_hidden)noindex=true;
   }
  }else if(head==='matches'&&key){
   // Readable match addresses (/matches/<slug>) and old UUID links both resolve; the card shows the score.
   let id=key;const {data:sl}=await db.from('match_public_slugs').select('match_id,slug').eq('slug',key.toLowerCase()).limit(1).maybeSingle();if(sl)id=sl.match_id;
   const {data:m}=await db.from('matches').select('id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,round_name,venue,tournament_id,home_team_id,away_team_id,updated_at,is_public').eq('id',id).limit(1).maybeSingle();
   if(m&&m.is_public!==false&&m.home_team_name&&m.away_team_name){
    const {data:cur}=await db.from('match_public_slugs').select('slug').eq('match_id',m.id).eq('is_current',true).limit(1).maybeSingle();
    const {data:t}=m.tournament_id?await db.from('tournaments').select('name').eq('id',m.tournament_id).maybeSingle():{data:null};
    const {data:logos}=await db.from('teams').select('id,logo_url').in('id',[m.home_team_id,m.away_team_id].filter(Boolean));
    const done=/complet|finish|ft|full/i.test(m.status||'');const comp=titleCase(t?.name||'');
    const score=done&&m.home_score!=null&&m.away_score!=null?`${m.home_score}–${m.away_score}`:'vs';
    entityType='match';entityId=m.id;
    meta=finish(`/matches/${cur?.slug||m.id}`,{title:`${m.home_team_name} ${score} ${m.away_team_name}${comp?` | ${comp}`:''}`,description:`${done?'Full time':'Match'}: ${m.home_team_name} ${score} ${m.away_team_name}${m.round_name?`, ${m.round_name}`:''}${comp?`, ${comp}`:''}. Timeline, lineups, ratings and stats on SKOR Africa.`,type:'website',updated_at:m.updated_at});
    matchCard={home:m.home_team_name,away:m.away_team_name,home_score:done?m.home_score:null,away_score:done?m.away_score:null,status:done?'FT':(m.match_time&&!/^00:00/.test(m.match_time)?String(m.match_time).slice(0,5):'Time TBA'),date:m.match_date,round:m.round_name||null,competition:comp||null,home_logo:(logos||[]).find((x:any)=>x.id===m.home_team_id)?.logo_url||null,away_logo:(logos||[]).find((x:any)=>x.id===m.away_team_id)?.logo_url||null};
   }
  }else if((head==='blog'||head==='news')&&key&&!['competition','tag','author','magazine','archive','reports','search','preview','how-skor-ratings-work','football','match-reports','campus-sport','grassroots','athletics','features','analysis'].includes(key)){
   const r=await bySlugOrId('blog_posts','slug',key,'id,slug,title,subtitle,excerpt,content,cover_image,cover_image_url,seo_title,seo_description,status,published_at,updated_at');
   if(r&&String(r.status).toLowerCase()==='published'){entityType='article';entityId=r.id;meta=finish(`/news/${r.slug||r.id}`,{title:r.seo_title||`${r.title} | SKOR Africa`,description:r.seo_description||r.excerpt||r.subtitle||clip(r.content,220),image:r.cover_image||r.cover_image_url,image_alt:r.title,type:'article',updated_at:r.updated_at||r.published_at});}
  }else if(head==='match-event'||head==='match'){
   const id=clean(head==='match'?key:(params.get('id')||params.get('slug')));if(id){const r=await bySlugOrId('single_match_events','event_slug',id,'id,event_name,event_slug,home_team_name,away_team_name,home_score,away_score,status,kickoff_datetime,venue_name,venue_city,banner_url,poster_url,description,is_public,updated_at','is_public');if(r){entityType='match';entityId=r.id;const score=r.home_score!=null&&r.away_score!=null?` ${r.home_score}-${r.away_score}`:'';meta=finish(`/match/${r.event_slug||r.id}`,{title:`${r.home_team_name||'Home'} vs ${r.away_team_name||'Away'}${score} | SKOR Africa`,description:r.description||`${r.home_team_name||'Home'} vs ${r.away_team_name||'Away'}${score}. Follow the match on SKOR Africa.`,image:r.poster_url||r.banner_url,image_alt:`${r.home_team_name} vs ${r.away_team_name}`,type:'article',updated_at:r.updated_at});}}
  }else if(head==='user'&&key){
   let {data:r}=await db.from('public_user_profiles').select('user_id,public_slug,display_name,avatar_url,position,bio,country,state,city,is_public,updated_at').eq('public_slug',key).eq('is_public',true).limit(1).maybeSingle();if(!r){const result=await db.from('public_user_profiles').select('user_id,public_slug,display_name,avatar_url,position,bio,country,state,city,is_public,updated_at').eq('user_id',key).eq('is_public',true).limit(1).maybeSingle();r=result.data}if(r)meta=finish(`/user/${r.public_slug}`,{title:`${r.display_name} | SKOR Africa`,description:r.bio||`${r.display_name}'s public supporter profile on SKOR Africa.`,image:r.avatar_url,image_alt:r.display_name,type:'profile',updated_at:r.updated_at});
  }
  const canonicalPath=new URL(meta.url).pathname;const{data:override}=await db.from('social_page_metadata').select('*').eq('entity_type',entityType).eq('entity_id',entityId).maybeSingle();
  const sourceImage=override?.custom_image_url||meta.image;meta.title=override?.custom_title||meta.title;meta.description=override?.custom_description||meta.description;if(override?.canonical_path)meta.url=`https://skor.africa${override.canonical_path}`;
  if(!body.card_source&&override?.auto_card_enabled!==false){const version=Number(override?.image_version||1);meta.image=`https://skor.africa/social-card.php?path=${encodeURIComponent(new URL(meta.url).pathname)}&v=${version}${matchCard?`&s=${matchCard.home_score??'x'}-${matchCard.away_score??'x'}`:''}${playerCard?`&s=${playerCard.stats.map((x:any)=>x[1]).join('-')}-${playerCard.rating??'x'}`:''}`;}
  return json({success:true,data:{...meta,...(matchCard?{match_card:matchCard}:{}),...(playerCard?{player_card:playerCard}:{}),...(noindex?{robots:'noindex,follow'}:{}),source_image:sourceImage,entity_type:entityType,entity_id:entityId,canonical_path:override?.canonical_path||canonicalPath,image_version:Number(override?.image_version||1),auto_card_enabled:override?.auto_card_enabled!==false}});
 }catch(error){return json({success:false,error:error?.message||String(error),data:finish('/',{})},500)}
});
