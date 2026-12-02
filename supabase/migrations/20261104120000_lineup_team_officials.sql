-- Team officials on the match-day lineup (head coach, assistant coach, team manager, physio...).
-- Teams add them on the lineup page; they print on the start list, match sheet and referee report.
-- They can be changed after the lineup is locked (bench staff often change on the day) until the match is finalised.

alter table public.match_lineup_submissions add column if not exists team_officials jsonb not null default '[]'::jsonb;

create or replace function public.skor_set_lineup_officials(p_match text, p_team text, p_officials jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; s public.match_lineup_submissions%rowtype; clean jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into m from public.matches where id = p_match;
  if not found or p_team not in (m.home_team_id, m.away_team_id) then raise exception 'Team is not playing in this fixture'; end if;
  if not (private.phase3_can_prepare_lineup(p_match, p_team) or private.can_manage_match(p_match)) then raise exception 'You do not manage this team'; end if;
  if jsonb_typeof(coalesce(p_officials, '[]'::jsonb)) <> 'array' then raise exception 'Officials must be a list'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('full_name', n, 'role', r) order by ord), '[]'::jsonb) into clean
  from (
    select left(btrim(regexp_replace(normalize(coalesce(x->>'full_name', ''), NFKC), '\s+', ' ', 'g')), 80) n,
           left(btrim(coalesce(nullif(x->>'role', ''), 'Team official')), 40) r, ord
    from jsonb_array_elements(coalesce(p_officials, '[]'::jsonb)) with ordinality as e(x, ord)
  ) z where length(n) >= 2 and ord <= 12;
  select * into s from public.match_lineup_submissions where match_id = p_match and team_id = p_team for update;
  if found and upper(s.status) = 'FINALIZED' and not private.can_manage_match(p_match) then raise exception 'This match is finalised. Ask the organiser to change the officials.'; end if;
  if not found then
    insert into public.match_lineup_submissions (match_id, team_id, tournament_id, competition_id, submitted_by, status, last_saved_by, last_saved_at, team_officials)
    values (p_match, p_team, m.tournament_id, coalesce(m.competition_id, m.tournament_id), auth.uid(), 'DRAFT', auth.uid(), now(), clean)
    returning * into s;
  else
    update public.match_lineup_submissions set team_officials = clean, updated_at = now() where id = s.id returning * into s;
  end if;
  return jsonb_build_object('success', true, 'team_officials', s.team_officials);
end $$;

-- Names and roles only (no contact details), so anyone who can see the fixture can see the bench staff.
create or replace function public.skor_lineup_officials(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(team_id, team_officials), '{}'::jsonb)
  from public.match_lineup_submissions where match_id = p_match and jsonb_array_length(team_officials) > 0
$$;

revoke all on function public.skor_set_lineup_officials(text, text, jsonb) from public, anon;
grant execute on function public.skor_set_lineup_officials(text, text, jsonb) to authenticated;
grant execute on function public.skor_lineup_officials(text) to anon, authenticated;
