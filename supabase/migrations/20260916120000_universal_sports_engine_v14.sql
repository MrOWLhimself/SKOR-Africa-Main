-- SKOR Universal Sports Engine V14
-- Additive contract and read model. Existing football matches remain authoritative.

create table if not exists public.sport_engine_runtime_contracts (
  id uuid primary key default gen_random_uuid(),
  platform_sport_id uuid not null unique references public.platform_sports(id) on delete cascade,
  sport_slug text not null unique,
  ui_key text not null default 'generic',
  scoring_model text not null default 'points',
  event_unit text not null default 'match',
  supports_live_event_feed boolean not null default false,
  scoreboard_fields jsonb not null default '[]'::jsonb,
  control_actions jsonb not null default '[]'::jsonb,
  event_types jsonb not null default '[]'::jsonb,
  variants jsonb not null default '[]'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sport_engine_runtime_contracts
  add column if not exists contract_version text not null default 'v14',
  add column if not exists engine_family text,
  add column if not exists participant_mode text not null default 'team',
  add column if not exists result_direction text not null default 'higher_wins',
  add column if not exists operator_status text not null default 'profile_ready',
  add column if not exists supported_contexts jsonb not null default '["competition","tournament","game_sport"]'::jsonb,
  add column if not exists source_adapter text not null default 'native_event';

alter table public.sport_engine_runtime_contracts enable row level security;
drop policy if exists sport_runtime_contracts_public_read on public.sport_engine_runtime_contracts;
drop policy if exists sport_engine_runtime_contracts_public_read on public.sport_engine_runtime_contracts;
create policy sport_engine_runtime_contracts_public_read on public.sport_engine_runtime_contracts
  for select to public using (true);
drop policy if exists sport_runtime_contracts_admin_write on public.sport_engine_runtime_contracts;
create policy sport_runtime_contracts_admin_write on public.sport_engine_runtime_contracts
  for all to authenticated
  using (private.current_user_is_admin())
  with check (private.current_user_is_admin());
grant select on public.sport_engine_runtime_contracts to anon, authenticated;
grant insert, update, delete on public.sport_engine_runtime_contracts to authenticated;

-- Complete the catalog gaps without changing any existing engine.
insert into public.sport_engines(
  platform_sport_id,engine_key,engine_family,engine_type,version,lifecycle_status,
  automation_enabled,supports_team,supports_individual,supports_groups,
  supports_knockout,supports_sets,supports_timed_performance,supports_medals,capabilities
)
select p.id,x.engine_key,x.family,x.engine_type,'v14','profile_ready',false,
       x.team,x.individual,x.groups,x.knockout,x.sets,x.timed,x.medals,x.capabilities
from (values
  ('snooker','snooker-core','frame_match','cue_sport',true,true,true,true,true,false,false,
   '{"frames":true,"best_of_frames":true,"breaks":true,"fouls":true}'::jsonb),
  ('marching','marching-core','judged_performance','judged_team',true,false,false,false,false,true,true,
   '{"judging_panels":true,"criteria_scores":true,"penalties":true,"rankings":true}'::jsonb)
) x(slug,engine_key,family,engine_type,team,individual,groups,knockout,sets,timed,medals,capabilities)
join public.platform_sports p on p.slug=x.slug
on conflict(platform_sport_id) do nothing;

insert into public.sport_rule_profiles(
  platform_sport_id,engine_id,slug,name,profile_type,source_authority,is_official,status,
  competition_format,scoring_mode,best_of_default,participant_mode,rules,qualification_rule,version
)
select p.id,e.id,'platform-default',p.name||' — Platform Default','platform_default',
       'SKOR configurable default',false,'active',x.format,x.scoring,x.best_of,x.participant,
       x.rules,x.qualification,'v14'
from (values
  ('snooker','knockout','frames',7,'athlete',
   '{"best_of_configurable":true,"draw_allowed":false,"foul_points":true,"highest_break":true}'::jsonb,
   '{"winner_advances":true}'::jsonb),
  ('marching','judged_final','judged_score',1,'team',
   '{"ranking_direction":"desc","criteria_configurable":true,"penalties":true,"status_codes":["OK","DNS","DQ"]}'::jsonb,
   '{"rank_by":["final_score","tie_break_score"]}'::jsonb)
) x(slug,format,scoring,best_of,participant,rules,qualification)
join public.platform_sports p on p.slug=x.slug
join public.sport_engines e on e.platform_sport_id=p.id
on conflict(platform_sport_id,slug) do nothing;

-- Promote every catalog item to the common V14 contract while preserving its maturity status.
insert into public.sport_engine_runtime_contracts(
  platform_sport_id,sport_slug,ui_key,scoring_model,event_unit,supports_live_event_feed,
  scoreboard_fields,control_actions,event_types,variants,notes,contract_version,
  engine_family,participant_mode,result_direction,operator_status,supported_contexts,source_adapter
)
select p.id,p.slug,
       case
         when p.slug='football' then 'football'
         when e.engine_family in ('set_match','series_match','frame_match') then 'units'
         when e.engine_family in ('performance','judged_performance') then 'performance'
         when e.engine_family='board_match' then 'boards'
         when e.engine_family='leaderboard_points' then 'leaderboard'
         when e.engine_family='combat_bracket' then 'combat'
         else 'score'
       end,
       coalesce(r.scoring_mode,e.engine_family),
       case when e.engine_family in ('set_match','series_match','frame_match') then 'unit'
            when e.engine_family in ('performance','judged_performance') then 'attempt'
            when e.engine_family='board_match' then 'board' else 'event' end,
       coalesce((e.capabilities->>'live_events')::boolean,false),
       jsonb_build_array('home_name','away_name','home_score','away_score','status'),
       case when e.automation_enabled then '["create","score","verify"]'::jsonb else '["create","record","review"]'::jsonb end,
       '[]'::jsonb,'[]'::jsonb,
       'Universal V14 contract. The authoritative adapter is selected by context; existing specialist runtimes are preserved.',
       'v14',e.engine_family,coalesce(r.participant_mode,'team'),
       case when coalesce(r.rules->>'ranking_direction','desc')='asc' then 'lower_wins' else 'higher_wins' end,
       e.lifecycle_status,'["competition","tournament","game_sport"]'::jsonb,
       case when p.slug='football' then 'football_match' else 'native_event' end
from public.platform_sports p
join public.sport_engines e on e.platform_sport_id=p.id
left join public.sport_rule_profiles r on r.platform_sport_id=p.id and r.slug='platform-default' and r.status='active'
where p.is_active=true and p.is_competition_sport=true
on conflict(sport_slug) do update set
  platform_sport_id=excluded.platform_sport_id,
  contract_version='v14',engine_family=excluded.engine_family,
  participant_mode=excluded.participant_mode,result_direction=excluded.result_direction,
  operator_status=excluded.operator_status,supported_contexts=excluded.supported_contexts,
  source_adapter=excluded.source_adapter,updated_at=now();

-- One normalized, read-only event projection. No scores are copied between source engines.
create or replace view public.universal_sport_events_v14
with (security_invoker=true) as
select
  'native_event'::text source_type,e.id::text source_id,e.binding_id,
  e.platform_sport_id,p.slug sport_slug,p.name sport_name,b.context_type,b.context_id,
  e.title,e.stage,e.category,e.gender,e.event_date,e.start_time,
  e.home_participant_id,e.away_participant_id,e.home_name,e.away_name,
  e.home_score,e.away_score,e.winner_participant_id,e.status,e.verification_status,
  e.scoring_mode,e.score_detail,e.created_at,e.updated_at
from public.sport_engine_events e
join public.sport_engine_bindings b on b.id=e.binding_id
join public.platform_sports p on p.id=e.platform_sport_id
where e.mirror_game_event_id is null
union all
select
  'game_event',g.id::text,b.id,b.platform_sport_id,p.slug,p.name,b.context_type,b.context_id,
  g.title,g.stage,g.category,g.gender,g.event_date,g.start_time,
  coalesce(g.home_institution_id,g.home_athlete_id)::text,
  coalesce(g.away_institution_id,g.away_athlete_id)::text,g.home_name,g.away_name,
  g.home_score,g.away_score,coalesce(g.winner_institution_id,g.winner_athlete_id)::text,
  g.status,g.verification_status,g.scoring_mode,g.score_detail,g.created_at,g.updated_at
from public.game_events g
join public.sport_engine_bindings b on b.context_type='game_sport' and b.game_sport_id=g.sport_id and b.status='active'
join public.platform_sports p on p.id=b.platform_sport_id
union all
select
  'football_match',m.id,b.id,b.platform_sport_id,p.slug,p.name,b.context_type,b.context_id,
  concat_ws(' vs ',m.home_team_name,m.away_team_name),coalesce(m.stage,m.round_name),m.category,null::text,
  m.match_date,m.match_time,m.home_team_id,m.away_team_id,m.home_team_name,m.away_team_name,
  m.home_score::numeric,m.away_score::numeric,
  case when m.home_score>m.away_score then m.home_team_id when m.away_score>m.home_score then m.away_team_id end,
  m.status,coalesce(m.final_score_confirmation_status,case when m.official_verified_lock then 'verified' else 'pending' end),
  'goals',jsonb_build_object('went_to_pens',m.went_to_pens,'home_pens',coalesce(m.home_score_pens,m.home_penalty_score),'away_pens',coalesce(m.away_score_pens,m.away_penalty_score)),
  m.created_at,m.updated_at
from public.matches m
join lateral (
  select bx.* from public.sport_engine_bindings bx
  join public.platform_sports px on px.id=bx.platform_sport_id and px.slug='football'
  where bx.status='active' and (
    (bx.context_type='tournament' and bx.context_id=m.tournament_id) or
    (bx.context_type='competition' and bx.context_id=m.competition_id)
  )
  order by (bx.context_type='tournament') desc limit 1
) b on true
join public.platform_sports p on p.id=b.platform_sport_id;

grant select on public.universal_sport_events_v14 to anon,authenticated;

create or replace function public.get_universal_sport_console(p_context_type text,p_context_id text)
returns jsonb language sql stable security invoker set search_path=public as $$
  select jsonb_build_object(
    'engine',public.resolve_sport_engine(p_context_type,p_context_id),
    'contract',coalesce((select to_jsonb(c) from public.sport_engine_runtime_contracts c
      join public.sport_engine_bindings b on b.platform_sport_id=c.platform_sport_id
      where b.context_type=p_context_type and b.context_id=p_context_id and b.status='active' limit 1),'{}'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(u) order by u.event_date,u.start_time)
      from public.universal_sport_events_v14 u where u.context_type=p_context_type and u.context_id=p_context_id),'[]'::jsonb)
  )
$$;
revoke all on function public.get_universal_sport_console(text,text) from public;
grant execute on function public.get_universal_sport_console(text,text) to anon,authenticated;

comment on view public.universal_sport_events_v14 is
  'Read-only universal event projection. football_match, game_event and native_event rows remain authoritative in their source tables.';
comment on function public.get_universal_sport_console is
  'Returns the V14 engine contract and normalized events for one competition, tournament or Games sport context.';
