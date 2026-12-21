import { createClient } from 'npm:@supabase/supabase-js@2.107.0';
const env = (k: string) => (Deno.env.get(k) || '').trim();
const base = env('SUPABASE_URL');
const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
const db = createClient(base, serviceKey);
const graph = `https://graph.facebook.com/${env('META_GRAPH_VERSION') || 'v26.0'}`;
const callback = `${base}/functions/v1/newsroom-social`;
const site = 'https://skor.africa';
const cors = {'Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, GET, OPTIONS','Vary':'Origin'};
const json = (v: unknown, status=200) => new Response(JSON.stringify(v), {status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const hash = async(s:string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
async function crypt(value:string, decrypt=false) {
 const raw=env('SOCIAL_TOKEN_KEY'); if(!raw) throw new Error('Social token encryption is not configured');
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),{name:'AES-GCM'},false,['encrypt','decrypt']);
 if(decrypt){ const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0)); return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12))); }
 const iv=crypto.getRandomValues(new Uint8Array(12)); const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv,...cipher));
}
class MetaError extends Error { constructor(public code:number,public transient:boolean){super(`Meta rejected the request (code ${code}). Check account permissions and media requirements.`);} }
async function meta(path:string,token:string,params:Record<string,string>={},method='GET') {
 const u=new URL(`${graph}/${path}`); const body=new URLSearchParams(params);
 if(method==='GET') u.search=body.toString();
 const r=await fetch(u,{method,headers:{Authorization:`Bearer ${token}`},body:method==='GET'?undefined:body,signal:AbortSignal.timeout(25000)});
 const data=await r.json(); if(!r.ok||data.error) throw new MetaError(data.error?.code||r.status,Boolean(data.error?.is_transient)||r.status===429);
 return data;
}
async function checked(p:PromiseLike<any>) { const r=await p; if(r.error) throw new Error('Database operation failed'); return r.data; }
async function user(req:Request) {
 const auth=req.headers.get('authorization')||'';
 const client=createClient(base,env('SUPABASE_ANON_KEY')||JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}').default,{global:{headers:{Authorization:auth}}});
 const {data,error}=await client.auth.getUser(); if(error||!data.user) throw new Error('Sign in required');
 const role=await client.rpc('newsroom_my_role'); if(role.error||!['editor','publisher'].includes(role.data?.role)) throw new Error('Newsroom editor access required');
 return {id:data.user.id,role:role.data.role};
}
async function pages(token:string) {
 let after=''; const rows:any[]=[];
 for(let i=0;i<20;i++) { const data=await meta('me/accounts',token,{fields:'id,name,access_token,instagram_business_account{id,username}',limit:'100',...(after?{after}:{})}); rows.push(...data.data); if(!data.paging?.next) break; after=data.paging.cursors.after; }
 return rows;
}
async function jobUpdate(id:string,patch:Record<string,unknown>) {await checked(db.from('social_publish_jobs').update(patch).eq('id',id));}
async function processJob() {
 const rows=await checked(db.rpc('social_claim_job')); const job=rows?.[0]; if(!job) return {idle:true};
 let sending=false;
 try {
  const connection=await checked(db.from('social_connections').select('*').eq('platform',job.platform).maybeSingle());
  const post=await checked(db.from('blog_posts').select('status,slug').eq('id',job.post_id).maybeSingle());
  if(!connection?.enabled||connection.account_id!==job.account_id||post?.status?.toLowerCase()!=='published') {await jobUpdate(job.id,{status:'cancelled',error:'Account disconnected, changed, or story unpublished'}); return {cancelled:true};}
  const token=await crypt(connection.token_cipher,true);
  const articleUrl=`${site}/blog/${post.slug}`;
  if(job.platform==='facebook') {
   sending=true;
   const result=await meta(`${connection.account_id}/feed`,token,{message:job.caption,link:articleUrl},'POST');
   await jobUpdate(job.id,{status:'published',remote_id:result.id,remote_url:`https://www.facebook.com/${result.id}`,published_at:new Date().toISOString(),error:null});
  } else {
   if(!job.image_url||!job.image_url.startsWith('https://')) throw new Error('Instagram requires a public HTTPS JPEG image.');
   if(job.caption.length>2200) throw new Error('Instagram caption exceeds 2,200 characters.');
   let container=job.container_id;
   if(!container) {
    const result=await meta(`${connection.account_id}/media`,token,{image_url:job.image_url,caption:job.caption,...(job.image_alt?{alt_text:job.image_alt}:{})},'POST');
    container=result.id; await jobUpdate(job.id,{container_id:container});
   }
   const state=await meta(container,token,{fields:'status_code'});
   if(state.status_code==='IN_PROGRESS') { if(job.attempts>=20) throw new Error('Instagram image processing timed out.'); await jobUpdate(job.id,{status:'waiting',available_at:new Date(Date.now()+60000).toISOString()}); return {waiting:true}; }
   if(state.status_code==='PUBLISHED') {await jobUpdate(job.id,{status:'uncertain',error:'Instagram reports this container as published. Check the account before taking further action.'}); return {uncertain:true};}
   if(state.status_code!=='FINISHED') throw new Error('Instagram could not process this image. Use a JPEG within Instagram size and aspect-ratio limits.');
   sending=true;
   const result=await meta(`${connection.account_id}/media_publish`,token,{creation_id:container},'POST');
   await jobUpdate(job.id,{status:'published',remote_id:result.id,published_at:new Date().toISOString(),error:null});
   // A permalink lookup failing must never trigger a second publish.
   try { const media=await meta(result.id,token,{fields:'permalink'}); await jobUpdate(job.id,{remote_url:media.permalink}); } catch { /* ID remains recorded */ }
  }
  return {published:true};
 } catch(e) {
  const uncertain=sending && !(e instanceof MetaError);
  const retry=!uncertain && e instanceof MetaError && e.transient && job.attempts<5;
  await jobUpdate(job.id,{status:uncertain?'uncertain':retry?'queued':'failed',error:uncertain?'Delivery outcome unknown. Check the social account before taking further action.':e instanceof MetaError?e.message:e instanceof Error&& !sending? e.message:'Publishing failed',available_at:new Date(Date.now()+Math.min(3600000,60000*2**job.attempts)).toISOString()});
  return {failed:true,uncertain};
 }
}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS') return new Response(null,{headers:cors});
 const u=new URL(req.url);
 try {
  if(req.method==='GET') {
   const state=u.searchParams.get('state')||''; if(!state) return json({error:'Missing OAuth state'},400);
   const session=await checked(db.from('social_oauth_sessions').update({consumed:true}).eq('state_hash',await hash(state)).eq('consumed',false).gt('expires_at',new Date().toISOString()).select('*').maybeSingle());
   if(!session) return json({error:'Connection request expired or already used'},400);
   if(u.searchParams.has('error')) return Response.redirect(`${site}/admin/newsroom?social_error=denied`,303);
   const code=u.searchParams.get('code'); if(!code) return json({error:'Missing authorization code'},400);
   const params=new URLSearchParams({client_id:env('META_APP_ID'),client_secret:env('META_APP_SECRET'),redirect_uri:callback,code});
   const response=await fetch(`${graph}/oauth/access_token`,{method:'POST',body:params}); const token=await response.json();
   if(!response.ok||!token.access_token) throw new Error('Meta authorization failed');
   const exchange=await fetch(`${graph}/oauth/access_token`,{method:'POST',body:new URLSearchParams({grant_type:'fb_exchange_token',client_id:env('META_APP_ID'),client_secret:env('META_APP_SECRET'),fb_exchange_token:token.access_token})}); const long=await exchange.json();
   if(!exchange.ok||!long.access_token) throw new Error('Meta token exchange failed');
   await checked(db.from('social_oauth_sessions').update({token_cipher:await crypt(long.access_token)}).eq('state_hash',await hash(state)));
   return new Response(null,{status:303,headers:{Location:`${site}/admin/newsroom?social_session=${encodeURIComponent(state)}`,'Referrer-Policy':'no-referrer','Cache-Control':'no-store'}});
  }
  if(req.method!=='POST') return json({error:'Method not allowed'},405);
  const body=await req.json();
  if(body.action==='process') {
   if(!env('SOCIAL_WORKER_SECRET')||req.headers.get('authorization')!==`Bearer ${env('SOCIAL_WORKER_SECRET')}`) return json({error:'Unauthorized'},401);
   return json(await processJob());
  }
  const actor=await user(req);
  const publisher=()=>{if(actor.role!=='publisher') throw new Error('Publisher access required');};
  if(body.action==='status') {
   const connections=await checked(db.from('social_connections').select('platform,account_id,account_name,enabled,auto_share,connected_at'));
   const jobs=await checked(db.from('social_publish_jobs').select('id,post_id,platform,status,caption,image_url,remote_url,error,created_at').order('created_at',{ascending:false}).limit(50));
   return json({connections,jobs,configured:Boolean(env('META_APP_ID')&&env('META_APP_SECRET')&&env('SOCIAL_TOKEN_KEY')&&env('SOCIAL_WORKER_SECRET'))});
  }
  if(body.action==='connect') {
   publisher(); if(!env('META_APP_ID')||!env('META_APP_SECRET')||!env('SOCIAL_TOKEN_KEY')) throw new Error('Configure the Meta app and encryption secrets before connecting.');
   const state=crypto.randomUUID()+crypto.randomUUID();
   await checked(db.from('social_oauth_sessions').delete().lt('expires_at',new Date().toISOString()));
   await checked(db.from('social_oauth_sessions').insert({state_hash:await hash(state),user_id:actor.id,expires_at:new Date(Date.now()+600000).toISOString()}));
   const p=new URLSearchParams({client_id:env('META_APP_ID'),redirect_uri:callback,state,response_type:'code',override_default_response_type:'true',config_id:env('META_CONFIG_ID')||'1207739351941392'});
   return json({url:`https://www.facebook.com/${env('META_GRAPH_VERSION')||'v26.0'}/dialog/oauth?${p}`});
  }
  if(['pages','select'].includes(body.action)) {
   publisher(); const stateHash=await hash(String(body.session||''));
   const session=await checked(db.from('social_oauth_sessions').select('*').eq('state_hash',stateHash).eq('user_id',actor.id).gt('expires_at',new Date().toISOString()).maybeSingle());
   if(!session?.token_cipher) throw new Error('Connection session expired. Connect again.');
   const list=await pages(await crypt(session.token_cipher,true));
   if(body.action==='pages') return json({pages:list.map(p=>({id:p.id,name:p.name,instagram:p.instagram_business_account?.username}))});
   const page=list.find(p=>p.id===body.page_id); if(!page) throw new Error('Page is not available to this account');
   const token=await crypt(page.access_token);
   await checked(db.from('social_connections').upsert({platform:'facebook',account_id:page.id,account_name:page.name,token_cipher:token,connected_by:actor.id,connected_at:new Date().toISOString(),enabled:false,auto_share:false}));
   if(page.instagram_business_account) await checked(db.from('social_connections').upsert({platform:'instagram',account_id:page.instagram_business_account.id,account_name:page.instagram_business_account.username,token_cipher:token,connected_by:actor.id,connected_at:new Date().toISOString(),enabled:false,auto_share:false}));
   else await checked(db.from('social_connections').delete().eq('platform','instagram'));
   await checked(db.from('social_oauth_sessions').delete().eq('state_hash',stateHash));
   return json({ok:true});
  }
  if(body.action==='settings') {
   publisher(); if(!['facebook','instagram'].includes(body.platform)) throw new Error('Invalid platform');
   await checked(db.from('social_connections').update({enabled:body.enabled===true,auto_share:body.auto_share===true}).eq('platform',body.platform)); return json({ok:true});
  }
  if(body.action==='disconnect') {
   publisher(); await checked(db.from('social_connections').delete().eq('platform',body.platform));
   await checked(db.from('social_publish_jobs').update({status:'cancelled',error:'Account disconnected'}).eq('platform',body.platform).in('status',['queued','waiting'])); return json({ok:true});
  }
  if(body.action==='post_status') {
   const id=String(body.post_id||''); if(!id) throw new Error('Missing story');
   const jobs=await checked(db.from('social_publish_jobs').select('id,platform,status,caption,image_url,remote_url,error,created_at,published_at').eq('post_id',id));
   const connections=await checked(db.from('social_connections').select('platform,enabled,auto_share,account_name'));
   return json({jobs,connections:connections.map((c:any)=>({platform:c.platform,enabled:c.enabled,auto_share:c.auto_share,account_name:c.account_name}))});
  }
  if(body.action==='share_now') {
   // Manual, one-story share. The scheduled worker delivers it within about a minute.
   publisher();
   const platform=String(body.platform||''); if(!['facebook','instagram'].includes(platform)) throw new Error('Invalid platform');
   const connection=await checked(db.from('social_connections').select('platform,account_id,enabled').eq('platform',platform).maybeSingle());
   if(!connection) throw new Error(`Connect ${platform==='instagram'?'Instagram':'Facebook'} in Social publishing first.`);
   if(!connection.enabled) throw new Error(`Publishing to ${platform==='instagram'?'Instagram':'Facebook'} is switched off in Social publishing.`);
   const post=await checked(db.from('blog_posts').select('id,status,slug,title,excerpt,cover_image,cover_image_url,cover_image_alt,updated_at').eq('id',String(body.post_id||'')).maybeSingle());
   if(!post) throw new Error('Story not found');
   if(String(post.status||'').toLowerCase()!=='published'||!post.slug) throw new Error('Publish the story on SKOR before sharing it.');
   const existing=await checked(db.from('social_publish_jobs').select('id,status').eq('post_id',post.id).eq('platform',platform).maybeSingle());
   if(existing&&['published','uncertain'].includes(existing.status)) throw new Error(existing.status==='published'?'This story is already on '+(platform==='instagram'?'Instagram':'Facebook')+'.':'A previous attempt may have posted. Check the account before trying again.');
   if(existing&&['queued','waiting','processing'].includes(existing.status)) throw new Error('This story is already being shared.');
   let caption=String(body.caption||'').trim();
   if(!caption) { caption=post.title+(post.excerpt?`\n\n${post.excerpt}`:''); if(platform==='instagram') caption=caption.slice(0,2100)+'\n\nRead the full story through the link in our bio.'; }
   if(caption.length>2200) throw new Error('Caption is longer than 2,200 characters.');
   const cards=['window','fade','story','lime'];
   const card=String(body.card||'window');
   const own=String(body.image_url||'').trim();
   if(own&&!own.startsWith('https://')) throw new Error('The image must be a public https:// link.');
   const version=Math.floor(new Date(post.updated_at||Date.now()).getTime()/1000);
   const image=own||(platform==='instagram'&&card!=='cover'?`${site}/news-card.php?slug=${encodeURIComponent(post.slug)}&t=${cards.includes(card)?card:'window'}&v=${version}`:(post.cover_image_url||post.cover_image||null));
   if(platform==='instagram'&&!image) throw new Error('Instagram needs an image. Pick a card design or add a featured image.');
   const row={caption,image_url:image,image_alt:post.cover_image_alt||null,article_url:`${site}/news/${post.slug}`,account_id:connection.account_id,status:'queued',attempts:0,available_at:new Date().toISOString(),error:null,container_id:null,remote_id:null,remote_url:null,published_at:null};
   if(existing) await checked(db.from('social_publish_jobs').update(row).eq('id',existing.id).in('status',['failed','cancelled']));
   else await checked(db.from('social_publish_jobs').insert({...row,post_id:post.id,platform}));
   return json({ok:true,queued:true});
  }
  if(body.action==='retry') {
   await checked(db.from('social_publish_jobs').update({status:'queued',attempts:0,available_at:new Date().toISOString(),error:null,container_id:null}).eq('id',body.id).eq('status','failed')); return json({ok:true});
  }
  return json({error:'Unknown action'},400);
 } catch(e) { return json({error:e instanceof MetaError?e.message:e instanceof Error?e.message:'Request failed'},400); }
});
