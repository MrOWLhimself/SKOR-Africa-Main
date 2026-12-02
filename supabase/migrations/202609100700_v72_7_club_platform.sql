-- SKOR Africa V72.7: club plans, multi-team operations, external records,
-- performance analysis, newsroom submissions and workspace routing.

create table if not exists public.club_entitlements (
  club_id text primary key references public.clubs(id) on delete cascade,
  plan_key text not null default 'competition' check (plan_key in ('competition','pro','business','enterprise')),
  status text not null default 'active' check (status in ('trial','active','past_due','suspended','cancelled')),
  features jsonb not null default '{}'::jsonb,
  trial_ends_at timestamptz,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_match_analyses (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  squad_id uuid references public.club_squads(id) on delete set null,
  match_id text references public.matches(id) on delete set null,
  external_match_id uuid references public.club_external_matches(id) on delete set null,
  title text not null,
  opponent_name text,
  match_date date,
  formation text,
  result_summary text,
  team_metrics jsonb not null default '{}'::jsonb,
  tactical_review text,
  strengths text,
  improvements text,
  visibility text not null default 'private' check (visibility in ('private','players','competition','public')),
  submission_status text not null default 'draft' check (submission_status in ('draft','submitted','approved','correction_requested','rejected','published')),
  source_type text not null default 'club_supplied' check (source_type in ('official_skor','club_supplied','source_linked','skor_verified','organizer_verified')),
  created_by uuid not null default auth.uid(),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((match_id is not null)::int + (external_match_id is not null)::int <= 1)
);

create table if not exists public.club_player_development_reviews (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  squad_id uuid references public.club_squads(id) on delete set null,
  analysis_id uuid references public.club_match_analyses(id) on delete set null,
  player_id text references public.players(id) on delete set null,
  player_profile_id text references public.player_profiles(id) on delete set null,
  player_name text not null,
  position_played text,
  minutes integer not null default 0 check (minutes between 0 and 300),
  rating numeric(4,2) check (rating between 0 and 10),
  performance_metrics jsonb not null default '{}'::jsonb,
  coach_comment text,
  analyst_comment text,
  strengths text,
  improvements text,
  development_targets jsonb not null default '[]'::jsonb,
  shared_with_player boolean not null default false,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_workspace_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_type text not null default 'fan' check (workspace_type in ('fan','player','club','organizer','newsroom','admin')),
  workspace_id text,
  updated_at timestamptz not null default now()
);

alter table public.blog_posts
  add column if not exists club_submission_status text,
  add column if not exists club_submitted_at timestamptz,
  add column if not exists club_submission_note text,
  add column if not exists newsroom_reviewed_by uuid,
  add column if not exists newsroom_reviewed_at timestamptz;

create index if not exists club_match_analyses_club_date_idx on public.club_match_analyses(club_id,match_date desc,created_at desc);
create index if not exists club_player_reviews_club_player_idx on public.club_player_development_reviews(club_id,player_profile_id,created_at desc);
create index if not exists blog_posts_club_submission_idx on public.blog_posts(club_id,club_submission_status,created_at desc) where club_id is not null;

insert into public.club_entitlements(club_id,plan_key,status,trial_ends_at)
select c.id,
       case when c.owner_user_id is not null or lower(coalesce(c.claim_status,''))='claimed' then 'pro' else 'competition' end,
       case when c.owner_user_id is not null or lower(coalesce(c.claim_status,''))='claimed' then 'trial' else 'active' end,
       case when c.owner_user_id is not null or lower(coalesce(c.claim_status,''))='claimed' then now()+interval '30 days' else null end
from public.clubs c on conflict (club_id) do nothing;

insert into public.role_definitions(role_key,scope,display_name,permissions,description) values
 ('manager','club','Club Manager','["club.read","club.manage","squad.read","squad.manage","fixtures.read","lineups.prepare","lineups.submit","documents.read","stats.read","staff.manage","external.manage","analysis.manage","newsroom.submit","analytics.read"]'::jsonb,'Full club operations without ownership control'),
 ('team_manager','club','Team Manager','["club.read","squad.read","squad.manage","fixtures.read","lineups.prepare","lineups.submit","documents.read","stats.read","external.manage","analysis.manage"]'::jsonb,'Team, registration, matchday and analysis operations'),
 ('coach','club','Coach','["club.read","squad.read","fixtures.read","lineups.prepare","stats.read","analysis.manage"]'::jsonb,'Coaching, lineup and performance analysis'),
 ('assistant_coach','club','Assistant Coach','["club.read","squad.read","fixtures.read","lineups.prepare","stats.read","analysis.manage"]'::jsonb,'Assistant coaching and analysis'),
 ('media_officer','club','Media Officer','["club.read","fixtures.read","media.manage","news.publish","newsroom.submit","analytics.read"]'::jsonb,'Club media and Newsroom submissions')
on conflict(role_key) do update set permissions=excluded.permissions,description=excluded.description,display_name=excluded.display_name,scope=excluded.scope;

create or replace function private.v727_has_club_access(p_club_id text,p_permission text default null)
returns boolean language sql stable security definer set search_path='' as $$
  select private.current_user_is_admin()
    or exists(select 1 from public.clubs c where c.id=p_club_id and (c.owner_user_id=auth.uid()::text or lower(c.manager_email)=private.phase2_current_email()))
    or exists(select 1 from public.club_roles r where r.club_id=p_club_id and lower(coalesce(r.status,'active'))='active'
      and (r.user_id=auth.uid()::text or lower(r.user_email)=private.phase2_current_email())
      and (p_permission is null or private.phase2_role_has_permission('club',r.role,p_permission,r.permissions)
        or private.phase2_role_has_permission('club',r.role,replace(p_permission,'.','_'),r.permissions)));
$$;

create or replace function private.v727_plan_allows(p_club_id text,p_feature text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.club_entitlements e where e.club_id=p_club_id
    and e.status in ('trial','active') and (e.ends_at is null or e.ends_at>now())
    and (e.plan_key in ('pro','business','enterprise') or coalesce((e.features->>p_feature)::boolean,false)));
$$;

create or replace function public.get_my_workspace_home()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'preferred',(select to_jsonb(w) from public.user_workspace_preferences w where w.user_id=auth.uid()),
    'player',(select jsonb_build_object('id',p.id,'slug',p.public_slug,'name',p.full_name) from public.player_profiles p where p.user_id=auth.uid()::text or p.created_by=auth.uid() limit 1),
    'clubs',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'slug',c.slug,'logo_url',c.logo_url,'role',case when c.owner_user_id=auth.uid()::text then 'owner' else r.role end,'plan',e.plan_key))
      from public.clubs c left join public.club_roles r on r.club_id=c.id and lower(coalesce(r.status,'active'))='active' and (r.user_id=auth.uid()::text or lower(r.user_email)=private.phase2_current_email())
      left join public.club_entitlements e on e.club_id=c.id where c.owner_user_id=auth.uid()::text or r.id is not null),'[]'::jsonb),
    'organizer',exists(select 1 from public.competitions c where c.created_by=auth.uid()),
    'newsroom',exists(select 1 from public.app_users n where n.id=auth.uid()::text and lower(coalesce(n.role,'')) in ('newsroom','newsroom_admin','editor')),
    'admin',private.current_user_is_admin()
  );
$$;

create or replace function public.set_my_workspace_preference(p_workspace_type text,p_workspace_id text default null)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_workspace_type not in ('fan','player','club','organizer','newsroom','admin') then raise exception 'Invalid workspace'; end if;
  if p_workspace_type='club' and (p_workspace_id is null or not private.v727_has_club_access(p_workspace_id,null)) then raise exception 'Club access denied'; end if;
  insert into public.user_workspace_preferences(user_id,workspace_type,workspace_id,updated_at) values(auth.uid(),p_workspace_type,p_workspace_id,now())
  on conflict(user_id) do update set workspace_type=excluded.workspace_type,workspace_id=excluded.workspace_id,updated_at=now();
  return true;
end $$;

create or replace function public.get_club_platform_overview(p_club_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.v727_has_club_access(p_club_id,null) then raise exception 'Club access denied'; end if;
  return jsonb_build_object(
    'entitlement',coalesce((select to_jsonb(e) from public.club_entitlements e where e.club_id=p_club_id),jsonb_build_object('plan_key','competition','status','active')),
    'squads',coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.club_squads s where s.club_id=p_club_id),'[]'::jsonb),
    'external_competitions',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from public.club_external_competitions x where x.club_id=p_club_id),'[]'::jsonb),
    'external_matches',coalesce((select jsonb_agg(to_jsonb(x) order by x.played_at desc) from public.club_external_matches x where x.club_id=p_club_id),'[]'::jsonb),
    'analyses',coalesce((select jsonb_agg(to_jsonb(a) order by coalesce(a.match_date,a.created_at::date) desc) from public.club_match_analyses a where a.club_id=p_club_id),'[]'::jsonb),
    'player_reviews',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from public.club_player_development_reviews r where r.club_id=p_club_id),'[]'::jsonb),
    'news',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'slug',b.slug,'status',b.status,'submission_status',b.club_submission_status,'created_at',b.created_at)) from public.blog_posts b where b.club_id=p_club_id order by b.created_at desc),'[]'::jsonb),
    'growth',jsonb_build_object(
      'followers',(select count(*) from public.club_followers f where f.club_id=p_club_id),
      'players',(select count(*) from public.club_squad_memberships m where m.club_id=p_club_id and m.status='active'),
      'matches',(select count(*) from public.club_external_matches m where m.club_id=p_club_id),
      'stories',(select count(*) from public.blog_posts b where b.club_id=p_club_id),
      'analyses',(select count(*) from public.club_match_analyses a where a.club_id=p_club_id)
    )
  );
end $$;

create or replace function public.club_platform_action(p_action text,p_club_id text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare out_row jsonb; required_permission text; plan_feature text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  required_permission:=case p_action when 'create_squad' then 'squad.manage' when 'create_external_competition' then 'external.manage' when 'create_external_match' then 'external.manage' when 'create_analysis' then 'analysis.manage' when 'create_player_review' then 'analysis.manage' when 'submit_news' then 'newsroom.submit' else null end;
  if required_permission is null then raise exception 'Unsupported club action'; end if;
  if not private.v727_has_club_access(p_club_id,required_permission) then raise exception 'Permission denied for this club action'; end if;
  plan_feature:=case when p_action in ('create_external_competition','create_external_match') then 'external_records' when p_action in ('create_analysis','create_player_review') then 'analysis' when p_action='submit_news' then 'newsroom' else null end;
  if plan_feature is not null and not private.v727_plan_allows(p_club_id,plan_feature) then raise exception 'This feature requires Club Pro'; end if;

  if p_action='create_squad' then
    insert into public.club_squads(club_id,name,squad_type,age_group,gender,sport_slug,is_active)
    values(p_club_id,nullif(trim(p_payload->>'name'),''),coalesce(nullif(p_payload->>'squad_type',''),'academy'),nullif(p_payload->>'age_group',''),coalesce(nullif(p_payload->>'gender',''),'male'),coalesce(nullif(p_payload->>'sport_slug',''),'football'),true) returning to_jsonb(club_squads) into out_row;
  elsif p_action='create_external_competition' then
    insert into public.club_external_competitions(club_id,squad_id,name,season,sport_slug,organizer,country,source_url,source_type,verification_status,created_by)
    values(p_club_id,nullif(p_payload->>'squad_id','')::uuid,nullif(trim(p_payload->>'name'),''),nullif(p_payload->>'season',''),coalesce(nullif(p_payload->>'sport_slug',''),'football'),nullif(p_payload->>'organizer',''),nullif(p_payload->>'country',''),nullif(p_payload->>'source_url',''),'official_website','self_reported',auth.uid()) returning to_jsonb(club_external_competitions) into out_row;
  elsif p_action='create_external_match' then
    insert into public.club_external_matches(external_competition_id,club_id,squad_id,opponent_name,played_at,venue,home_away,club_score,opponent_score,status,source_url,verification_status)
    values((p_payload->>'external_competition_id')::uuid,p_club_id,nullif(p_payload->>'squad_id','')::uuid,nullif(trim(p_payload->>'opponent_name'),''),nullif(p_payload->>'played_at','')::timestamptz,nullif(p_payload->>'venue',''),coalesce(nullif(p_payload->>'home_away',''),'home'),nullif(p_payload->>'club_score','')::integer,nullif(p_payload->>'opponent_score','')::integer,coalesce(nullif(p_payload->>'status',''),'scheduled'),nullif(p_payload->>'source_url',''),'self_reported') returning to_jsonb(club_external_matches) into out_row;
  elsif p_action='create_analysis' then
    insert into public.club_match_analyses(club_id,squad_id,match_id,external_match_id,title,opponent_name,match_date,formation,result_summary,team_metrics,tactical_review,strengths,improvements,visibility,source_type,created_by)
    values(p_club_id,nullif(p_payload->>'squad_id','')::uuid,nullif(p_payload->>'match_id',''),nullif(p_payload->>'external_match_id','')::uuid,nullif(trim(p_payload->>'title'),''),nullif(p_payload->>'opponent_name',''),nullif(p_payload->>'match_date','')::date,nullif(p_payload->>'formation',''),nullif(p_payload->>'result_summary',''),coalesce(p_payload->'team_metrics','{}'::jsonb),nullif(p_payload->>'tactical_review',''),nullif(p_payload->>'strengths',''),nullif(p_payload->>'improvements',''),coalesce(nullif(p_payload->>'visibility',''),'private'),coalesce(nullif(p_payload->>'source_type',''),'club_supplied'),auth.uid()) returning to_jsonb(club_match_analyses) into out_row;
  elsif p_action='create_player_review' then
    insert into public.club_player_development_reviews(club_id,squad_id,analysis_id,player_id,player_profile_id,player_name,position_played,minutes,rating,performance_metrics,coach_comment,analyst_comment,strengths,improvements,development_targets,shared_with_player,created_by)
    values(p_club_id,nullif(p_payload->>'squad_id','')::uuid,nullif(p_payload->>'analysis_id','')::uuid,nullif(p_payload->>'player_id',''),nullif(p_payload->>'player_profile_id',''),nullif(trim(p_payload->>'player_name'),''),nullif(p_payload->>'position_played',''),coalesce(nullif(p_payload->>'minutes','')::integer,0),nullif(p_payload->>'rating','')::numeric,coalesce(p_payload->'performance_metrics','{}'::jsonb),nullif(p_payload->>'coach_comment',''),nullif(p_payload->>'analyst_comment',''),nullif(p_payload->>'strengths',''),nullif(p_payload->>'improvements',''),coalesce(p_payload->'development_targets','[]'::jsonb),coalesce((p_payload->>'shared_with_player')::boolean,false),auth.uid()) returning to_jsonb(club_player_development_reviews) into out_row;
  elsif p_action='submit_news' then
    insert into public.blog_posts(id,title,slug,content,excerpt,cover_image_url,status,club_id,featured_club,competition_id,player_id,category,newsroom_section,source_type,source_name,author_id,created_by,club_submission_status,club_submitted_at)
    select gen_random_uuid()::text,nullif(trim(p_payload->>'title'),''),regexp_replace(lower(trim(p_payload->>'title')),'[^a-z0-9]+','-','g')||'-'||substr(gen_random_uuid()::text,1,8),coalesce(p_payload->>'content',''),nullif(p_payload->>'excerpt',''),nullif(p_payload->>'cover_image_url',''),'Draft',p_club_id,p_club_id,nullif(p_payload->>'competition_id',''),nullif(p_payload->>'player_id',''),coalesce(nullif(p_payload->>'category',''),'Club News'),'Club News','club_official',c.name,auth.uid(),auth.uid(),'submitted',now() from public.clubs c where c.id=p_club_id returning to_jsonb(blog_posts) into out_row;
  end if;
  if out_row is null then raise exception 'Required fields are missing or invalid'; end if;
  return out_row;
end $$;

alter table public.club_entitlements enable row level security;
alter table public.club_match_analyses enable row level security;
alter table public.club_player_development_reviews enable row level security;
alter table public.user_workspace_preferences enable row level security;
grant select on public.club_entitlements,public.club_match_analyses,public.club_player_development_reviews to authenticated;
grant select,insert,update on public.user_workspace_preferences to authenticated;
create policy club_entitlements_member_read on public.club_entitlements for select to authenticated using (private.v727_has_club_access(club_id,null));
create policy club_analyses_member_read on public.club_match_analyses for select to authenticated using (private.v727_has_club_access(club_id,null));
create policy club_player_reviews_member_read on public.club_player_development_reviews for select to authenticated using (private.v727_has_club_access(club_id,null));
create policy workspace_preferences_own on public.user_workspace_preferences for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

revoke all on function public.get_my_workspace_home() from public,anon;
revoke all on function public.set_my_workspace_preference(text,text) from public,anon;
revoke all on function public.get_club_platform_overview(text) from public,anon;
revoke all on function public.club_platform_action(text,text,jsonb) from public,anon;
grant execute on function public.get_my_workspace_home() to authenticated;
grant execute on function public.set_my_workspace_preference(text,text) to authenticated;
grant execute on function public.get_club_platform_overview(text) to authenticated;
grant execute on function public.club_platform_action(text,text,jsonb) to authenticated;
