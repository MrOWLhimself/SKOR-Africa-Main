import{createClient}from"https://esm.sh/@supabase/supabase-js@2.107.0";
const U=Deno.env.get("SUPABASE_URL")||"",K=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const db=createClient(U,K,{auth:{persistSession:false,autoRefreshToken:false}});
const json=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{"Content-Type":"application/json"}});
async function authed(req:Request){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;return(await db.auth.getUser(h.slice(7))).data.user||null}
async function admin(user:any){const r=String((await db.from("app_users").select("role").eq("id",user.id).maybeSingle()).data?.role||"").toLowerCase();return["admin","super_admin"].includes(r)}
function check(id:string,group:string,status:string,title:string,detail:string,metric:any=null){return{id,group,status,title,detail,metric}}
async function count(table:string,filter?:(q:any)=>any){let q=db.from(table).select("id",{count:"exact",head:true});if(filter)q=filter(q);const{count,error}=await q;return error?null:count||0}
function simulate(input:any){
 const institutions=Math.max(2,Math.min(200,Number(input.institutions||24)));
 const sports=Math.max(1,Math.min(40,Number(input.sports||12)));
 const athletesPerInstitution=Math.max(5,Math.min(1000,Number(input.athletes_per_institution||120)));
 const footballTeams=institutions;
 const leagueFixtures=footballTeams*(footballTeams-1)/2;
 const athletes=institutions*athletesPerInstitution;
 const accreditationScans=athletes*3;
 const mediaAssets=athletes*2;
 const resultEvents=Math.round(leagueFixtures*5.5);
 return{
  institutions,sports,athletes,
  estimated_league_fixtures:leagueFixtures,
  estimated_result_events:resultEvents,
  estimated_accreditation_scans:accreditationScans,
  estimated_media_assets:mediaAssets,
  estimated_total_operational_records:athletes+leagueFixtures+resultEvents+accreditationScans+mediaAssets,
  warnings:[
   ...(athletes>25000?["Athlete volume exceeds 25,000. Bulk import, pagination and batch accreditation should be tested."]:[]),
   ...(mediaAssets>50000?["Media estimate exceeds 50,000 assets. CDN/storage lifecycle rules should be verified."]:[]),
   ...(leagueFixtures>1000?["Football fixture estimate exceeds 1,000 matches. Schedule generation should run asynchronously."]:[])
  ]
 }
}
Deno.serve(async req=>{if(req.method!=="POST")return json({success:false,error:"Method not allowed"},405);try{
 const user=await authed(req);if(!user)return json({success:false,error:"Authentication required"},401);if(!(await admin(user)))return json({success:false,error:"Admin required"},403);
 const body=await req.json().catch(()=>({})),action=String(body.action||"audit");
 if(action==="simulation"){
   const output=simulate(body.input||{});
   const{data}=await db.from("production_readiness_simulations").insert({simulation_type:"multi_sport_games",input:body.input||{},output,status:"completed",triggered_by:user.id}).select("*").single();
   return json({success:true,data});
 }
 if(action==="history"){
   const [runs,sims]=await Promise.all([
    db.from("production_readiness_runs").select("*").order("created_at",{ascending:false}).limit(20),
    db.from("production_readiness_simulations").select("*").order("created_at",{ascending:false}).limit(20)
   ]);
   return json({success:true,data:{runs:runs.data||[],simulations:sims.data||[]}});
 }
 const{data:dbSnap,error:snapErr}=await db.rpc("production_readiness_db_snapshot");
 if(snapErr)throw snapErr;
 const checks:any[]=[];
 const rls=(dbSnap?.rls_missing||[]),pol=(dbSnap?.policy_missing||[]);
 checks.push(check("rls","permissions",rls.length?"fail":"pass","Sensitive tables use RLS",rls.length?`${rls.length} sensitive table(s) have RLS disabled.`:"RLS is enabled on the audited sensitive-table set.",rls));
 checks.push(check("policies","permissions",pol.length?"warn":"pass","RLS policy coverage",pol.length?`${pol.length} RLS-enabled table(s) have no direct policies. This can be intentional for service-role-only tables.`:"Audited RLS tables have policy/service-role coverage.",pol));
 checks.push(check("duplicate_players","data_integrity",Number(dbSnap?.duplicate_player_groups||0)>0?"warn":"pass","Potential duplicate athlete identities",`${dbSnap?.duplicate_player_groups||0} duplicate player identity group(s) detected.`,dbSnap?.duplicate_player_groups||0));
 checks.push(check("duplicate_clubs","data_integrity",Number(dbSnap?.duplicate_club_groups||0)>0?"warn":"pass","Potential duplicate clubs",`${dbSnap?.duplicate_club_groups||0} duplicate club group(s) detected.`,dbSnap?.duplicate_club_groups||0));
 checks.push(check("orphan_profiles","data_integrity",Number(dbSnap?.orphan_player_profiles||0)>0?"fail":"pass","Player profile references",`${dbSnap?.orphan_player_profiles||0} orphan player profile reference(s).`,dbSnap?.orphan_player_profiles||0));
 checks.push(check("match_names","data_integrity",Number(dbSnap?.matches_missing_team_names||0)>0?"warn":"pass","Match team names",`${dbSnap?.matches_missing_team_names||0} match record(s) have missing team names.`,dbSnap?.matches_missing_team_names||0));

 const [competitions,clubs,players,matches,media,securityEvents]=await Promise.all([
   count("competition_registry"),count("clubs"),count("player_profiles"),count("matches"),count("media_assets"),count("platform_security_events")
 ]);
 checks.push(check("counts","scale","pass","Current database footprint",`Competitions ${competitions??"?"}, clubs ${clubs??"?"}, players ${players??"?"}, matches ${matches??"?"}, media ${media??"?"}.`,{competitions,clubs,players,matches,media}));
 checks.push(check("security_events","observability",securityEvents===null?"warn":"pass","Security event logging",securityEvents===null?"Security event table could not be queried.":`${securityEvents} security event(s) retained.`,securityEvents));

 const env={
  backup_verified_at:Deno.env.get("BACKUP_VERIFIED_AT")||"",
  dr_runbook_url:Deno.env.get("DR_RUNBOOK_URL")||"",
  error_monitoring:Deno.env.get("ERROR_MONITORING_DSN")||Deno.env.get("SENTRY_DSN")||"",
  admin_mfa:Deno.env.get("SKOR_REQUIRE_ADMIN_MFA")==="true",
  allowed_origins:Boolean(Deno.env.get("SKOR_ALLOWED_ORIGINS"))
 };
 checks.push(check("backup","recovery",env.backup_verified_at?"pass":"warn","Backup restore verification",env.backup_verified_at?`Last recorded restore verification: ${env.backup_verified_at}`:"Set BACKUP_VERIFIED_AT after completing a real restore test."));
 checks.push(check("runbook","recovery",env.dr_runbook_url?"pass":"warn","Disaster recovery runbook",env.dr_runbook_url?"Recovery runbook is configured.":"Set DR_RUNBOOK_URL to the controlled recovery document."));
 checks.push(check("monitoring","observability",env.error_monitoring?"pass":"warn","Error monitoring",env.error_monitoring?"External error monitoring is configured.":"Configure Sentry or another error-monitoring destination."));
 checks.push(check("mfa","permissions",env.admin_mfa?"pass":"warn","Privileged MFA enforcement",env.admin_mfa?"Admin MFA enforcement is active.":"MFA enforcement is available but not active."));
 checks.push(check("origin_allowlist","deployment",env.allowed_origins?"pass":"warn","Production origin allowlist",env.allowed_origins?"SKOR_ALLOWED_ORIGINS is configured.":"Set SKOR_ALLOWED_ORIGINS for approved production/white-label origins."));

 const weights={fail:0,warn:.5,pass:1};
 const score=Math.round(100*checks.reduce((a,c)=>a+(weights[c.status]??0),0)/Math.max(1,checks.length));
 const summary={
   score,
   pass:checks.filter(c=>c.status==="pass").length,
   warn:checks.filter(c=>c.status==="warn").length,
   fail:checks.filter(c=>c.status==="fail").length,
   generated_at:new Date().toISOString()
 };
 const{data:run}=await db.from("production_readiness_runs").insert({run_type:"audit",status:summary.fail?"attention_required":"completed",score,summary,checks,triggered_by:user.id}).select("*").single();
 return json({success:true,data:{run,summary,checks,database:dbSnap,environment:env}});
}catch(e:any){console.error("production-readiness-v48",e);return json({success:false,error:e?.message||String(e)},500)}});