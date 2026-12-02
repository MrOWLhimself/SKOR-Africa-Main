-- Fixture documents belong to one canonical match across competition and tournament workspaces.
alter table public.match_document_submissions add column if not exists season_id text;
alter table public.match_document_submissions drop constraint if exists match_document_submissions_type_ck;
alter table public.match_document_submissions add constraint match_document_submissions_type_ck
check (document_type in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','OFFICIALS_SHEET','REFEREE_MATCH_REPORT',
  'INCIDENT_REPORT','SCORE_SHEET','SUBSTITUTION_RECORD','MATCH_ANALYSIS_DOCUMENT','OTHER_DOCUMENT'));

create or replace function private.scope_match_document_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype; t public.tournaments%rowtype;
begin
  select * into m from public.matches where id = new.match_id;
  if not found or m.tournament_id is null then
    raise exception 'A tournament fixture is required for match documents';
  end if;
  select * into t from public.tournaments where id = m.tournament_id;
  new.tournament_id := m.tournament_id;
  new.season_id := coalesce(m.season_id, t.season_id);
  new.competition_id := coalesce(m.competition_id, t.competition_id);
  return new;
end $$;

drop trigger if exists scope_match_document_submission on public.match_document_submissions;
create trigger scope_match_document_submission
before insert or update of match_id, tournament_id, season_id, competition_id
on public.match_document_submissions for each row
execute function private.scope_match_document_submission();

update public.match_document_submissions d set
  tournament_id = m.tournament_id,
  season_id = coalesce(m.season_id, t.season_id),
  competition_id = coalesce(m.competition_id, t.competition_id)
from public.matches m left join public.tournaments t on t.id = m.tournament_id
where d.match_id = m.id and m.tournament_id is not null;

drop policy if exists match_document_submissions_read on public.match_document_submissions;
create policy match_document_submissions_read on public.match_document_submissions
for select to authenticated using (
  private.can_manage_tournament(tournament_id)
  or exists (select 1 from public.matches m where m.id = match_id
    and (private.can_manage_team(m.home_team_id) or private.can_manage_team(m.away_team_id)))
  or exists (select 1 from public.match_assignments a where a.match_id = match_document_submissions.match_id
    and (a.user_id = auth.uid()::text or lower(a.user_email) = lower(coalesce(auth.jwt()->>'email','')))
    and lower(coalesce(a.status,'')) not in ('declined','revoked','replaced'))
);

drop policy if exists match_document_submissions_write on public.match_document_submissions;
create policy match_document_submissions_write on public.match_document_submissions
for insert to authenticated with check (
  private.can_manage_tournament(tournament_id)
  or exists (select 1 from public.matches m where m.id = match_id
    and (private.can_manage_team(m.home_team_id) or private.can_manage_team(m.away_team_id)))
  or exists (select 1 from public.match_assignments a where a.match_id = match_document_submissions.match_id
    and (a.user_id = auth.uid()::text or lower(a.user_email) = lower(coalesce(auth.jwt()->>'email','')))
    and lower(coalesce(a.status,'')) not in ('declined','revoked','replaced'))
);
