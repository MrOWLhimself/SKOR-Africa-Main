-- 1) A tournament moves from Open to Live when its first match kicks off (season follows).
create or replace function private.tournament_live_on_first_kickoff()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.tournament_id is null then return new; end if;
  if (new.actual_kickoff_at is not null and (tg_op = 'INSERT' or old.actual_kickoff_at is null))
     or (lower(coalesce(new.status, '')) in ('live', 'in_progress', 'completed', 'finished') and (tg_op = 'INSERT' or lower(coalesce(old.status, '')) not in ('live', 'in_progress', 'completed', 'finished'))) then
    update public.tournaments set status = 'Live', updated_at = now()
    where id = new.tournament_id and lower(coalesce(status, '')) in ('open', 'upcoming', 'registration', 'registration open', 'published', 'scheduled');
    update public.seasons s set status = 'Live', updated_at = now()
    from public.tournaments t where t.id = new.tournament_id and s.id = t.season_id
      and lower(coalesce(s.status, '')) in ('open', 'upcoming', 'registration', 'registration open', 'published', 'scheduled');
  end if;
  return new;
end $function$;
drop trigger if exists trg_tournament_live_on_first_kickoff on public.matches;
create trigger trg_tournament_live_on_first_kickoff after insert or update of actual_kickoff_at, status on public.matches
  for each row execute function private.tournament_live_on_first_kickoff();
-- Tournaments already playing but still marked Open.
update public.tournaments t set status = 'Live', updated_at = now()
where lower(coalesce(t.status, '')) = 'open'
  and exists (select 1 from public.matches m where m.tournament_id = t.id and (m.actual_kickoff_at is not null or lower(coalesce(m.status, '')) in ('live', 'completed', 'finished')));
update public.seasons s set status = 'Live', updated_at = now()
from public.tournaments t where s.id = t.season_id and lower(t.status) = 'live' and lower(coalesce(s.status, '')) = 'open';

-- 2) Close the competition once the final is played: accept results that are live/synced (not only formally
--    "Published"), and never mistake a semi-final / quarter-final / third-place match for the final.
do $$ declare d text; begin
  d := pg_get_functiondef('public.reconcile_tournament_completion(text)'::regprocedure);
  d := replace(d, $a$and upper(coalesce(publication_status,''))='PUBLISHED' and (lower(coalesce(round_name,'')) in ('final','finals','grand final','cup final') or lower(coalesce(round_name,'')) like '% final')$a$,
                  $b$and upper(coalesce(publication_status,'')) in ('PUBLISHED','LIVE') and (lower(coalesce(round_name,'')) in ('final','finals','grand final','cup final') or (lower(coalesce(round_name,'')) like '% final' and lower(coalesce(round_name,'')) !~ '(semi|quarter|third|3rd|play.?off|1/2|1/4)'))$b$);
  if position($c$in ('PUBLISHED','LIVE') and (lower(coalesce(round_name$c$ in d) = 0 then raise exception 'reconcile final patch did not apply'; end if;
  execute d;
  d := pg_get_functiondef('public.trg_reconcile_tournament_completion()'::regprocedure);
  d := replace(d, $a$upper(coalesce(new.publication_status,'')) = 'PUBLISHED'$a$, $b$upper(coalesce(new.publication_status,'')) in ('PUBLISHED','LIVE')$b$);
  if position($c$in ('PUBLISHED','LIVE')$c$ in d) = 0 then raise exception 'reconcile trigger patch did not apply'; end if;
  execute d;
end $$;

-- 3) Anyone registered to a competition for a club team is also on that club's permanent squad
--    (institution teams excluded: their rosters go through academic-session eligibility checks).
create or replace function private.add_competition_player_to_club_squad()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_club text;
begin
  if lower(coalesce(new.status, '')) in ('withdrawn', 'released', 'rejected') or new.team_id is null then return new; end if;
  select club_id into v_club from public.teams where id = new.team_id;
  if v_club is null then return new; end if;
  -- Institution (university / school) teams keep their own eligibility-checked rosters.
  if exists (select 1 from public.team_sport_organization_links l where l.team_id = new.team_id and l.is_primary) then return new; end if;
  if exists (select 1 from public.team_players tp where tp.club_id = v_club
             and ((new.profile_id is not null and tp.profile_id = new.profile_id) or lower(trim(tp.display_name)) = lower(trim(new.display_name)))) then return new; end if;
  insert into public.team_players (club_id, team_id, tournament_id, display_name, jersey_number, position, player_email, player_phone, photo_url, profile_id, user_id, status, source, joined_date)
  values (v_club, new.team_id, new.tournament_id, new.display_name, new.jersey_number, new.position, new.player_email, new.player_phone, new.photo_url, new.profile_id, new.user_id,
          'active', 'competition_registration', current_date);
  return new;
end $function$;
drop trigger if exists trg_add_competition_player_to_club_squad on public.tournament_players;
create trigger trg_add_competition_player_to_club_squad after insert on public.tournament_players
  for each row execute function private.add_competition_player_to_club_squad();

-- Existing registrations missing from their club squad (one row per player per club).
insert into public.team_players (club_id, team_id, tournament_id, display_name, jersey_number, position, player_email, player_phone, photo_url, profile_id, user_id, status, source, joined_date)
select distinct on (t.club_id, coalesce(x.profile_id, lower(trim(x.display_name))))
  t.club_id, x.team_id, x.tournament_id, x.display_name, x.jersey_number, x.position, x.player_email, x.player_phone, x.photo_url, x.profile_id, x.user_id,
  'active', 'competition_registration', coalesce(x.created_at::date, current_date)
from public.tournament_players x join public.teams t on t.id = x.team_id
where t.club_id is not null and lower(coalesce(x.status, '')) not in ('withdrawn', 'released', 'rejected')
  and nullif(trim(x.display_name), '') is not null
  and not exists (select 1 from public.team_sport_organization_links l where l.team_id = x.team_id and l.is_primary)
  and not exists (select 1 from public.team_players tp where tp.club_id = t.club_id
                  and ((x.profile_id is not null and tp.profile_id = x.profile_id) or lower(trim(tp.display_name)) = lower(trim(x.display_name))))
order by t.club_id, coalesce(x.profile_id, lower(trim(x.display_name))), x.created_at desc;
