import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
  'Access-Control-Allow-Methods':'POST,OPTIONS',
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json'}});
const text=(value:unknown)=>String(value??'').trim();
const admin=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});

async function currentUser(req:Request){
  const token=text(req.headers.get('authorization')).replace(/^Bearer\s+/i,'');
  if(!token)return null;
  const {data}=await admin.auth.getUser(token);
  return data.user||null;
}
async function isAdmin(user:any){
  if(!user)return false;
  const {data}=await admin.from('app_users').select('role').eq('email',String(user.email||'').toLowerCase()).maybeSingle();
  return ['admin','super_admin','superadmin'].includes(String(data?.role||'').toLowerCase());
}
async function settings(){
  const {data}=await admin.from('platform_configs').select('key,value').in('key',['revenue_system_enabled','subscription_checkout_enabled','subscription_grace_days']);
  return Object.fromEntries((data||[]).map((row:any)=>[row.key,row.value]));
}
// Plan audience (organizer / athlete / fan). A user keeps one subscription row per audience, so buying SKOR+
// never replaces an organiser plan.
async function planAudiences(){
  const {data}=await admin.from('subscription_plans').select('code,audience');
  return Object.fromEntries((data||[]).map((row:any)=>[String(row.code).toLowerCase(),row.audience||'organizer']));
}
async function subscriptionRows(user:any){
  const {data}=await admin.from('organizer_subscriptions').select('*')
    .or(`user_id.eq.${user.id},organizer_email.eq.${user.email},user_email.eq.${user.email}`)
    .order('created_at',{ascending:false}).limit(20);
  return data||[];
}
const planOf=(row:any)=>String(row?.plan_code||row?.plan||'free').toLowerCase();
async function activeSubscriptions(user:any){
  if(!user)return [];
  const now=Date.now();
  const cfg=await settings();
  const grace=Number(cfg.subscription_grace_days||0)*86400000;
  return (await subscriptionRows(user)).filter((row:any)=>{
    if(!['active','trial'].includes(String(row.status||'').toLowerCase()))return false;
    const end=row.expires_at||row.current_period_end;
    return !end||new Date(end).getTime()+grace>=now;
  });
}
// The organiser subscription (kept as `subscription` for the existing organiser pricing page).
async function activeSubscription(user:any,audience='organizer'){
  const [rows,aud]=await Promise.all([activeSubscriptions(user),planAudiences()]);
  return rows.find((row:any)=>(aud[planOf(row)]||'organizer')===audience)||null;
}
async function entitlement(user:any,featureKey:string,entityType?:string,entityId?:string,record=true){
  const cfg=await settings();
  const {data:feature}=await admin.from('revenue_feature_config').select('*').eq('feature_key',featureKey).maybeSingle();
  let allowed=true,reason='available',planCode='free',subscription=null;
  if(cfg.revenue_system_enabled!=='true')reason='revenue_system_disabled';
  else if(!feature)reason='feature_not_configured';
  else if(!feature.is_enabled)reason='feature_gate_disabled';
  else if(!feature.requires_subscription)reason='no_subscription_required';
  else if(!user){allowed=false;reason='sign_in_required';}
  else if(await isAdmin(user)){reason='admin_access';planCode='admin';}
  else{
    const rows=await activeSubscriptions(user);
    const plans=Array.isArray(feature.allowed_plans)?feature.allowed_plans.map((p:any)=>String(p).toLowerCase()):[];
    const match=rows.find((row:any)=>plans.includes(planOf(row)));
    subscription=match||rows[0]||null;
    planCode=subscription?planOf(subscription):'free';
    if(!rows.length){allowed=false;reason='subscription_required';}
    else if(!match){allowed=false;reason='plan_upgrade_required';}
    else reason='subscription_active';
  }
  if(record&&user)await admin.from('feature_usage_events').insert({user_id:user.id,feature_key:featureKey,entity_type:entityType||null,entity_id:entityId||null,plan_code:planCode,allowed,reason});
  return {allowed,reason,plan_code:planCode,subscription,feature,revenue_enabled:cfg.revenue_system_enabled==='true'};
}
async function paystackKey(){
  const env=Deno.env.get('PAYSTACK_SECRET_KEY')||'';
  if(env)return env;
  const {data}=await admin.rpc('get_platform_integration_secret',{p_integration:'paystack',p_secret_key:'SECRET_KEY'});
  return text(data);
}

Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  try{
    const body=await req.json().catch(()=>({}));
    const action=text(body.action);
    const user=await currentUser(req);
    if(action==='config'){
      const [cfg,plans,features]=await Promise.all([
        settings(),
        admin.from('subscription_plans').select('*').eq('is_active',true).order('display_order'),
        admin.from('revenue_feature_config').select('*').order('revenue_product').order('name'),
      ]);
      const allPlans=plans.data||[];
      const shown=body.include_all===true?allPlans:allPlans.filter((plan:any)=>(plan.audience||'organizer')==='organizer');
      const subs=user?await activeSubscriptions(user):[];
      return json({success:true,data:{settings:cfg,plans:shown,features:features.data||[],subscription:user?await activeSubscription(user):null,subscriptions:subs.map((row:any)=>({plan_code:planOf(row),expires_at:row.expires_at||row.current_period_end,billing_cycle:row.billing_cycle})),is_admin:await isAdmin(user)}});
    }
    // Light check for the app shell: which paid plans and perks this signed-in person has right now.
    if(action==='my_plans'){
      if(!user)return json({success:true,data:{plans:[],features:[]}});
      const [subs,cfg]=await Promise.all([activeSubscriptions(user),settings()]);
      const codes=[...new Set(subs.map(planOf))];
      const {data:features}=await admin.from('revenue_feature_config').select('feature_key,allowed_plans,is_enabled').eq('revenue_product','individual');
      const perks=cfg.revenue_system_enabled==='true'?(features||[]).filter((f:any)=>f.is_enabled&&(f.allowed_plans||[]).some((p:string)=>codes.includes(String(p).toLowerCase()))).map((f:any)=>f.feature_key):[];
      return json({success:true,data:{plans:codes,features:perks}});
    }
    if(action==='entitlement'){
      return json({success:true,data:await entitlement(user,text(body.feature_key),text(body.entity_type),text(body.entity_id),body.record!==false)});
    }
    if(action==='admin_save'){
      if(!await isAdmin(user))return json({success:false,error:'Admin access required'},403);
      if(body.settings&&typeof body.settings==='object'){
        for(const [key,value] of Object.entries(body.settings)){
          const {data:existing}=await admin.from('platform_configs').select('id').eq('key',key).maybeSingle();
          if(existing)await admin.from('platform_configs').update({value:String(value),updated_at:new Date().toISOString()}).eq('id',existing.id);
          else await admin.from('platform_configs').insert({key,value:String(value),created_by:user.id});
        }
      }
      if(body.feature?.feature_key){
        const patch={...body.feature,updated_by:user.id,updated_at:new Date().toISOString()};
        delete patch.id;delete patch.created_at;
        await admin.from('revenue_feature_config').update(patch).eq('feature_key',body.feature.feature_key);
      }
      if(body.plan?.code){
        const patch={...body.plan,updated_at:new Date().toISOString()};
        delete patch.id;delete patch.created_at;
        await admin.from('subscription_plans').update(patch).eq('code',body.plan.code);
      }
      return json({success:true});
    }
    if(action==='subscribe'){
      if(!user)return json({success:false,error:'Sign in to subscribe'},401);
      const cfg=await settings();
      if(cfg.revenue_system_enabled!=='true'||cfg.subscription_checkout_enabled!=='true')return json({success:false,error:'Subscription checkout is not open yet'},409);
      const cycle=body.billing_cycle==='annual'?'annual':'monthly';
      const {data:plan}=await admin.from('subscription_plans').select('*').eq('code',text(body.plan_code)).eq('is_active',true).maybeSingle();
      if(!plan)return json({success:false,error:'Plan not found'},404);
      const amount=cycle==='annual'?Number(plan.annual_price_minor):Number(plan.monthly_price_minor);
      if(amount<=0)return json({success:false,error:'This plan is not available for online checkout'},409);
      const key=await paystackKey();if(!key)return json({success:false,error:'Paystack is not configured'},503);
      const reference=`SKSUB-${plan.code.toUpperCase()}-${crypto.randomUUID().replaceAll('-','').slice(0,18).toUpperCase()}`;
      const {data:payment,error}=await admin.from('subscription_payments').insert({user_id:user.id,organizer_email:user.email,plan_code:plan.code,billing_cycle:cycle,amount_minor:amount,currency:plan.currency,payment_reference:reference}).select('*').single();
      if(error)throw error;
      const response=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,amount,currency:plan.currency,reference,callback_url:text(body.callback_url)||'https://skor.africa/pricing',metadata:{skor_subscription_payment_id:payment.id,plan_code:plan.code,billing_cycle:cycle}})});
      const result=await response.json();if(!response.ok||!result.status)throw new Error(result.message||'Could not start payment');
      return json({success:true,data:{authorization_url:result.data.authorization_url,reference}});
    }
    if(action==='verify_subscription'){
      if(!user)return json({success:false,error:'Sign in required'},401);
      const reference=text(body.reference),key=await paystackKey();
      const {data:payment}=await admin.from('subscription_payments').select('*').eq('payment_reference',reference).eq('user_id',user.id).maybeSingle();
      if(!payment)return json({success:false,error:'Subscription payment not found'},404);
      const response=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${key}`}});
      const result=await response.json();
      if(!response.ok||!result.status||result.data?.status!=='success'||Number(result.data.amount)!==Number(payment.amount_minor))return json({success:false,error:'Payment has not been confirmed'},409);
      // A reference that was already confirmed is never applied twice.
      if(String(payment.status||'').toLowerCase()==='paid'){
        const done=(await subscriptionRows(user)).find((row:any)=>row.payment_reference===reference);
        return json({success:true,data:{plan_code:payment.plan_code,expires_at:done?.expires_at||null,already_applied:true}});
      }
      const now=new Date(),days=payment.billing_cycle==='annual'?365:30;
      const {data:claimed}=await admin.from('subscription_payments').update({status:'paid',paid_at:now.toISOString(),provider_response:result.data,updated_at:now.toISOString()}).eq('id',payment.id).neq('status','paid').select('id');
      if(!claimed?.length)return json({success:true,data:{plan_code:payment.plan_code,already_applied:true}});
      const aud=await planAudiences();
      const audience=aud[String(payment.plan_code).toLowerCase()]||'organizer';
      const existing=(await subscriptionRows(user)).find((row:any)=>(aud[planOf(row)]||'organizer')===audience)||null;
      // Renewing the same plan early adds the new period on top of the days left.
      const currentEnd=existing&&planOf(existing)===String(payment.plan_code).toLowerCase()&&['active','trial'].includes(String(existing.status||'').toLowerCase())?new Date(existing.expires_at||existing.current_period_end||0):null;
      const starts=currentEnd&&currentEnd.getTime()>now.getTime()?currentEnd:now;
      const expires=new Date(starts.getTime()+days*86400000);
      const subscription={user_id:user.id,organizer_email:user.email,user_email:user.email,plan:payment.plan_code,plan_code:payment.plan_code,status:'active',billing_cycle:payment.billing_cycle,starts_at:(existing?.starts_at&&currentEnd?existing.starts_at:now.toISOString()),expires_at:expires.toISOString(),current_period_end:expires.toISOString(),amount_paid:payment.amount_minor,currency:payment.currency,payment_reference:reference,updated_at:now.toISOString()};
      if(existing)await admin.from('organizer_subscriptions').update(subscription).eq('id',existing.id);else await admin.from('organizer_subscriptions').insert(subscription);
      return json({success:true,data:{plan_code:payment.plan_code,expires_at:expires.toISOString()}});
    }
    return json({success:false,error:'Unknown action'},404);
  }catch(error){console.error('revenue-control-v1',error);return json({success:false,error:String(error?.message||error)},400);}
});
