import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
  'Access-Control-Allow-Methods':'POST,OPTIONS',
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json'}});
const text=(value:unknown)=>String(value??'').trim();
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});

async function currentUser(req:Request){
  const token=text(req.headers.get('authorization')).replace(/^Bearer\s+/i,'');
  if(!token)return null;
  const {data}=await db.auth.getUser(token);
  return data.user||null;
}
async function adminUser(user:any){
  if(!user)return false;
  const {data}=await db.from('app_users').select('role').eq('email',String(user.email||'').toLowerCase()).maybeSingle();
  return ['admin','super_admin','superadmin'].includes(String(data?.role||'').toLowerCase());
}
async function featureAllowed(req:Request,featureKey:string){
  const response=await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/revenue-control-v1`,{
    method:'POST',headers:{'content-type':'application/json','apikey':Deno.env.get('SUPABASE_ANON_KEY')||'','authorization':req.headers.get('authorization')||''},
    body:JSON.stringify({action:'entitlement',feature_key:featureKey,record:true}),
  });
  const payload=await response.json().catch(()=>null);
  return payload?.data||{allowed:false,reason:'entitlement_unavailable'};
}
function safeEligibility(row:any){
  return {id:row.id,eligibility_type:row.eligibility_type,status:row.status,valid_from:row.valid_from,valid_until:row.valid_until,verified_at:row.verified_at,competition_id:row.competition_id,tournament_id:row.tournament_id};
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  try{
    const body=await req.json().catch(()=>({}));
    const action=text(body.action)||'discover';
    const user=await currentUser(req);

    if(action==='discover'){
      const entitlement=await featureAllowed(req,'scout_advanced_filters');
      let query=db.from('player_verified_intelligence').select('*').order('performance_rating',{ascending:false,nullsFirst:false}).order('appearances',{ascending:false}).limit(Math.min(Number(body.limit)||100,250));
      if(body.search)query=query.ilike('full_name',`%${text(body.search).replaceAll('%','')}%`);
      if(body.position)query=query.eq('primary_position',text(body.position));
      if(body.nationality)query=query.ilike('nationality',text(body.nationality));
      if(body.verified_only)query=query.eq('verification_status','verified');
      if(body.open_to_trials)query=query.eq('open_to_trials',true);
      if(body.open_to_transfer)query=query.eq('open_to_transfer',true);
      if(entitlement.allowed){
        if(body.min_age!==undefined)query=query.gte('age',Number(body.min_age));
        if(body.max_age!==undefined)query=query.lte('age',Number(body.max_age));
        if(body.min_appearances!==undefined)query=query.gte('appearances',Number(body.min_appearances));
        if(body.min_goals!==undefined)query=query.gte('goals',Number(body.min_goals));
        if(body.min_rating!==undefined)query=query.gte('performance_rating',Number(body.min_rating));
        if(body.preferred_foot)query=query.eq('preferred_foot',text(body.preferred_foot));
      }
      const {data,error}=await query;if(error)throw error;
      return json({success:true,data:{players:data||[],advanced_filters_allowed:entitlement.allowed,entitlement}});
    }

    if(action==='compare'){
      const entitlement=await featureAllowed(req,'player_compare');
      if(!entitlement.allowed)return json({success:false,error:'Player comparison requires an eligible subscription',entitlement},402);
      const ids=Array.isArray(body.profile_ids)?body.profile_ids.map(text).filter(Boolean).slice(0,4):[];
      if(ids.length<2)return json({success:false,error:'Choose at least two players'},400);
      const {data,error}=await db.from('player_verified_intelligence').select('*').in('profile_id',ids);if(error)throw error;
      const {data:records}=await db.from('player_match_records').select('profile_id,tournament_id,competition_id,match_id,minutes_played,goals,assists,shots,shots_on_target,passes_completed,passes_attempted,pass_accuracy,key_passes,tackles_won,interceptions,clearances,rating,rating_confidence,data_completeness,verification_status,confidence').in('profile_id',ids).eq('appearance_confirmed',true).neq('verification_status','disputed');
      return json({success:true,data:{players:data||[],records:records||[],entitlement}});
    }

    if(action==='public_profile_intelligence'){
      const id=text(body.profile_id);
      const [summary,eligibility,reports]=await Promise.all([
        db.from('player_verified_intelligence').select('*').eq('profile_id',id).maybeSingle(),
        db.from('player_eligibility_records').select('*').eq('player_profile_id',id).eq('is_public',true).in('status',['verified','expired']),
        db.from('player_scouting_reports').select('id,title,overall_rating,technical_rating,tactical_rating,physical_rating,mentality_rating,strengths,development_areas,role_fit,recommendation,verified_at').eq('player_profile_id',id).eq('visibility','public').eq('status','verified').order('verified_at',{ascending:false}),
      ]);
      return json({success:true,data:{summary:summary.data||null,eligibility:(eligibility.data||[]).map(safeEligibility),verified_reports:reports.data||[]}});
    }

    if(!user)return json({success:false,error:'Sign in required'},401);
    if(action==='save_report'){
      const entitlement=await featureAllowed(req,'scouting_report_generate');
      if(!entitlement.allowed)return json({success:false,error:'Scouting reports require an eligible subscription',entitlement},402);
      const row={player_profile_id:text(body.player_profile_id),scout_id:user.id,title:text(body.title)||'Scouting assessment',overall_rating:Number(body.overall_rating),technical_rating:body.technical_rating?Number(body.technical_rating):null,tactical_rating:body.tactical_rating?Number(body.tactical_rating):null,physical_rating:body.physical_rating?Number(body.physical_rating):null,mentality_rating:body.mentality_rating?Number(body.mentality_rating):null,strengths:text(body.strengths)||null,development_areas:text(body.development_areas)||null,role_fit:text(body.role_fit)||null,recommendation:text(body.recommendation)||null,source_match_ids:Array.isArray(body.source_match_ids)?body.source_match_ids:[],status:'submitted',visibility:'private'};
      const {data,error}=await db.from('player_scouting_reports').insert(row).select('*').single();if(error)throw error;
      return json({success:true,data});
    }
    if(action==='my_reports'){
      const {data,error}=await db.from('player_scouting_reports').select('*,player_profiles(full_name,photo_url,public_slug)').eq('scout_id',user.id).order('created_at',{ascending:false});if(error)throw error;
      return json({success:true,data:data||[]});
    }
    if(action==='review_queue'){
      if(!await adminUser(user))return json({success:false,error:'Admin access required'},403);
      const [reports,eligibility]=await Promise.all([
        db.from('player_scouting_reports').select('*,player_profiles(full_name,photo_url,public_slug)').eq('status','submitted').order('created_at',{ascending:true}),
        db.from('player_eligibility_records').select('id,player_profile_id,eligibility_type,status,valid_from,valid_until,reference_number,notes,created_at,player_profiles(full_name,photo_url,public_slug)').eq('status','pending').order('created_at',{ascending:true}),
      ]);
      return json({success:true,data:{reports:reports.data||[],eligibility:eligibility.data||[]}});
    }
    if(action==='review_record'){
      if(!await adminUser(user))return json({success:false,error:'Admin access required'},403);
      const type=text(body.record_type),status=text(body.status),id=text(body.id),now=new Date().toISOString();
      if(type==='report'){
        if(!['verified','rejected'].includes(status))return json({success:false,error:'Invalid report status'},400);
        const {data,error}=await db.from('player_scouting_reports').update({status,visibility:status==='verified'&&body.is_public?'public':'private',verified_by:user.id,verified_at:now,updated_at:now}).eq('id',id).select('id,status,visibility').single();if(error)throw error;
        return json({success:true,data});
      }
      if(type==='eligibility'){
        if(!['verified','rejected','expired'].includes(status))return json({success:false,error:'Invalid eligibility status'},400);
        const {data,error}=await db.from('player_eligibility_records').update({status,is_public:Boolean(status==='verified'&&body.is_public),verified_by:user.id,verified_at:now,updated_at:now}).eq('id',id).select('id,status,is_public').single();if(error)throw error;
        return json({success:true,data});
      }
      return json({success:false,error:'Invalid record type'},400);
    }
    if(action==='save_eligibility'){
      const entitlement=await featureAllowed(req,'eligibility_check');
      if(!entitlement.allowed)return json({success:false,error:'Eligibility records require an eligible subscription',entitlement},402);
      const isAdmin=await adminUser(user);
      const row={player_profile_id:text(body.player_profile_id),competition_id:text(body.competition_id)||null,tournament_id:text(body.tournament_id)||null,eligibility_type:text(body.eligibility_type),status:isAdmin&&body.status?text(body.status):'pending',valid_from:body.valid_from||null,valid_until:body.valid_until||null,reference_number:text(body.reference_number)||null,evidence_url:text(body.evidence_url)||null,notes:text(body.notes)||null,is_public:Boolean(body.is_public&&isAdmin),created_by:user.id,verified_by:isAdmin&&body.status==='verified'?user.id:null,verified_at:isAdmin&&body.status==='verified'?new Date().toISOString():null};
      const {data,error}=await db.from('player_eligibility_records').insert(row).select('id,player_profile_id,eligibility_type,status,valid_from,valid_until,is_public,created_at').single();if(error)throw error;
      return json({success:true,data});
    }
    return json({success:false,error:'Unknown action'},400);
  }catch(error){return json({success:false,error:error?.message||String(error)},500);}
});
