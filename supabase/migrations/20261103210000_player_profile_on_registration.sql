-- Every competition registration gets a SKOR player profile straight away.
-- Before: 546 registrations had no profile (13% of the last 30 days), so they were missing from profiles, passes,
-- awards and claims. Now a registration without a profile is linked to the player's existing profile (same club squad
-- entry, or same person by account, email or phone), or a new profile is created.
-- WAUG / Games athletes are skipped: their identities are managed through Games operations.
-- Also: private.player_account_id links a registration to its SKOR account (claimed, own user or profile owner).

create or replace function private.player_account_id(p_tp public.tournament_players)
returns uuid language sql stable security definer set search_path to '' as $function$
  select coalesce(p_tp.claimed_by_user_id, private.as_uuid(p_tp.user_id),
                  (select private.as_uuid(pp.user_id) from public.player_profiles pp where pp.id = p_tp.profile_id));
$function$;

create or replace function private.ensure_player_profile(p_tp public.tournament_players)
returns text language plpgsql security definer set search_path to '' as $function$
declare pid text; person uuid; team_name text;
begin
  if p_tp.profile_id is not null then return p_tp.profile_id; end if;
  if coalesce(trim(p_tp.display_name), '') = '' then return null; end if;
  if exists (select 1 from public.sport_engine_bindings b where b.tournament_id = p_tp.tournament_id and b.game_id is not null) then return null; end if;
  -- 1) Same player in the club squad
  if p_tp.team_player_id is not null then
    select tp.profile_id into pid from public.team_players tp where tp.id = p_tp.team_player_id and tp.profile_id is not null;
    if pid is not null and exists (select 1 from public.player_profiles where id = pid) then return pid; end if;
  end if;
  -- 2) Same person (account, email or phone only; never by name alone)
  person := coalesce(p_tp.sport_person_id,
    public.resolve_or_create_sport_person(p_tp.display_name, p_tp.player_email, p_tp.player_phone,
      coalesce(p_tp.claimed_by_user_id::text, p_tp.user_id), p_tp.photo_url, null, null));
  select id into pid from public.player_profiles where sport_person_id = person order by created_at limit 1;
  if pid is not null then return pid; end if;
  -- 3) New profile
  select name into team_name from public.teams where id = p_tp.team_id;
  insert into public.player_profiles (full_name, primary_position, jersey_number, current_team, photo_url, sport_person_id, user_id, is_public)
  values (trim(p_tp.display_name), p_tp.position, p_tp.jersey_number, team_name, p_tp.photo_url, person,
          coalesce(p_tp.claimed_by_user_id::text, p_tp.user_id), true)
  returning id into pid;
  return pid;
exception when others then
  raise warning 'ensure_player_profile(%): %', p_tp.id, sqlerrm;
  return null;
end $function$;

-- Named to run before trg_sync_tournament_player_identity (triggers fire in name order).
create or replace function private.trg_ensure_player_profile()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.profile_id is null then new.profile_id := private.ensure_player_profile(new); end if;
  return new;
end $function$;
drop trigger if exists trg_a_ensure_player_profile on public.tournament_players;
create trigger trg_a_ensure_player_profile before insert or update of display_name, team_player_id on public.tournament_players
  for each row when (new.profile_id is null) execute function private.trg_ensure_player_profile();

revoke all on function private.ensure_player_profile(public.tournament_players), private.player_account_id(public.tournament_players) from public, anon, authenticated;

-- Fill in the registrations that are missing a profile.
do $$ declare r public.tournament_players; pid text; begin
  for r in select * from public.tournament_players where profile_id is null loop
    pid := private.ensure_player_profile(r);
    if pid is not null then update public.tournament_players set profile_id = pid where id = r.id; end if;
  end loop;
end $$;

-- Fix: profile_id points to player_profiles (not profiles). "My match day pass" and the
-- "You made the Team of the Week" alert now find the player's account through private.player_account_id.
create or replace function public.skor_my_player_passes()
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(private.pass_person(tp) || jsonb_build_object('profile_id', tp.profile_id, 'eligibility', private.pass_verdict(tp, null)) order by tr.start_date desc nulls last), '[]'::jsonb)
  from public.tournament_players tp join public.tournaments tr on tr.id = tp.tournament_id
  where auth.uid() is not null and private.player_account_id(tp) = auth.uid()
    and lower(coalesce(tr.status, '')) not in ('completed', 'archived', 'cancelled');
$function$;

create or replace function private.trg_alert_totw()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare t public.tournaments; users uuid[]; potw text; selected record;
begin
  select * into t from public.tournaments where id = new.tournament_id;
  if new.status = 'voting' and (tg_op = 'INSERT' or old.status is distinct from 'voting') then
    perform private.skor_fan_notify(private.tournament_follower_ids(new.tournament_id), 'totw_voting', 'Vote for the Team of the Week',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || '. Pick your XI and Player of the Week.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-voting:' || new.id, 'totw', new.id::text);
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
      select unnest(private.tournament_follower_ids(new.tournament_id)) u
      union select v.user_id from public.totw_votes v where v.round_id = new.id) z;
    select tp.display_name into potw from public.tournament_players tp where tp.id = new.potw_player_id;
    perform private.skor_fan_notify(users, 'totw_published', 'Team of the Week is out',
      coalesce(t.name, 'Your competition') || ' · ' || new.label || coalesce('. Player of the Week: ' || potw, '') || '.',
      '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-published:' || new.id, 'totw', new.id::text);
    for selected in
      select distinct private.player_account_id(tp) uid, tp.id pid from jsonb_array_elements(coalesce(new.final, '[]'::jsonb)) f
      join public.tournament_players tp on tp.id = f->>'player_id'
      where private.player_account_id(tp) is not null
    loop
      perform private.skor_fan_notify(array[selected.uid], 'totw_selected',
        case when selected.pid = new.potw_player_id then 'You are Player of the Week!' else 'You made the Team of the Week!' end,
        coalesce(t.name, '') || ' · ' || new.label || '. Share it with your fans.',
        '/team-of-the-week/' || new.tournament_id || '?round=' || new.round_no, 'totw-selected:' || new.id || ':' || selected.pid, 'totw', new.id::text);
    end loop;
  end if;
  return null;
end $function$;
