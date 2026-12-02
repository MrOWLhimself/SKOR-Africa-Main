-- SKOR Platform Operating System V11
-- Universal wizard, rule registry, Futsal/Handball engines, canonical identities,
-- draw automation, records/rankings, and GATIG readiness simulation.

alter table public.sport_rule_profiles add column if not exists federation_code text;
alter table public.sport_rule_profiles add column if not exists source_url text;
alter table public.sport_rule_profiles add column if not exists effective_from date;
alter table public.sport_rule_profiles add column if not exists effective_to date;
alter table public.sport_rule_profiles add column if not exists supersedes_profile_id uuid references public.sport_rule_profiles(id) on delete set null;
alter table public.sport_rule_profiles add column if not exists revision_notes text;

-- Make Futsal and Handball first-class specialist engines.
update public.sport_engines e set
 engine_family='team_match', engine_type='futsal_specialist', lifecycle_status='ready', automation_enabled=true,
 supports_team=true,supports_individual=false,supports_groups=true,supports_knockout=true,supports_sets=false,supports_timed_performance=false,supports_medals=true,
 version='v11',
 capabilities=coalesce(capabilities,'{}'::jsonb)||'{"match_clock":true,"periods":2,"accumulated_fouls":true,"timeouts":true,"penalties":true,"cards":true,"extra_time":true}'::jsonb
from public.platform_sports p where e.platform_sport_id=p.id and p.slug='futsal';

update public.sport_engines e set
 engine_family='team_match', engine_type='handball_specialist', lifecycle_status='ready', automation_enabled=true,
 supports_team=true,supports_individual=false,supports_groups=true,supports_knockout=true,supports_sets=false,supports_timed_performance=false,supports_medals=true,
 version='v11',
 capabilities=coalesce(capabilities,'{}'::jsonb)||'{"match_clock":true,"halves":2,"suspensions":true,"timeouts":true,"seven_metre":true,"penalties":true,"cards":true,"extra_time":true}'::jsonb
from public.platform_sports p where e.platform_sport_id=p.id and p.slug='handball';

-- Versioned federation-style defaults. These are reference profiles, not certification claims.
insert into public.sport_rule_profiles(platform_sport_id,engine_id,slug,name,profile_type,source_authority,is_official,status,competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version,federation_code,source_url,effective_from,revision_notes)
select p.id,e.id,'fifa-reference-2026','FIFA-style Futsal Reference 2026','federation_reference','FIFA',false,'active','group_knockout','goals',1,'team',
'{"periods":2,"period_minutes":20,"stopped_clock":true,"players_on_court":5,"rolling_substitutions":true,"team_timeout_per_period":1,"timeout_minutes":1,"accumulated_foul_threshold":5,"penalty_shootout":true,"extra_time_configurable":true,"four_second_restarts":true}'::jsonb,
'{"rank_by":["points","goal_difference","goals_for","head_to_head"],"group_slots":2}'::jsonb,'2026.1','FIFA','https://www.fifa.com/futsal',date '2026-01-01','Reference profile; organizer may override competition regulations.'
from public.platform_sports p join public.sport_engines e on e.platform_sport_id=p.id where p.slug='futsal'
on conflict(platform_sport_id,slug) do update set rules=excluded.rules,qualification_rule=excluded.qualification_rule,version=excluded.version,federation_code=excluded.federation_code,source_url=excluded.source_url,effective_from=excluded.effective_from,revision_notes=excluded.revision_notes,status='active';

insert into public.sport_rule_profiles(platform_sport_id,engine_id,slug,name,profile_type,source_authority,is_official,status,competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version,federation_code,source_url,effective_from,revision_notes)
select p.id,e.id,'ihf-reference-2025','IHF-style Indoor Handball Reference 2025','federation_reference','IHF',false,'active','group_knockout','goals',1,'team',
'{"halves":2,"half_minutes":30,"players_on_court":7,"steps_max":3,"team_timeouts_configurable":true,"two_minute_suspension":true,"seven_metre_throw":true,"extra_time_configurable":true,"penalty_shootout_configurable":true,"progressive_punishment":true}'::jsonb,
'{"rank_by":["points","goal_difference","goals_for","head_to_head"],"points_win":2,"points_draw":1,"points_loss":0,"group_slots":2}'::jsonb,'2025.07','IHF','https://www.ihf.info/regulations-documents/361?selected=Rules+of+the+Game',date '2025-07-01','Reference profile aligned to IHF amendments effective 1 July 2025; organizer may override competition regulations.'
from public.platform_sports p join public.sport_engines e on e.platform_sport_id=p.id where p.slug='handball'
on conflict(platform_sport_id,slug) do update set rules=excluded.rules,qualification_rule=excluded.qualification_rule,version=excluded.version,federation_code=excluded.federation_code,source_url=excluded.source_url,effective_from=excluded.effective_from,revision_notes=excluded.revision_notes,status='active';

-- Platform defaults inherit reference rules for new Futsal / Handball competitions.
update public.sport_rule_profiles d set
 rules=r.rules,qualification_rule=r.qualification_rule,competition_format=r.competition_format,scoring_mode=r.scoring_mode,participant_mode=r.participant_mode,version='v11',revision_notes='SKOR configurable default derived from current reference profile.'
from public.sport_rule_profiles r, public.platform_sports p
where d.platform_sport_id=p.id and r.platform_sport_id=p.id and d.slug='platform-default'
  and ((p.slug='futsal' and r.slug='fifa-reference-2026') or (p.slug='handball' and r.slug='ihf-reference-2025'));

-- UNIVERSAL COMPETITION WIZARD
create table if not exists public.competition_wizard_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid(),
 step integer not null default 1,
 status text not null default 'draft' check(status in ('draft','validated','completed','cancelled')),
 name text,
 slug text,
 platform_sport_id uuid references public.platform_sports(id) on delete set null,
 rule_profile_id uuid references public.sport_rule_profiles(id) on delete set null,
 competition_format text,
 participant_mode text,
 max_participants integer,
 start_date date,
 end_date date,
 location_city text,
 location_state text,
 is_public boolean not null default true,
 configuration jsonb not null default '{}'::jsonb,
 validation jsonb not null default '{}'::jsonb,
 competition_id text references public.competitions(id) on delete set null,
 tournament_id text references public.tournaments(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_competition_wizard_user on public.competition_wizard_sessions(user_id,status,updated_at desc);
alter table public.competition_wizard_sessions enable row level security;
do $$ begin
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='competition_wizard_sessions' and policyname='competition_wizard_own') then
  create policy competition_wizard_own on public.competition_wizard_sessions for all to authenticated using(user_id=auth.uid() or private.current_user_is_admin()) with check(user_id=auth.uid() or private.current_user_is_admin());
 end if;
end $$;

create or replace function public.finalize_competition_wizard(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare w public.competition_wizard_sessions%rowtype; p public.platform_sports%rowtype; r public.sport_rule_profiles%rowtype; c_id text; t_id text; cslug text; b jsonb;
begin
 select * into w from public.competition_wizard_sessions where id=p_session_id for update;
 if not found then raise exception 'Wizard session not found'; end if;
 if w.user_id<>auth.uid() and not private.current_user_is_admin() then raise exception 'Access denied'; end if;
 if coalesce(trim(w.name),'')='' or w.platform_sport_id is null then raise exception 'Competition name and sport are required'; end if;
 select * into p from public.platform_sports where id=w.platform_sport_id and is_active=true; if not found then raise exception 'Sport unavailable'; end if;
 select * into r from public.sport_rule_profiles where id=coalesce(w.rule_profile_id,(select id from public.sport_rule_profiles where platform_sport_id=p.id and slug='platform-default' and status='active' limit 1));
 if not found then raise exception 'Rule profile unavailable'; end if;
 cslug:=coalesce(nullif(trim(w.slug),''),lower(regexp_replace(trim(w.name),'[^a-zA-Z0-9]+','-','g')));
 cslug:=trim(both '-' from cslug);
 while exists(select 1 from public.competitions where slug=cslug) loop cslug:=cslug||'-'||substr(gen_random_uuid()::text,1,4); end loop;
 insert into public.competitions(name,slug,sport,status,is_public,created_by,platform_sport_id,location_city,location_state,description)
 values(trim(w.name),cslug,p.name,'Draft',w.is_public,w.user_id,p.id,w.location_city,w.location_state,w.configuration->>'description') returning id into c_id;
 insert into public.tournaments(competition_id,name,slug,sport,status,tournament_type,max_teams,start_date,end_date,is_public,created_by,platform_sport_id,location_city,location_state,organizer_name)
 values(c_id,trim(w.name),cslug,p.name,'Draft',coalesce(w.competition_format,r.competition_format,'league'),w.max_participants,w.start_date,w.end_date,w.is_public,w.user_id,p.id,w.location_city,w.location_state,w.configuration->>'organizer_name') returning id into t_id;
 b:=public.attach_sport_engine('competition',c_id,p.slug,r.slug);
 perform public.attach_sport_engine('tournament',t_id,p.slug,r.slug);
 update public.competition_wizard_sessions set status='completed',step=6,competition_id=c_id,tournament_id=t_id,rule_profile_id=r.id,competition_format=coalesce(w.competition_format,r.competition_format),participant_mode=coalesce(w.participant_mode,r.participant_mode),validation=jsonb_build_object('valid',true),updated_at=now() where id=w.id;
 return jsonb_build_object('success',true,'competition_id',c_id,'tournament_id',t_id,'slug',cslug,'sport',p.slug,'rule_profile',r.slug,'binding',b);
end $$;
grant execute on function public.finalize_competition_wizard(uuid) to authenticated;

-- CANONICAL CROSS-SPORT IDENTITY
create table if not exists public.sport_people (
 id uuid primary key default gen_random_uuid(),
 public_code text not null unique default ('SP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
 full_name text not null,
 date_of_birth date,
 gender text,
 nationality text,
 photo_url text,
 email_normalized text,
 phone_normalized text,
 user_id text,
 status text not null default 'active',
 merged_into_id uuid references public.sport_people(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists uq_sport_people_user on public.sport_people(user_id) where user_id is not null;
create index if not exists idx_sport_people_name on public.sport_people(lower(full_name));

create table if not exists public.sport_organizations (
 id uuid primary key default gen_random_uuid(),
 public_code text not null unique default ('SO-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
 name text not null,
 short_name text,
 organization_type text not null default 'club',
 city text,state text,country text default 'Nigeria',logo_url text,
 status text not null default 'active',
 merged_into_id uuid references public.sport_organizations(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_sport_org_name on public.sport_organizations(lower(name));

create table if not exists public.sport_identity_links (
 id uuid primary key default gen_random_uuid(),
 entity_type text not null check(entity_type in ('person','organization')),
 person_id uuid references public.sport_people(id) on delete cascade,
 organization_id uuid references public.sport_organizations(id) on delete cascade,
 source_table text not null, source_id text not null,
 confidence numeric not null default 1, link_status text not null default 'verified',
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(source_table,source_id),
 check((entity_type='person' and person_id is not null and organization_id is null) or (entity_type='organization' and organization_id is not null and person_id is null))
);

-- Backfill canonical player profiles safely: one canonical person per profile.
insert into public.sport_people(full_name,nationality,photo_url,user_id,status)
select pp.full_name,pp.nationality,pp.photo_url,nullif(pp.user_id,''),'active' from public.player_profiles pp
where not exists(select 1 from public.sport_identity_links l where l.source_table='player_profiles' and l.source_id=pp.id)
on conflict(user_id) where user_id is not null do nothing;
insert into public.sport_identity_links(entity_type,person_id,source_table,source_id,confidence,link_status)
select 'person',sp.id,'player_profiles',pp.id,1,'verified'
from public.player_profiles pp join public.sport_people sp on (sp.user_id is not null and sp.user_id=nullif(pp.user_id,'')) or (sp.user_id is null and lower(sp.full_name)=lower(pp.full_name) and coalesce(sp.photo_url,'')=coalesce(pp.photo_url,''))
where not exists(select 1 from public.sport_identity_links l where l.source_table='player_profiles' and l.source_id=pp.id)
on conflict(source_table,source_id) do nothing;

-- Backfill clubs and GATIG institutions as organizations without merging by name automatically.
insert into public.sport_organizations(name,short_name,organization_type,city,state,logo_url)
select c.name,null,'club',c.city,c.state,c.logo_url from public.clubs c
where not exists(select 1 from public.sport_identity_links l where l.source_table='clubs' and l.source_id=c.id);
insert into public.sport_identity_links(entity_type,organization_id,source_table,source_id)
select 'organization',so.id,'clubs',c.id from public.clubs c join public.sport_organizations so on so.organization_type='club' and lower(so.name)=lower(c.name) and coalesce(so.city,'')=coalesce(c.city,'')
where not exists(select 1 from public.sport_identity_links l where l.source_table='clubs' and l.source_id=c.id)
on conflict(source_table,source_id) do nothing;

alter table public.game_athletes add column if not exists sport_person_id uuid references public.sport_people(id) on delete set null;
alter table public.game_institutions add column if not exists sport_organization_id uuid references public.sport_organizations(id) on delete set null;
alter table public.player_profiles add column if not exists sport_person_id uuid references public.sport_people(id) on delete set null;
alter table public.clubs add column if not exists sport_organization_id uuid references public.sport_organizations(id) on delete set null;
update public.player_profiles pp set sport_person_id=l.person_id from public.sport_identity_links l where l.source_table='player_profiles' and l.source_id=pp.id and pp.sport_person_id is null;
update public.clubs c set sport_organization_id=l.organization_id from public.sport_identity_links l where l.source_table='clubs' and l.source_id=c.id and c.sport_organization_id is null;

create or replace function public.resolve_or_create_sport_person(p_full_name text,p_email text default null,p_phone text default null,p_user_id text default null,p_photo_url text default null,p_date_of_birth date default null,p_gender text default null)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare x uuid; en text:=lower(nullif(trim(p_email),'')); ph text:=regexp_replace(coalesce(p_phone,''),'[^0-9+]','','g');
begin
 if coalesce(trim(p_full_name),'')='' then raise exception 'Full name required'; end if;
 if p_user_id is not null then select id into x from public.sport_people where user_id=p_user_id and merged_into_id is null limit 1; end if;
 if x is null and en is not null then select id into x from public.sport_people where email_normalized=en and merged_into_id is null limit 1; end if;
 if x is null and ph<>'' then select id into x from public.sport_people where phone_normalized=ph and merged_into_id is null limit 1; end if;
 if x is null then insert into public.sport_people(full_name,email_normalized,phone_normalized,user_id,photo_url,date_of_birth,gender) values(trim(p_full_name),en,nullif(ph,''),p_user_id,p_photo_url,p_date_of_birth,p_gender) returning id into x;
 else update public.sport_people set full_name=coalesce(nullif(trim(p_full_name),''),full_name),photo_url=coalesce(p_photo_url,photo_url),date_of_birth=coalesce(p_date_of_birth,date_of_birth),gender=coalesce(p_gender,gender),updated_at=now() where id=x; end if;
 return x;
end $$;
grant execute on function public.resolve_or_create_sport_person(text,text,text,text,text,date,text) to authenticated,service_role;

-- UNIVERSAL DRAW / BRACKET AUTOMATION
create table if not exists public.sport_engine_draws (
 id uuid primary key default gen_random_uuid(), binding_id uuid not null references public.sport_engine_bindings(id) on delete cascade,
 draw_type text not null, title text not null default 'Main Draw', status text not null default 'draft',
 participant_count integer not null default 0, group_count integer, seed_mode text not null default 'manual',
 configuration jsonb not null default '{}'::jsonb, generated_by uuid, generated_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.sport_engine_draw_entries (
 id uuid primary key default gen_random_uuid(), draw_id uuid not null references public.sport_engine_draws(id) on delete cascade,
 participant_id text not null, participant_name text, seed integer, pool text, metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), unique(draw_id,participant_id)
);

create or replace function public.generate_sport_engine_draw(p_binding_id uuid,p_participants jsonb,p_draw_type text,p_group_count integer default null,p_title text default 'Main Draw')
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare d uuid; a jsonb; arr jsonb[]:=array[]::jsonb[]; n int; i int; j int; gc int; g_ids uuid[]:=array[]::uuid[]; ev uuid; prev uuid[]:=array[]::uuid[]; cur uuid[]:=array[]::uuid[]; rounds int; matchno int; home jsonb; away jsonb; gidx int;
begin
 if not private.can_manage_sport_binding(p_binding_id) then raise exception 'Sport engine management access required'; end if;
 if jsonb_typeof(p_participants)<>'array' or jsonb_array_length(p_participants)<2 then raise exception 'At least two participants required'; end if;
 if p_draw_type not in ('knockout','round_robin','group_knockout') then raise exception 'Unsupported draw type'; end if;
 insert into public.sport_engine_draws(binding_id,draw_type,title,status,participant_count,group_count,generated_by,generated_at)
 values(p_binding_id,p_draw_type,coalesce(nullif(trim(p_title),''),'Main Draw'),'generated',jsonb_array_length(p_participants),p_group_count,auth.uid(),now()) returning id into d;
 for a in select * from jsonb_array_elements(p_participants) loop
  insert into public.sport_engine_draw_entries(draw_id,participant_id,participant_name,seed,metadata) values(d,a->>'id',a->>'name',nullif(a->>'seed','')::int,coalesce(a->'metadata','{}'::jsonb));
  arr:=array_append(arr,a);
 end loop;
 n:=array_length(arr,1);
 if p_draw_type='round_robin' then
  matchno:=0;
  for i in 1..n-1 loop for j in i+1..n loop
   matchno:=matchno+1; home:=arr[i]; away:=arr[j];
   select (public.create_sport_engine_event(p_binding_id,coalesce(home->>'name','Home')||' vs '||coalesce(away->>'name','Away'),'Round Robin',null,i,null,null,home->>'id',away->>'id',home->>'name',away->>'name',null,'none',null,null)->>'event_id')::uuid into ev;
   update public.sport_engine_events set bracket_order=matchno where id=ev;
  end loop; end loop;
 elsif p_draw_type='group_knockout' then
  gc:=greatest(2,coalesce(p_group_count,2));
  for i in 1..gc loop g_ids:=array_append(g_ids,public.create_sport_engine_group(p_binding_id,'Group '||chr(64+i),2)); end loop;
  for i in 1..n loop gidx:=((i-1)%gc)+1; perform public.add_sport_engine_group_member(g_ids[gidx],arr[i]->>'id',arr[i]->>'name',nullif(arr[i]->>'seed','')::int); end loop;
  for gidx in 1..gc loop
   for i in 1..n loop
    if ((i-1)%gc)+1<>gidx then continue; end if;
    for j in i+1..n loop
     if ((j-1)%gc)+1<>gidx then continue; end if;
     home:=arr[i];away:=arr[j];
     perform public.create_sport_engine_event(p_binding_id,coalesce(home->>'name','Home')||' vs '||coalesce(away->>'name','Away'),'Group Stage',g_ids[gidx],1,null,null,home->>'id',away->>'id',home->>'name',away->>'name',null,'none',null,null);
    end loop;
   end loop;
  end loop;
 else
  -- Create first knockout round. BYEs are represented as auto-advance events and can be finalized after seeding review.
  matchno:=0; i:=1;
  while i<=n loop
   matchno:=matchno+1; home:=arr[i]; away:=case when i+1<=n then arr[i+1] else null end;
   select (public.create_sport_engine_event(p_binding_id,coalesce(home->>'name','Home')||' vs '||coalesce(away->>'name','BYE'),'Knockout',null,1,null,null,home->>'id',case when away is null then null else away->>'id' end,home->>'name',case when away is null then 'BYE' else away->>'name' end,null,'none',null,null)->>'event_id')::uuid into ev;
   update public.sport_engine_events set bracket_order=matchno,score_detail=case when away is null then jsonb_build_object('bye',true) else score_detail end where id=ev;
   prev:=array_append(prev,ev); i:=i+2;
  end loop;
  rounds:=ceil(log(2,greatest(2,n)));
  for i in 2..rounds loop
   cur:=array[]::uuid[]; matchno:=0; j:=1;
   while j<=array_length(prev,1) loop
    matchno:=matchno+1;
    select (public.create_sport_engine_event(p_binding_id,'Winner Match '||j||' vs Winner Match '||least(j+1,array_length(prev,1)),'Knockout',null,i,null,null,null,null,'TBD','TBD',null,case when i=rounds then 'gold_silver' else 'none' end,null,null)->>'event_id')::uuid into ev;
    update public.sport_engine_events set bracket_order=matchno where id=ev;
    update public.sport_engine_events set next_event_id=ev,next_slot='home' where id=prev[j];
    if j+1<=array_length(prev,1) then update public.sport_engine_events set next_event_id=ev,next_slot='away' where id=prev[j+1]; end if;
    cur:=array_append(cur,ev); j:=j+2;
   end loop;
   prev:=cur;
  end loop;
 end if;
 return jsonb_build_object('success',true,'draw_id',d,'draw_type',p_draw_type,'participants',n,'events_created',(select count(*) from public.sport_engine_events e where e.binding_id=p_binding_id and e.created_at>=(select generated_at from public.sport_engine_draws where id=d)));
end $$;
grant execute on function public.generate_sport_engine_draw(uuid,jsonb,text,integer,text) to authenticated;

-- RECORDS, RANKINGS AND HISTORY
create table if not exists public.sport_achievements (
 id uuid primary key default gen_random_uuid(), platform_sport_id uuid not null references public.platform_sports(id),
 binding_id uuid references public.sport_engine_bindings(id) on delete set null, achievement_type text not null,
 person_id uuid references public.sport_people(id) on delete set null, organization_id uuid references public.sport_organizations(id) on delete set null,
 title text not null, category text, value_numeric numeric, value_text text, unit text, rank integer,
 event_date date, competition_id text, tournament_id text, game_id uuid, source_event_id text,
 verification_status text not null default 'verified', metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_sport_achievements_sport_date on public.sport_achievements(platform_sport_id,event_date desc);
create index if not exists idx_sport_achievements_person on public.sport_achievements(person_id,platform_sport_id);
create index if not exists idx_sport_achievements_org on public.sport_achievements(organization_id,platform_sport_id);

create table if not exists public.sport_records (
 id uuid primary key default gen_random_uuid(), platform_sport_id uuid not null references public.platform_sports(id),
 record_scope text not null default 'platform', scope_id text, record_key text not null, title text not null, category text,
 holder_person_id uuid references public.sport_people(id) on delete set null, holder_organization_id uuid references public.sport_organizations(id) on delete set null,
 value_numeric numeric, value_text text, unit text, better_direction text not null default 'higher' check(better_direction in ('higher','lower','exact')),
 set_at date, source_achievement_id uuid references public.sport_achievements(id) on delete set null, status text not null default 'active', metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(platform_sport_id,record_scope,scope_id,record_key,category)
);

create table if not exists public.sport_rankings (
 id uuid primary key default gen_random_uuid(), platform_sport_id uuid not null references public.platform_sports(id),
 ranking_scope text not null default 'platform', scope_id text, entity_type text not null check(entity_type in ('person','organization')),
 person_id uuid references public.sport_people(id) on delete cascade, organization_id uuid references public.sport_organizations(id) on delete cascade,
 ranking_points numeric not null default 0, rank integer, previous_rank integer, wins integer not null default 0, podiums integer not null default 0, titles integer not null default 0,
 appearances integer not null default 0, methodology_version text not null default 'skor-v1', metadata jsonb not null default '{}'::jsonb, calculated_at timestamptz not null default now(),
 check((entity_type='person' and person_id is not null and organization_id is null) or (entity_type='organization' and organization_id is not null and person_id is null))
);
create unique index if not exists uq_sport_rank_person on public.sport_rankings(platform_sport_id,ranking_scope,coalesce(scope_id,''),person_id) where entity_type='person';
create unique index if not exists uq_sport_rank_org on public.sport_rankings(platform_sport_id,ranking_scope,coalesce(scope_id,''),organization_id) where entity_type='organization';

create or replace function public.rebuild_sport_rankings(p_platform_sport_id uuid,p_scope text default 'platform',p_scope_id text default null)
returns jsonb language plpgsql security definer set search_path=public,private as $$
begin
 if not private.current_user_is_admin() and auth.uid() is null then raise exception 'Authentication required'; end if;
 delete from public.sport_rankings where platform_sport_id=p_platform_sport_id and ranking_scope=p_scope and coalesce(scope_id,'')=coalesce(p_scope_id,'');
 insert into public.sport_rankings(platform_sport_id,ranking_scope,scope_id,entity_type,person_id,ranking_points,wins,podiums,titles,appearances)
 select p_platform_sport_id,p_scope,p_scope_id,'person',a.person_id,
  sum(case when a.achievement_type='title' then 100 when a.rank=1 then 60 when a.rank=2 then 40 when a.rank=3 then 25 when a.achievement_type='win' then 10 else 2 end),
  count(*) filter(where a.rank=1 or a.achievement_type='win'),count(*) filter(where a.rank between 1 and 3),count(*) filter(where a.achievement_type='title'),count(*)
 from public.sport_achievements a where a.platform_sport_id=p_platform_sport_id and a.person_id is not null and a.verification_status='verified'
 group by a.person_id;
 insert into public.sport_rankings(platform_sport_id,ranking_scope,scope_id,entity_type,organization_id,ranking_points,wins,podiums,titles,appearances)
 select p_platform_sport_id,p_scope,p_scope_id,'organization',a.organization_id,
  sum(case when a.achievement_type='title' then 100 when a.rank=1 then 60 when a.rank=2 then 40 when a.rank=3 then 25 when a.achievement_type='win' then 10 else 2 end),
  count(*) filter(where a.rank=1 or a.achievement_type='win'),count(*) filter(where a.rank between 1 and 3),count(*) filter(where a.achievement_type='title'),count(*)
 from public.sport_achievements a where a.platform_sport_id=p_platform_sport_id and a.organization_id is not null and a.verification_status='verified'
 group by a.organization_id;
 with q as (select id,dense_rank() over(order by ranking_points desc,titles desc,wins desc) r from public.sport_rankings where platform_sport_id=p_platform_sport_id and ranking_scope=p_scope and coalesce(scope_id,'')=coalesce(p_scope_id,'')) update public.sport_rankings s set rank=q.r,calculated_at=now() from q where s.id=q.id;
 return jsonb_build_object('success',true,'rows',(select count(*) from public.sport_rankings where platform_sport_id=p_platform_sport_id and ranking_scope=p_scope and coalesce(scope_id,'')=coalesce(p_scope_id,'')));
end $$;
grant execute on function public.rebuild_sport_rankings(uuid,text,text) to authenticated;

-- GATIG LOAD / SIMULATION / GO-LIVE CHECKLIST
create table if not exists public.game_simulation_runs (
 id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
 run_type text not null default 'readiness', status text not null default 'completed', score numeric not null default 0,
 checks jsonb not null default '[]'::jsonb, warnings jsonb not null default '[]'::jsonb, executed_by uuid, created_at timestamptz not null default now()
);

create or replace function public.run_game_readiness_simulation(p_game_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare checks jsonb:='[]'::jsonb; warnings jsonb:='[]'::jsonb; total int:=0; pass int:=0; c int; score numeric; rid uuid;
begin
 if not private.can_manage_game(p_game_id) then raise exception 'Games management access required'; end if;
 -- Core checks
 total:=total+1; select count(*) into c from public.game_sports where game_id=p_game_id; if c>=1 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('No sports configured'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','sports','pass',c>=1,'value',c));
 total:=total+1; select count(*) into c from public.game_sports where game_id=p_game_id and sport_engine_id is not null and rule_profile_id is not null; if c=(select count(*) from public.game_sports where game_id=p_game_id) and c>0 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('Some Games sports are not bound to canonical engines/rules'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','engine_bindings','pass',c=(select count(*) from public.game_sports where game_id=p_game_id),'value',c));
 total:=total+1; select count(*) into c from public.game_institutions where game_id=p_game_id and registration_status in ('approved','accredited'); if c>0 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('No approved/accredited institutions loaded yet'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','institutions','pass',c>0,'value',c));
 total:=total+1; select count(*) into c from public.game_athletes where game_id=p_game_id and registration_status='approved'; if c>0 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('No approved athletes loaded yet'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','athletes','pass',c>0,'value',c));
 total:=total+1; select count(*) into c from public.game_events where game_id=p_game_id; if c>0 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('Official technical programme/draw not loaded'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','events','pass',c>0,'value',c));
 total:=total+1; select count(*) into c from public.game_events where game_id=p_game_id and venue_id is null; if c=0 and exists(select 1 from public.game_events where game_id=p_game_id) then pass:=pass+1; else warnings:=warnings||jsonb_build_array('Some/no events are missing venue assignment'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','venues','pass',c=0 and exists(select 1 from public.game_events where game_id=p_game_id),'missing',c));
 total:=total+1; select count(*) into c from public.game_schedule_clashes where game_id=p_game_id; if c=0 then pass:=pass+1; else warnings:=warnings||jsonb_build_array('Schedule conflicts detected'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','clashes','pass',c=0,'value',c));
 total:=total+1; if (select medal_rule_status='confirmed' from public.multi_sport_games where id=p_game_id) then pass:=pass+1; else warnings:=warnings||jsonb_build_array('Medal ranking rule is not officially confirmed'); end if; checks:=checks||jsonb_build_array(jsonb_build_object('key','medal_rule','pass',(select medal_rule_status='confirmed' from public.multi_sport_games where id=p_game_id)));
 score:=round((pass::numeric/greatest(total,1))*100,1);
 insert into public.game_simulation_runs(game_id,run_type,status,score,checks,warnings,executed_by) values(p_game_id,'readiness',case when score=100 then 'passed' else 'attention_required' end,score,checks,warnings,auth.uid()) returning id into rid;
 return jsonb_build_object('success',true,'run_id',rid,'score',score,'passed',pass,'total',total,'checks',checks,'warnings',warnings);
end $$;
grant execute on function public.run_game_readiness_simulation(uuid) to authenticated;

-- RLS for public read / admin-write registries and records
alter table public.sport_people enable row level security; alter table public.sport_organizations enable row level security; alter table public.sport_identity_links enable row level security;
alter table public.sport_engine_draws enable row level security; alter table public.sport_engine_draw_entries enable row level security;
alter table public.sport_achievements enable row level security; alter table public.sport_records enable row level security; alter table public.sport_rankings enable row level security; alter table public.game_simulation_runs enable row level security;
do $$ begin
 if not exists(select 1 from pg_policies where tablename='sport_people' and policyname='sport_people_public_read') then create policy sport_people_public_read on public.sport_people for select to public using(status='active' and merged_into_id is null); end if;
 if not exists(select 1 from pg_policies where tablename='sport_organizations' and policyname='sport_org_public_read') then create policy sport_org_public_read on public.sport_organizations for select to public using(status='active' and merged_into_id is null); end if;
 if not exists(select 1 from pg_policies where tablename='sport_achievements' and policyname='sport_achievements_public_read') then create policy sport_achievements_public_read on public.sport_achievements for select to public using(verification_status='verified'); end if;
 if not exists(select 1 from pg_policies where tablename='sport_records' and policyname='sport_records_public_read') then create policy sport_records_public_read on public.sport_records for select to public using(status='active'); end if;
 if not exists(select 1 from pg_policies where tablename='sport_rankings' and policyname='sport_rankings_public_read') then create policy sport_rankings_public_read on public.sport_rankings for select to public using(true); end if;
 if not exists(select 1 from pg_policies where tablename='sport_engine_draws' and policyname='sport_draw_manage') then create policy sport_draw_manage on public.sport_engine_draws for all to authenticated using(private.can_manage_sport_binding(binding_id)) with check(private.can_manage_sport_binding(binding_id)); end if;
 if not exists(select 1 from pg_policies where tablename='sport_engine_draw_entries' and policyname='sport_draw_entry_manage') then create policy sport_draw_entry_manage on public.sport_engine_draw_entries for all to authenticated using(exists(select 1 from public.sport_engine_draws d where d.id=draw_id and private.can_manage_sport_binding(d.binding_id))) with check(exists(select 1 from public.sport_engine_draws d where d.id=draw_id and private.can_manage_sport_binding(d.binding_id))); end if;
 if not exists(select 1 from pg_policies where tablename='game_simulation_runs' and policyname='game_sim_manage') then create policy game_sim_manage on public.game_simulation_runs for all to authenticated using(private.can_manage_game(game_id)) with check(private.can_manage_game(game_id)); end if;
end $$;

grant select on public.sport_people,public.sport_organizations,public.sport_achievements,public.sport_records,public.sport_rankings to anon,authenticated;
grant select,insert,update,delete on public.competition_wizard_sessions,public.sport_engine_draws,public.sport_engine_draw_entries to authenticated;
grant select on public.sport_identity_links to authenticated;
grant select,insert,update,delete on public.game_simulation_runs to authenticated;

-- Platform engine version bump for active specialist engines.
update public.sport_engines set version='v11' where lifecycle_status='ready';
