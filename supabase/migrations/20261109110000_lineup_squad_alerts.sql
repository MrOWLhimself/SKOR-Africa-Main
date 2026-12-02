-- Bell + phone alerts for the team/organiser workflow:
--   organisers: new team registered, squad submitted, lineup submitted
--   team managers: squad approved / rejected, lineup approved / locked / sent back
-- Uses private.skor_fan_notify (in-app bell and web push when the phone allowed alerts). The person who did the action
-- is not alerted. Alerts never block the update (skor_fan_notify swallows its own errors; these wrappers do too).

create or replace function private.tournament_organiser_ids(p_tournament text)
returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct u) filter (where u is not null), '{}') from (
    select t.created_by u from public.tournaments t where t.id = p_tournament
    union all select c.created_by from public.tournaments t join public.competitions c on c.id = t.competition_id where t.id = p_tournament
    union all select private.as_uuid(tm.user_id) from public.tournament_moderators tm where tm.tournament_id = p_tournament and tm.status = 'active'
  ) z
$$;

create or replace function private.team_manager_ids(p_team text, p_tournament text)
returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct u) filter (where u is not null), '{}') from (
    select private.as_uuid(t.manager_user_id) u from public.teams t where t.id = p_team
    union all select t.created_by from public.teams t where t.id = p_team
    union all select private.as_uuid(r.manager_user_id) from public.team_registrations r where r.team_id = p_team and (p_tournament is null or r.tournament_id = p_tournament)
    union all select r.created_by from public.team_registrations r where r.team_id = p_team and (p_tournament is null or r.tournament_id = p_tournament)
  ) z
$$;

create or replace function private.without_actor(p uuid[])
returns uuid[] language sql stable set search_path to '' as $$
  select coalesce(array_agg(x), '{}') from unnest(p) x where x is distinct from auth.uid()
$$;

create or replace function private.trg_alert_lineup_status()
returns trigger language plpgsql security definer set search_path to '' as $$
declare m public.matches; team text; fixture text; st text := upper(coalesce(new.status, '')); tid text; note text;
begin
  if tg_op = 'UPDATE' and upper(coalesce(old.status, '')) = st then return null; end if;
  if st not in ('SUBMITTED', 'APPROVED', 'LOCKED', 'CHANGES_REQUESTED', 'REJECTED') then return null; end if;
  select * into m from public.matches where id = new.match_id;
  tid := coalesce(new.tournament_id, m.tournament_id);
  team := case when new.team_id = m.home_team_id then m.home_team_name when new.team_id = m.away_team_id then m.away_team_name end;
  team := coalesce(team, (select name from public.teams where id = new.team_id), 'A team');
  fixture := coalesce(m.home_team_name, 'Home') || ' v ' || coalesce(m.away_team_name, 'Away')
    || coalesce(' · ' || to_char(m.match_date::date, 'Dy DD Mon'), '');
  if st = 'SUBMITTED' then
    perform private.skor_fan_notify(private.without_actor(private.tournament_organiser_ids(tid)), 'lineup_submitted',
      'Lineup submitted: ' || team, fixture || '. Review and approve it before kickoff.',
      '/competition-operations/lineups?match=' || new.match_id,
      'lineup-submitted:' || new.id || ':' || coalesce(new.current_version, 0) || ':' || extract(epoch from coalesce(new.submitted_at, now()))::bigint,
      'match', new.match_id);
  else
    note := nullif(btrim(coalesce(case when st = 'REJECTED' then new.rejection_reason else new.change_request_notes end, '')), '');
    perform private.skor_fan_notify(
      private.without_actor(private.team_manager_ids(new.team_id, tid) || array[new.submitted_by, new.last_saved_by]),
      'lineup_' || lower(st),
      case st when 'APPROVED' then 'Lineup approved ✅' when 'LOCKED' then 'Lineup locked for kickoff 🔒'
              when 'CHANGES_REQUESTED' then 'Lineup needs changes' else 'Lineup rejected' end,
      team || ' · ' || fixture || coalesce('. Note: ' || note, case when st in ('CHANGES_REQUESTED', 'REJECTED') then '. Open it to fix and resubmit.' else '.' end),
      '/squad?match=' || new.match_id || '&team=' || new.team_id || coalesce('&tournament=' || tid, ''),
      'lineup-' || lower(st) || ':' || new.id || ':' || extract(epoch from now())::bigint / 60,
      'match', new.match_id);
  end if;
  return null;
exception when others then
  raise warning 'lineup alert %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists trg_zz_alert_lineup_status on public.match_lineup_submissions;
create trigger trg_zz_alert_lineup_status after insert or update of status on public.match_lineup_submissions
  for each row execute function private.trg_alert_lineup_status();

create or replace function private.trg_alert_registration()
returns trigger language plpgsql security definer set search_path to '' as $$
declare team text; tname text; comp text; st text := lower(coalesce(new.squad_submission_status, '')); path text; note text;
begin
  select coalesce(tm.name, new.team_id) into team from public.teams tm where tm.id = new.team_id;
  team := coalesce(team, 'A team');
  select t.name, t.competition_id into tname, comp from public.tournaments t where t.id = new.tournament_id;
  path := case when comp is not null then '/organizer/competition?id=' || comp || '&tournament=' || new.tournament_id || '&section=registrations' else '/tournament-dashboard?id=' || new.tournament_id end;
  if tg_op = 'INSERT' then
    perform private.skor_fan_notify(private.without_actor(private.tournament_organiser_ids(new.tournament_id)), 'team_registered',
      'New team registered: ' || team, coalesce(tname, 'Your competition') || '. Review the registration.', path,
      'team-registered:' || new.id, 'tournament', new.tournament_id);
    return null;
  end if;
  if st is not distinct from lower(coalesce(old.squad_submission_status, '')) then return null; end if;
  if st = 'submitted' then
    perform private.skor_fan_notify(private.without_actor(private.tournament_organiser_ids(new.tournament_id)), 'squad_submitted',
      'Squad submitted: ' || team, coalesce(tname, 'Your competition') || '. Review the players and approve the squad.', path,
      'squad-submitted:' || new.id || ':' || extract(epoch from now())::bigint / 60, 'tournament', new.tournament_id);
  elsif st in ('approved', 'rejected') then
    note := nullif(btrim(coalesce(new.squad_review_note, '')), '');
    perform private.skor_fan_notify(private.without_actor(private.team_manager_ids(new.team_id, new.tournament_id)), 'squad_' || st,
      case st when 'approved' then 'Squad approved ✅' else 'Squad not approved' end,
      team || ' · ' || coalesce(tname, 'competition') || coalesce('. Note: ' || note, case st when 'approved' then '. Your players are cleared to play.' else '. Open it to fix and resubmit.' end),
      '/club-manager-dashboard', 'squad-' || st || ':' || new.id || ':' || extract(epoch from now())::bigint / 60, 'tournament', new.tournament_id);
  end if;
  return null;
exception when others then
  raise warning 'registration alert %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists trg_zz_alert_registration on public.team_registrations;
create trigger trg_zz_alert_registration after insert or update of squad_submission_status on public.team_registrations
  for each row execute function private.trg_alert_registration();

revoke all on function private.tournament_organiser_ids(text), private.team_manager_ids(text, text), private.without_actor(uuid[]),
  private.trg_alert_lineup_status(), private.trg_alert_registration() from public, anon, authenticated;
