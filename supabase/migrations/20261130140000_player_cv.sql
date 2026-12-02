-- v332: Player CV. One verified, printable record per player for trials, academies and scouts.
-- skor_player_cv(p_ref) = the player page data (skor_player_page) plus:
--   career: every competition and team with appearances, minutes, goals, assists, cards, rating, first/last match
--   transfers between teams, how many matches come from officially verified results, detailed analysis (if tagged)
--   checks: claimed by the player, verified profile, date of birth on record, parent consent (under-18s)
-- Under-18s: age only (never the date of birth); photo hidden unless a parent agreed to a public profile (v329),
-- except for the player, their team manager, the organiser or an admin. The CV never carries phone or email.

create or replace function public.skor_player_cv(p_ref text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare base jsonb; prof public.player_profiles%rowtype; dob date; yrs int; minor boolean; insider boolean; c record; career jsonb; analysis jsonb;
begin
  base := public.skor_player_page(p_ref);  -- raises 'Player not found' / 'This profile is private'
  select * into prof from public.player_profiles where id::text = base->'profile'->>'id';
  select sp.date_of_birth into dob from public.sport_people sp where sp.id::text = prof.sport_person_id::text;
  yrs := coalesce(private.age_on(dob), prof.age);
  minor := yrs is not null and yrs < 18;
  insider := coalesce((base->'profile'->>'is_owner')::boolean, false)
    or exists (select 1 from public.tournament_players tp where tp.profile_id::text = prof.id::text
               and (coalesce(private.can_manage_team(tp.team_id), false) or coalesce(private.can_manage_tournament(tp.tournament_id), false)));
  select g.consent_public_profile, g.consent_filming, g.given_at into c from public.guardian_consents g
   where g.withdrawn_at is null and (g.sport_person_id = prof.sport_person_id::text
         or g.tournament_player_id in (select tp.id from public.tournament_players tp where tp.profile_id::text = prof.id::text))
   order by g.given_at desc limit 1;

  with rec as (
    select r.match_id, r.tournament_id, r.team_id, coalesce(r.minutes_played, 0) mins, coalesce(r.goals, 0) g, coalesce(r.assists, 0) a,
      coalesce(r.yellow_cards, 0) y, coalesce(r.red_cards, 0) rc, r.rating, coalesce(r.is_starter, false) st, coalesce(r.clean_sheet, false) cs,
      m.match_date, v.verification_status in ('VERIFIED', 'PUBLISHED') ok
    from public.player_match_records r join public.matches m on m.id = r.match_id
    left join public.match_verifications v on v.match_id = m.id
    where r.profile_id::text = prof.id::text and coalesce(r.appearance_confirmed, r.appearance, true)
      and lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended')
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(x order by x->>'last' desc nulls last) from (
        select jsonb_build_object('tournament', t.name, 'tournament_id', rec.tournament_id, 'team', coalesce(tm.name, '—'), 'team_id', rec.team_id,
          'year', coalesce(extract(year from t.start_date)::int, extract(year from min(rec.match_date))::int),
          'apps', count(distinct rec.match_id), 'starts', count(*) filter (where rec.st), 'mins', sum(rec.mins), 'g', sum(rec.g), 'a', sum(rec.a),
          'y', sum(rec.y), 'r', sum(rec.rc), 'cs', count(*) filter (where rec.cs), 'rating', round(avg(rec.rating) filter (where rec.rating is not null), 1),
          'first', min(rec.match_date), 'last', max(rec.match_date)) x
        from rec left join public.tournaments t on t.id = rec.tournament_id left join public.teams tm on tm.id = rec.team_id
        group by rec.tournament_id, rec.team_id, t.name, t.start_date, tm.name) q), '[]'::jsonb),
    'matches', (select count(distinct match_id) from rec),
    'verified_matches', (select count(distinct match_id) filter (where ok) from rec),
    'minutes', (select coalesce(sum(mins), 0) from rec),
    'competitions', (select count(distinct tournament_id) from rec),
    'teams', (select count(distinct team_id) from rec),
    'first', (select min(match_date) from rec), 'last', (select max(match_date) from rec)) into career;

  begin analysis := public.skor_player_analysis_profile(prof.id::text); exception when others then analysis := null; end;

  return jsonb_set(base, '{profile,photo}', case when minor and not coalesce(c.consent_public_profile, false) and not insider then 'null'::jsonb
                                                  else coalesce(base->'profile'->'photo', 'null'::jsonb) end)
    || jsonb_build_object('cv', jsonb_build_object(
      'age', yrs, 'minor', minor,
      'photo_hidden', minor and not coalesce(c.consent_public_profile, false) and not insider,
      'career', career,
      'transfers', coalesce((select jsonb_agg(jsonb_build_object('date', h.effective_at::date, 'from', ft.name, 'to', tt.name, 'tournament', t.name) order by h.effective_at desc)
                             from public.tournament_player_transfer_history h left join public.teams ft on ft.id = h.from_team_id
                             left join public.teams tt on tt.id = h.to_team_id left join public.tournaments t on t.id = h.tournament_id
                             where h.player_profile_id::text = prof.id::text), '[]'::jsonb),
      'analysis', case when coalesce((analysis->>'matches')::int, 0) > 0 then analysis end,
      'checks', jsonb_build_object('claimed', prof.user_id is not null,
                                   'verified', lower(coalesce(prof.verification_status, '')) in ('verified', 'approved'),
                                   'age_on_record', dob is not null,
                                   'parent_consent', case when minor then c.given_at is not null end),
      'generated_at', now()));
end $$;
grant execute on function public.skor_player_cv(text) to anon, authenticated;

-- Check
select public.skor_player_cv((select p.id::text from public.player_profiles p join public.player_match_records r on r.profile_id::text = p.id::text
  group by p.id order by count(*) desc limit 1))->'cv'->'career'->>'matches' as busiest_player_matches;
