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
async function activeSubscription(user:any){
  if(!user)return null;
  const now=Date.now();
  const cfg=await settings();
  const grace=Number(cfg.subscription_grace_days||0)*86400000;
  const {data}=await admin.from('organizer_subscriptions').select('*')
    .or(`user_id.eq.${user.id},organizer_email.eq.${user.email},user_email.eq.${user.email}`)
    .in('status',['active','Active','trial','Trial']).order('created_at',{ascending:false}).limit(10);
  return (data||[]).find((row:any)=>{
    const end=row.expires_at||row.current_period_end;
    return !end||new Date(end).getTime()+grace>=now;
  })||null;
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
    subscription=await activeSubscription(user);
    planCode=String(subscription?.plan_code||subscription?.plan||'free').toLowerCase();
    const plans=Array.isArray(feature.allowed_plans)?feature.allowed_plans:[];
    if(!subscription){allowed=false;reason='subscription_required';}
    else if(!plans.includes(planCode)){allowed=false;reason='plan_upgrade_required';}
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
      return json({success:true,data:{settings:cfg,plans:plans.data||[],features:features.data||[],subscription:user?await activeSubscription(user):null,is_admin:await isAdmin(user)}});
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
      const starts=new Date(),days=payment.billing_cycle==='annual'?365:30,expires=new Date(starts.getTime()+days*86400000);
      await admin.from('subscription_payments').update({status:'paid',paid_at:starts.toISOString(),provider_response:result.data,updated_at:starts.toISOString()}).eq('id',payment.id);
      const {data:existing}=await admin.from('organizer_subscriptions').select('id').or(`user_id.eq.${user.id},organizer_email.eq.${user.email},user_email.eq.${user.email}`).limit(1).maybeSingle();
      const subscription={user_id:user.id,organizer_email:user.email,user_email:user.email,plan:payment.plan_code,plan_code:payment.plan_code,status:'active',billing_cycle:payment.billing_cycle,starts_at:starts.toISOString(),expires_at:expires.toISOString(),current_period_end:expires.toISOString(),amount_paid:payment.amount_minor,currency:payment.currency,payment_reference:reference,updated_at:starts.toISOString()};
      if(existing)await admin.from('organizer_subscriptions').update(subscription).eq('id',existing.id);else await admin.from('organizer_subscriptions').insert(subscription);
      return json({success:true,data:{plan_code:payment.plan_code,expires_at:expires.toISOString()}});
    }
    return json({success:false,error:'Unknown action'},404);
  }catch(error){console.error('revenue-control-v1',error);return json({success:false,error:String(error?.message||error)},400);}
});
