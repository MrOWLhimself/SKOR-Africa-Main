create table public.competition_source_player_snapshots (
 source_id uuid not null references public.competition_sync_sources(id), external_id text not null,
 season_id text not null, competition_id text not null, tournament_id text not null,
 profile_id text not null references public.player_profiles(id), tournament_player_id text not null,
 team_id text not null, player_name text not null, source_url text not null,
 source_payload jsonb not null, checked_at timestamptz not null default now(),
 primary key(source_id,external_id,season_id), unique(tournament_id,profile_id)
);
alter table public.competition_source_player_snapshots enable row level security;
create policy source_player_snapshot_visible on public.competition_source_player_snapshots for select to anon,authenticated using (
 exists(select 1 from public.player_profiles p where p.id=profile_id and (p.is_public or p.user_id=auth.uid()::text))
);
grant select on public.competition_source_player_snapshots to anon,authenticated;
grant all on public.competition_source_player_snapshots to service_role;

create function public.sync_1xcup_player_snapshot(p_payload jsonb,p_checked_at timestamptz default now()) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_profile text; v_registration record; v_external text:=p_payload->>'id'; v_url text; v_source uuid;
begin
 select id into v_source from competition_sync_sources where id='15de7a2e-d346-41eb-b849-c6d67c6d4b75';
 if p_payload->>'selectedSeasonId'<>'1' or p_payload->'stats' is null then raise exception 'SOURCE_SEASON_OR_STATS_INVALID'; end if;
 v_url:='https://1xcup.ng/players/'||(p_payload->>'slug');
 if (p_payload->>'slug') !~ ('-'||v_external||'$') then raise exception 'SOURCE_IDENTITY_MISMATCH'; end if;
 select local_id into v_profile from competition_sync_entity_links where source_id=v_source and entity_type='PLAYER' and external_id=v_external;
 if v_profile is null then return jsonb_build_object('ok',false,'external_id',v_external,'reason','PLAYER_MAPPING_REQUIRED'); end if;
 select id,team_id into v_registration from tournament_players where profile_id=v_profile and tournament_id='1xcup-2026-tournament';
 if not found or (select count(*) from tournament_players where profile_id=v_profile and tournament_id='1xcup-2026-tournament')<>1 then
 return jsonb_build_object('ok',false,'external_id',v_external,'reason','REGISTRATION_REVIEW_REQUIRED'); end if;
 if not exists(select 1 from competition_sync_entity_links l where l.source_id=v_source and l.entity_type='TEAM' and l.local_id=v_registration.team_id and (l.metadata->>'source_url'='https://1xcup.ng/teams/'||(p_payload->>'clubSlug') or l.external_id=substring(p_payload->>'clubSlug' from '[0-9]+$'))) then
 return jsonb_build_object('ok',false,'external_id',v_external,'reason','TEAM_MAPPING_REVIEW_REQUIRED'); end if;
 insert into competition_source_player_snapshots values(v_source,v_external,'1xcup-2026','1xcup-competition','1xcup-2026-tournament',v_profile,v_registration.id,v_registration.team_id,p_payload->>'name',v_url,p_payload,p_checked_at)
 on conflict(source_id,external_id,season_id) do update set source_payload=excluded.source_payload,checked_at=excluded.checked_at,player_name=excluded.player_name,team_id=excluded.team_id,tournament_player_id=excluded.tournament_player_id where competition_source_player_snapshots.checked_at<=excluded.checked_at;
 update competition_sync_entity_links set metadata=coalesce(metadata,'{}')||jsonb_build_object('player_stats_checked_at',p_checked_at),updated_at=now() where source_id=v_source and entity_type='PLAYER' and external_id=v_external;
 update player_profiles set age=case when (p_payload->>'age')~'^[0-9]+$' then (p_payload->>'age')::numeric else age end,
 nationality=coalesce(nullif(p_payload->>'country',''),nationality), primary_position=coalesce(nullif(p_payload->>'position',''),primary_position),updated_at=now()
 where id=v_profile and nullif(user_id,'') is null;
 return jsonb_build_object('ok',true,'external_id',v_external,'profile_id',v_profile);
end $$;
revoke all on function public.sync_1xcup_player_snapshot(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_1xcup_player_snapshot(jsonb,timestamptz) to service_role;

create view public.player_season_statistics_unified with(security_invoker=true) as
with ledger as (
 select tournament_id,season_id,competition_id,profile_id, max(tournament_player_id) tournament_player_id,
 max(player_name) display_name,max(team_id) team_id,
 sum(goals) goals,sum(assists) assists,sum(yellow_cards) yellow_cards,sum(red_cards) red_cards,
 count(distinct match_id) filter(where appearance_confirmed) appearances,
 sum(minutes_played) filter(where appearance_confirmed) minutes_played,
 count(*) filter(where appearance_confirmed and clean_sheet) clean_sheets,
 count(*) filter(where appearance_confirmed and player_of_match) motm_awards,
 sum(penalties_scored) penalties_scored,sum(penalties_missed) penalties_missed
 from player_match_records where verification_status<>'disputed' and profile_id is not null group by 1,2,3,4
)
select coalesce(s.tournament_id,l.tournament_id) tournament_id,coalesce(s.season_id,l.season_id) season_id,
 coalesce(s.competition_id,l.competition_id) competition_id,coalesce(s.profile_id,l.profile_id) profile_id,
 coalesce(s.tournament_player_id,l.tournament_player_id) tournament_player_id,coalesce(s.team_id,l.team_id) team_id,
 coalesce(s.player_name,l.display_name) display_name,
 coalesce((s.source_payload#>>'{stats,goals}')::bigint,l.goals,0) goals,
 coalesce((s.source_payload#>>'{stats,assists}')::bigint,l.assists,0) assists,
 coalesce((s.source_payload#>>'{stats,yellowCards}')::bigint,l.yellow_cards,0) yellow_cards,
 coalesce((s.source_payload#>>'{stats,redCards}')::bigint,l.red_cards,0) red_cards,
 coalesce((s.source_payload#>>'{stats,matchesPlayed}')::bigint,l.appearances,0) appearances,
 coalesce((s.source_payload#>>'{stats,mvp}')::bigint,l.motm_awards,0) motm_awards,
 l.minutes_played,coalesce(l.clean_sheets,0) clean_sheets,coalesce(l.penalties_scored,0) penalties_scored,coalesce(l.penalties_missed,0) penalties_missed,
 case when s.profile_id is null then 'match_center' else 'official_season_snapshot' end statistics_source,s.source_url,s.checked_at
from ledger l full join competition_source_player_snapshots s on s.tournament_id=l.tournament_id and s.profile_id=l.profile_id;
grant select on public.player_season_statistics_unified to anon,authenticated,service_role;
