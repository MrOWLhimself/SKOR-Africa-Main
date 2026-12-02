-- Use existing, explicit identities. Never reconcile awards by matching names.
create or replace function private.resolve_motm_person(p_tournament_player_id text,p_profile_id text) returns uuid language sql stable security definer set search_path='' as $$
 select coalesce(
 (select p.sport_person_id from public.player_profiles p where p.id=p_profile_id),
 (select l.person_id from public.sport_identity_links l where l.source_table='tournament_players' and l.source_id=p_tournament_player_id and l.person_id is not null and l.link_status='active' order by l.confidence desc nulls last limit 1),
 (select l.person_id from public.sport_identity_links l where l.source_table='player_profiles' and l.source_id=p_profile_id and l.person_id is not null and l.link_status='active' order by l.confidence desc nulls last limit 1));
$$;
revoke all on function private.resolve_motm_person(text,text) from public,anon,authenticated;

create table private.match_award_identity_audit (
 id bigint generated always as identity primary key,award_id uuid not null,actor_id uuid,before_value jsonb,after_value jsonb not null,reason text not null,created_at timestamptz not null default now()
);
revoke all on private.match_award_identity_audit from public,anon,authenticated;

create function private.match_award_identity_link() returns trigger language plpgsql security definer set search_path='' as $$
declare profile text;begin
 if new.profile_id is null then
 select p.id into profile from public.tournament_players tp join public.player_profiles p on p.id=tp.profile_id join public.matches m on m.id=new.match_id
 where tp.id=new.tournament_player_id and tp.tournament_id=new.tournament_id and tp.team_id=new.team_id and m.tournament_id=tp.tournament_id and tp.team_id in(m.home_team_id,m.away_team_id) and m.waug_event_id is null;
 if found then new.profile_id:=profile;end if;
 end if;
 if new.person_id is null and new.profile_id is not null then new.person_id:=private.resolve_motm_person(new.tournament_player_id,new.profile_id);end if;
 return new;
end$$;
create trigger aa_match_award_identity_link before insert or update of tournament_player_id,profile_id,person_id on public.match_player_awards for each row execute function private.match_award_identity_link();

create function private.match_award_identity_history() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op='INSERT' or new.profile_id is distinct from old.profile_id or new.person_id is distinct from old.person_id then
 insert into private.match_award_identity_audit(award_id,actor_id,before_value,after_value,reason) values(new.id,auth.uid(),case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new),'Explicit canonical profile/person relationship');
 perform private.recount_motm_for_player(new.tournament_player_id,new.profile_id);
 if tg_op='UPDATE' and old.profile_id is distinct from new.profile_id then perform private.recount_motm_for_player(old.tournament_player_id,old.profile_id);end if;
 end if;
 return new;
end$$;
create trigger aa_match_award_identity_history after insert or update of profile_id,person_id on public.match_player_awards for each row execute function private.match_award_identity_history();
revoke all on function private.match_award_identity_link(),private.match_award_identity_history() from public,anon,authenticated;

-- Backfill only relationships whose player, profile, tournament and match team all agree.
update public.match_player_awards a set profile_id=p.id,person_id=coalesce(a.person_id,p.sport_person_id),updated_at=now()
from public.tournament_players tp join public.player_profiles p on p.id=tp.profile_id
where a.profile_id is null and a.tournament_player_id=tp.id and a.tournament_id=tp.tournament_id and a.team_id=tp.team_id
and exists(select 1 from public.matches m where m.id=a.match_id and m.tournament_id=tp.tournament_id and tp.team_id in(m.home_team_id,m.away_team_id) and m.waug_event_id is null);
