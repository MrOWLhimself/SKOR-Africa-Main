-- Team of the Week: SKOR proposes a stats XI from the round's player match records, fans vote
-- from a shortlist per position, the final XI blends both (organiser sets the weight and can
-- override), then it is published with a Player of the Week.
-- Automatic mode (default on): 20 minutes after the last match of a round finishes, the shortlist is
-- built and voting opens for 48 hours; when voting closes the blended XI is published.

alter table public.tournaments add column if not exists totw_auto boolean not null default true;

create table if not exists public.totw_rounds (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  round_no int not null,
  label text not null,
  formation text not null default '4-3-3',
  stats_weight int not null default 60 check (stats_weight between 0 and 100),
  status text not null default 'draft' check (status in ('draft', 'voting', 'published')),
  voting_closes_at timestamptz,
  final jsonb,
  potw_player_id text,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (tournament_id, round_no)
);
create table if not exists public.totw_nominees (
  round_id uuid not null references public.totw_rounds(id) on delete cascade,
  player_id text not null,
  slot text not null check (slot in ('GK', 'DEF', 'MID', 'FWD')),
  team_id text,
  stats_score numeric not null,
  detail jsonb not null default '{}'::jsonb,
  primary key (round_id, player_id)
);
create table if not exists public.totw_votes (
  id bigint generated always as identity primary key,
  round_id uuid not null references public.totw_rounds(id) on delete cascade,
  user_id uuid,
  session_id text,
  picks jsonb not null,
  channel text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists totw_votes_user_once on public.totw_votes(round_id, user_id) where user_id is not null;
create unique index if not exists totw_votes_guest_once on public.totw_votes(round_id, session_id) where user_id is null;
alter table public.totw_rounds enable row level security;
alter table public.totw_nominees enable row level security;
alter table public.totw_votes enable row level security;
-- No direct access: everything goes through the skor_totw_* functions.

-- Shared helpers (same definitions as the fantasy migration, safe to re-run).
create or replace function private.match_kickoff_at(m public.matches)
returns timestamptz language sql immutable set search_path to '' as $function$
  select case when m.match_date is null then null
              when coalesce(m.match_time, '') ~ '^\d{1,2}:\d{2}' then (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone 'Africa/Lagos'
              else (m.match_date + time '23:59') at time zone 'Africa/Lagos' end;
$function$;
create or replace function private.fantasy_round_no(m public.matches)
returns int language sql immutable set search_path to '' as $function$
  select coalesce(m.round_number, case when m.match_date is not null then 100000 + (m.match_date - date '2000-01-01') end);
$function$;
create or replace function private.fantasy_slot(p_position text)
returns text language sql immutable set search_path to '' as $function$
  select case when p_position ~* '^\s*(gk|goal|keeper)' then 'GK'
              when p_position ~* '(def|back|\mcb\M|\mrb\M|\mlb\M|wb\M|sweeper|stopper)' then 'DEF'
              when p_position ~* '(forw|wing|strik|attack|\mst\M|\mcf\M|\mfw\M|\mrw\M|\mlw\M|\mss\M)' then 'FWD'
              else 'MID' end;
$function$;

-- '4-3-3' -> {"GK":1,"DEF":4,"MID":3,"FWD":3}; middle lines count as midfield (4-2-3-1 -> 4 DEF, 5 MID, 1 FWD).
create or replace function private.totw_slots(p_formation text)
returns jsonb language plpgsql immutable set search_path to '' as $function$
declare parts int[];
begin
  if p_formation !~ '^[1-6](-[1-6]){2,3}$' then return null; end if;
  parts := string_to_array(p_formation, '-')::int[];
  if (select sum(x) from unnest(parts) x) <> 10 then return null; end if;
  return jsonb_build_object('GK', 1, 'DEF', parts[1], 'FWD', parts[array_length(parts, 1)],
    'MID', (select sum(parts[i]) from generate_subscripts(parts, 1) i where i > 1 and i < array_length(parts, 1)));
end $function$;

create or replace function private.totw_round_label(p_tournament_id text, p_round_no int)
returns text language sql stable security definer set search_path to '' as $function$
  select case when p_round_no < 100000 then coalesce((select min(m.round_name) from public.matches m where m.tournament_id = p_tournament_id and m.round_number = p_round_no), 'Round ' || p_round_no)
              else 'Matchday ' || to_char(date '2000-01-01' + (p_round_no - 100000), 'DD Mon') end;
$function$;

-- Score every player who played in the round. Uses the SKOR rating when there is one; otherwise a simple
-- contribution score. Players with two matches in the round get their average.
create or replace function private.totw_candidates(p_tournament_id text, p_round_no int)
returns table (player_id text, slot text, team_id text, stats_score numeric, detail jsonb)
language sql stable security definer set search_path to '' as $function$
  -- slot is null when neither the registration, the match record nor the lineup says where the player plays.
  with rec as (
    select tp.id pid,
      case when exists (select 1 from public.match_player_participation pp where pp.match_id = m.id and pp.tournament_player_id = tp.id and pp.is_goalkeeper) then 'GK'
           when coalesce(nullif(trim(tp.position), ''), nullif(trim(r.position_played), '')) is null then null
           else private.fantasy_slot(coalesce(nullif(trim(tp.position), ''), r.position_played)) end slot,
      tp.team_id tid, m.id mid,
      case when tp.team_id = m.home_team_id then m.away_team_name else m.home_team_name end opponent,
      case when tp.team_id = m.home_team_id then m.home_score || '-' || m.away_score else m.away_score || '-' || m.home_score end score_line,
      r.rating, coalesce(r.goals, 0) g, coalesce(r.assists, 0) a, coalesce(r.clean_sheet, false) cs, coalesce(r.goalkeeper_saves, 0) sv,
      coalesce(r.player_of_match, false) motm, coalesce(r.yellow_cards, 0) yc, coalesce(r.red_cards, 0) rc, coalesce(r.own_goals, 0) og, r.minutes_played
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    join public.tournament_players tp on tp.id = r.tournament_player_id
    where m.tournament_id = p_tournament_id and private.fantasy_round_no(m) = p_round_no
      and lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time')
      and (coalesce(r.appearance, false) or coalesce(r.appearance_confirmed, false) or coalesce(r.is_starter, false) or coalesce(r.minutes_played, 0) > 0)
  ), scored as (
    select *, least(10, greatest(3, coalesce(rating,
      6.0 + g * 1.0 + a * 0.6 + case when cs and coalesce(slot, 'MID') in ('GK', 'DEF') then 0.8 else 0 end + (sv / 3) * 0.2
          + case when motm then 0.7 else 0 end - yc * 0.2 - rc * 1.0 - og * 0.5))) s
    from rec
  )
  select pid, min(slot), min(tid), round(avg(s)::numeric, 2),
    jsonb_build_object('position_known', min(slot) is not null, 'goals', sum(g), 'assists', sum(a), 'clean_sheets', count(*) filter (where cs), 'saves', sum(sv), 'motm', bool_or(motm),
      'rating', round(avg(rating)::numeric, 1), 'matches', count(*), 'minutes', sum(minutes_played),
      'line', string_agg('vs ' || coalesce(opponent, '?') || coalesce(' ' || score_line, ''), ', '))
  from scored group by pid;
$function$;

-- Build (or rebuild) the shortlist and stats XI for a round.
create or replace function private.totw_generate(p_tournament_id text, p_round_no int, p_formation text default null, p_status text default 'draft', p_hours int default 48, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; slots jsonb; s text; need int; pass int;
begin
  select * into r from public.totw_rounds where tournament_id = p_tournament_id and round_no = p_round_no;
  if r.status = 'published' then raise exception 'This Team of the Week is already published'; end if;
  if r.id is not null and exists (select 1 from public.totw_votes v where v.round_id = r.id) and p_formation is distinct from r.formation and p_formation is not null then
    raise exception 'Fans have already voted; the formation can no longer change';
  end if;
  slots := private.totw_slots(coalesce(p_formation, r.formation, '4-3-3'));
  if slots is null then raise exception 'Unknown formation'; end if;
  if not exists (select 1 from private.totw_candidates(p_tournament_id, p_round_no)) then raise exception 'No player match records for this round yet'; end if;
  insert into public.totw_rounds (tournament_id, round_no, label, formation, status, voting_closes_at, created_by)
  values (p_tournament_id, p_round_no, private.totw_round_label(p_tournament_id, p_round_no), coalesce(p_formation, '4-3-3'), p_status,
          case when p_status = 'voting' then now() + make_interval(hours => greatest(1, least(coalesce(p_hours, 48), 336))) end, p_actor)
  on conflict (tournament_id, round_no) do update set formation = coalesce(p_formation, totw_rounds.formation),
    status = case when totw_rounds.status = 'voting' then 'voting' else excluded.status end,
    voting_closes_at = coalesce(totw_rounds.voting_closes_at, excluded.voting_closes_at)
  returning * into r;
  -- Shortlist: about twice the places per position, at least 3 nominees. Players whose position is unknown
  -- fill positions that are short (goalkeeper first), best score first.
  delete from public.totw_nominees where round_id = r.id;
  create temp table if not exists skor_totw_pool (player_id text, slot text, team_id text, stats_score numeric, detail jsonb) on commit drop;
  truncate skor_totw_pool;
  insert into skor_totw_pool select * from private.totw_candidates(p_tournament_id, p_round_no);
  foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
    need := (slots->>s)::int;
    insert into public.totw_nominees (round_id, player_id, slot, team_id, stats_score, detail)
    select r.id, c.player_id, c.slot, c.team_id, c.stats_score, c.detail from skor_totw_pool c
    where c.slot = s order by c.stats_score desc, (c.detail->>'goals')::int desc, (c.detail->>'assists')::int desc, (c.detail->>'motm')::boolean desc limit greatest(3, need * 2 + 1);
  end loop;
  -- Pass 1 fills the places in the formation, pass 2 the rest of the shortlist. Saves decide assumed goalkeepers.
  for pass in 1..2 loop
    foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
      need := case when pass = 1 then (slots->>s)::int else greatest(3, (slots->>s)::int * 2 + 1) end
              - (select count(*) from public.totw_nominees where round_id = r.id and slot = s);
      if need > 0 then
        insert into public.totw_nominees (round_id, player_id, slot, team_id, stats_score, detail)
        select r.id, c.player_id, s, c.team_id, c.stats_score, c.detail || jsonb_build_object('position_assumed', true) from skor_totw_pool c
        where c.slot is null and not exists (select 1 from public.totw_nominees x where x.round_id = r.id and x.player_id = c.player_id)
        order by case when s = 'GK' then (c.detail->>'saves')::int else 0 end desc, c.stats_score desc, (c.detail->>'goals')::int desc, (c.detail->>'assists')::int desc limit need;
      end if;
    end loop;
  end loop;
  return r.id;
end $function$;

create or replace function private.totw_player(p_player_id text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', tp.id, 'name', tp.display_name, 'jersey', tp.jersey_number, 'photo_url', tp.photo_url, 'profile_id', tp.profile_id,
    'team_id', tp.team_id, 'team', t.name, 'team_short', t.short_code, 'team_logo', t.logo_url, 'team_color', t.home_color)
  from public.tournament_players tp left join public.teams t on t.id = tp.team_id where tp.id = p_player_id;
$function$;

-- Nominees with stats, votes and blended score; the suggested XI picks the top blended players per position.
create or replace function private.totw_board(p_round_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with r as (select * from public.totw_rounds where id = p_round_id),
  slots as (select private.totw_slots(r.formation) j from r),
  v as (select picks from public.totw_votes where round_id = p_round_id),
  votes as (select x player_id, count(*) n from v, jsonb_each(v.picks) e, jsonb_array_elements_text(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) x where e.key in ('GK', 'DEF', 'MID', 'FWD') group by 1),
  potw as (select v.picks->>'POTW' player_id, count(*) n from v where v.picks ? 'POTW' group by 1),
  n as (
    select nm.*, coalesce(vo.n, 0) votes, coalesce(pw.n, 0) potw_votes,
      max(nm.stats_score) over (partition by nm.slot) smax, min(nm.stats_score) over (partition by nm.slot) smin,
      max(coalesce(vo.n, 0)) over (partition by nm.slot) vmax,
      max(nm.stats_score) over () omax, min(nm.stats_score) over () omin, max(coalesce(pw.n, 0)) over () pmax
    from public.totw_nominees nm left join votes vo on vo.player_id = nm.player_id left join potw pw on pw.player_id = nm.player_id
    where nm.round_id = p_round_id
  ),
  b as (
    select n.*, (select stats_weight from r) / 100.0 w,
      case when smax = smin then 1 else (stats_score - smin) / (smax - smin) end stats_norm,
      case when vmax = 0 then 0 else votes::numeric / vmax end vote_norm,
      case when omax = omin then 1 else (stats_score - omin) / (omax - omin) end overall_norm,
      case when pmax = 0 then 0 else potw_votes::numeric / pmax end potw_norm
    from n
  ),
  bl as (
    select b.*, round(case when (select count(*) from v) = 0 then stats_norm else w * stats_norm + (1 - w) * vote_norm end, 4) blended,
      round(case when (select count(*) from v) = 0 then overall_norm else w * overall_norm + (1 - w) * potw_norm end, 4) potw_score,
      row_number() over (partition by slot order by stats_score desc, player_id) stats_rank,
      row_number() over (partition by slot order by votes desc, stats_score desc, player_id) vote_rank
    from b
  ),
  ranked as (select bl.*, row_number() over (partition by slot order by blended desc, stats_score desc, player_id) blend_rank from bl)
  select jsonb_build_object(
    'total_votes', (select count(*) from v),
    'nominees', coalesce((select jsonb_agg(private.totw_player(player_id) || jsonb_build_object('slot', slot, 'stats_score', stats_score, 'detail', detail,
         'votes', votes, 'potw_votes', potw_votes, 'blended', blended, 'potw_score', potw_score,
         'in_stats_xi', stats_rank <= ((select j from slots)->>slot)::int, 'in_fans_xi', vote_rank <= ((select j from slots)->>slot)::int and votes > 0,
         'suggested', blend_rank <= ((select j from slots)->>slot)::int) order by slot, blended desc) from ranked), '[]'::jsonb),
    'suggested_potw', (select player_id from ranked where blend_rank <= ((select j from slots)->>slot)::int order by potw_score desc, stats_score desc limit 1));
$function$;

create or replace function private.totw_publish(p_round_id uuid, p_final jsonb default null, p_potw text default null, p_note text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; board jsonb; slots jsonb; ids text[]; c record;
begin
  select * into r from public.totw_rounds where id = p_round_id for update;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  board := private.totw_board(r.id);
  slots := private.totw_slots(r.formation);
  if p_final is null or jsonb_typeof(p_final) <> 'array' or jsonb_array_length(p_final) = 0 then
    select array_agg(x->>'id') into ids from jsonb_array_elements(board->'nominees') x where (x->>'suggested')::boolean;
  else
    select array_agg(distinct x) into ids from jsonb_array_elements_text(p_final) x;
  end if;
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Choose the players for the team'; end if;
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.tournament_id = r.tournament_id)) then
    raise exception 'Every player must be registered in this competition'; end if;
  select count(*) filter (where s = 'GK') gk, count(*) filter (where s = 'DEF') def, count(*) filter (where s = 'MID') mid, count(*) filter (where s = 'FWD') fwd
    into c from (select coalesce(nm.slot, private.fantasy_slot(tp.position)) s from unnest(ids) x join public.tournament_players tp on tp.id = x
                 left join public.totw_nominees nm on nm.round_id = r.id and nm.player_id = x) z;
  if array_length(ids, 1) > 11 or c.gk > 1 or c.def > (slots->>'DEF')::int or c.mid > (slots->>'MID')::int or c.fwd > (slots->>'FWD')::int then
    raise exception 'The team does not fit the % formation', r.formation; end if;
  p_potw := coalesce(p_potw, case when (board->>'suggested_potw') = any(ids) then board->>'suggested_potw' end, ids[1]);
  if not p_potw = any(ids) then raise exception 'Player of the Week must be in the team'; end if;
  update public.totw_rounds set status = 'published', published_at = now(), potw_player_id = p_potw, note = nullif(trim(coalesce(p_note, note, '')), ''),
    voting_closes_at = least(coalesce(voting_closes_at, now()), now()),
    final = (select jsonb_agg(jsonb_build_object('player_id', x, 'slot', coalesce(nm.slot, private.fantasy_slot(tp.position)))) from unnest(ids) x
             join public.tournament_players tp on tp.id = x left join public.totw_nominees nm on nm.round_id = r.id and nm.player_id = x)
  where id = r.id;
end $function$;

-- Automatic mode: open voting 20 minutes after a round finishes, publish when voting closes.
create or replace function private.totw_auto_tick()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare x record; opened int := 0; published int := 0;
begin
  for x in
    select m.tournament_id, private.fantasy_round_no(m) rn from public.matches m join public.tournaments t on t.id = m.tournament_id
    where t.totw_auto and lower(coalesce(t.sport, 'football')) = 'football' and m.match_date > current_date - 14
    group by 1, 2
    having bool_and(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned'))
       and bool_or(lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time'))
       and max(coalesce(m.actual_full_time_at, m.updated_at)) < now() - interval '20 minutes'
       and not exists (select 1 from public.totw_rounds r where r.tournament_id = m.tournament_id and r.round_no = private.fantasy_round_no(m))
  loop
    begin perform private.totw_generate(x.tournament_id, x.rn, null, 'voting', 48, null); opened := opened + 1;
    exception when others then null; end;
  end loop;
  for x in select r.id from public.totw_rounds r join public.tournaments t on t.id = r.tournament_id
           where r.status = 'voting' and r.voting_closes_at <= now() and t.totw_auto loop
    begin perform private.totw_publish(x.id); published := published + 1;
    exception when others then null; end;
  end loop;
  return jsonb_build_object('opened', opened, 'published', published);
end $function$;

-- Public page: the chosen round (default: open vote, else latest published), shortlist, my vote, final XI and season counts.
create or replace function public.skor_totw_public(p_tournament_id text, p_round_no int default null, p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.tournaments; r public.totw_rounds; mine jsonb; board jsonb; open boolean;
begin
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null then raise exception 'Competition not found'; end if;
  select * into r from public.totw_rounds x where x.tournament_id = t.id and x.status in ('voting', 'published')
    and (p_round_no is null or x.round_no = p_round_no)
    order by (p_round_no is null and x.status = 'voting' and x.voting_closes_at > now()) desc, x.round_no desc limit 1;
  if r.id is not null then
    select v.picks into mine from public.totw_votes v where v.round_id = r.id
      and ((auth.uid() is not null and v.user_id = auth.uid()) or (auth.uid() is null and p_session is not null and v.user_id is null and v.session_id = p_session));
    board := private.totw_board(r.id);
  end if;
  open := r.status = 'voting' and coalesce(r.voting_closes_at > now(), false);
  return jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('round_no', x.round_no, 'label', x.label, 'status', x.status) order by x.round_no desc), '[]'::jsonb)
               from public.totw_rounds x where x.tournament_id = t.id and x.status in ('voting', 'published')),
    'round', case when r.id is not null then jsonb_build_object('id', r.id, 'round_no', r.round_no, 'label', r.label, 'formation', r.formation, 'status', r.status,
               'open', open, 'closes_at', r.voting_closes_at, 'stats_weight', r.stats_weight, 'note', r.note, 'slots', private.totw_slots(r.formation)) end,
    'my_vote', mine, 'signed_in', auth.uid() is not null,
    'total_votes', board->'total_votes',
    'nominees', case when r.id is not null then (select jsonb_agg(case when open and mine is null then x - 'votes' - 'potw_votes' - 'blended' - 'potw_score' - 'suggested' - 'in_fans_xi' else x - 'blended' - 'potw_score' - 'suggested' end)
                   from jsonb_array_elements(board->'nominees') x) end,
    'final', case when r.status = 'published' then (select jsonb_agg(private.totw_player(f->>'player_id') || jsonb_build_object('slot', f->>'slot',
                   'detail', (select nm.detail from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = f->>'player_id'),
                   'stats_score', (select nm.stats_score from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = f->>'player_id')))
                 from jsonb_array_elements(r.final) f) end,
    'potw', case when r.status = 'published' then private.totw_player(r.potw_player_id) end,
    'most_selected', (select coalesce(jsonb_agg(private.totw_player(pid) || jsonb_build_object('selections', n) order by n desc), '[]'::jsonb) from (
        select f->>'player_id' pid, count(*) n from public.totw_rounds x, jsonb_array_elements(x.final) f
        where x.tournament_id = t.id and x.status = 'published' group by 1 order by 2 desc limit 8) z));
end $function$;

-- Vote: picks = {"GK":["id"],"DEF":[...],"MID":[...],"FWD":[...],"POTW":"id"}. Votes can be changed until voting closes.
create or replace function public.skor_totw_vote(p_round_id uuid, p_picks jsonb, p_session text default null, p_channel text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds; slots jsonb; s text; clean jsonb := '{}'::jsonb; ids text[]; all_ids text[] := '{}';
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if r.status <> 'voting' or r.voting_closes_at <= now() then raise exception 'Voting has closed'; end if;
  if auth.uid() is null and coalesce(p_session, '') = '' then raise exception 'Sign in to vote'; end if;
  if jsonb_typeof(p_picks) <> 'object' then raise exception 'Choose your team'; end if;
  slots := private.totw_slots(r.formation);
  foreach s in array array['GK', 'DEF', 'MID', 'FWD'] loop
    select array_agg(distinct x) into ids from jsonb_array_elements_text(case when jsonb_typeof(p_picks->s) = 'array' then p_picks->s else '[]'::jsonb end) x
      where exists (select 1 from public.totw_nominees nm where nm.round_id = r.id and nm.player_id = x and nm.slot = s);
    if coalesce(array_length(ids, 1), 0) <> (slots->>s)::int then
      raise exception 'Pick % % from the shortlist', (slots->>s)::int, case s when 'GK' then 'goalkeeper' when 'DEF' then 'defenders' when 'MID' then 'midfielders' else 'forwards' end;
    end if;
    clean := clean || jsonb_build_object(s, to_jsonb(ids));
    all_ids := all_ids || ids;
  end loop;
  if not coalesce(p_picks->>'POTW' = any(all_ids), false) then raise exception 'Choose your Player of the Week from your team'; end if;
  clean := clean || jsonb_build_object('POTW', p_picks->>'POTW');
  if auth.uid() is not null then
    insert into public.totw_votes (round_id, user_id, session_id, picks, channel) values (r.id, auth.uid(), left(p_session, 80), clean, left(p_channel, 40))
    on conflict (round_id, user_id) where user_id is not null do update set picks = excluded.picks, updated_at = now();
  else
    insert into public.totw_votes (round_id, user_id, session_id, picks, channel) values (r.id, null, left(p_session, 80), clean, left(p_channel, 40))
    on conflict (round_id, session_id) where user_id is null do update set picks = excluded.picks, updated_at = now();
  end if;
  return public.skor_totw_public(r.tournament_id, r.round_no, p_session);
end $function$;

-- Organiser: finished rounds and their Team of the Week status.
create or replace function public.skor_totw_admin(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'auto', (select totw_auto from public.tournaments where id = p_tournament_id),
    'rounds', (select coalesce(jsonb_agg(x order by (x->>'round_no')::int desc), '[]'::jsonb) from (
      select jsonb_build_object('round_no', rn, 'label', coalesce(tr.label, private.totw_round_label(p_tournament_id, rn)), 'matches', matches, 'finished', finished,
        'complete', finished = matches, 'last_date', last_date,
        'totw', case when tr.id is not null then jsonb_build_object('id', tr.id, 'status', tr.status, 'formation', tr.formation, 'closes_at', tr.voting_closes_at,
                  'published_at', tr.published_at, 'votes', (select count(*) from public.totw_votes v where v.round_id = tr.id)) end) x
      from (select private.fantasy_round_no(m) rn, count(*) matches, max(m.match_date) last_date,
              count(*) filter (where lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned')) finished
            from public.matches m where m.tournament_id = p_tournament_id and m.match_date is not null group by 1) g
      left join public.totw_rounds tr on tr.tournament_id = p_tournament_id and tr.round_no = g.rn
      where g.finished > 0) z));
end $function$;

create or replace function public.skor_totw_round_admin(p_round_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return jsonb_build_object('round', to_jsonb(r) || jsonb_build_object('slots', private.totw_slots(r.formation)),
    'board', private.totw_board(r.id),
    'channels', (select coalesce(jsonb_object_agg(ch, n), '{}'::jsonb) from (select coalesce(channel, 'direct') ch, count(*) n from public.totw_votes where round_id = r.id group by 1) z),
    'final_players', case when r.final is not null then (select jsonb_agg(private.totw_player(f->>'player_id') || jsonb_build_object('slot', f->>'slot')) from jsonb_array_elements(r.final) f) end);
end $function$;

create or replace function public.skor_totw_generate(p_tournament_id text, p_round_no int, p_formation text default '4-3-3', p_open_voting boolean default true, p_hours int default 48)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare rid uuid;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  rid := private.totw_generate(p_tournament_id, p_round_no, p_formation, case when p_open_voting then 'voting' else 'draft' end, p_hours, auth.uid());
  return public.skor_totw_round_admin(rid);
end $function$;

-- Change the vote weight, open or close voting, or extend it.
create or replace function public.skor_totw_update(p_round_id uuid, p_stats_weight int default null, p_open_hours int default null, p_close boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if r.status = 'published' and (p_open_hours is not null or p_close) then raise exception 'Already published'; end if;
  update public.totw_rounds set stats_weight = coalesce(least(100, greatest(0, p_stats_weight)), stats_weight),
    status = case when p_open_hours is not null then 'voting' when p_close then 'draft' else status end,
    voting_closes_at = case when p_open_hours is not null then now() + make_interval(hours => greatest(1, least(p_open_hours, 336))) when p_close then now() else voting_closes_at end
  where id = r.id;
  return public.skor_totw_round_admin(r.id);
end $function$;

create or replace function public.skor_totw_publish(p_round_id uuid, p_final jsonb default null, p_potw text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r public.totw_rounds;
begin
  select * into r from public.totw_rounds where id = p_round_id;
  if r.id is null then raise exception 'Team of the Week not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(r.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  perform private.totw_publish(r.id, p_final, p_potw, p_note);
  return public.skor_totw_round_admin(r.id);
end $function$;

create or replace function public.skor_set_totw_auto(p_tournament_id text, p_auto boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  update public.tournaments set totw_auto = coalesce(p_auto, true) where id = p_tournament_id;
end $function$;

revoke all on function private.totw_slots(text), private.totw_round_label(text, int), private.totw_candidates(text, int),
  private.totw_generate(text, int, text, text, int, uuid), private.totw_player(text), private.totw_board(uuid),
  private.totw_publish(uuid, jsonb, text, text), private.totw_auto_tick() from public, anon, authenticated;
grant execute on function public.skor_totw_public(text, int, text), public.skor_totw_vote(uuid, jsonb, text, text) to anon, authenticated;
grant execute on function public.skor_totw_admin(text), public.skor_totw_round_admin(uuid), public.skor_totw_generate(text, int, text, boolean, int),
  public.skor_totw_update(uuid, int, int, boolean), public.skor_totw_publish(uuid, jsonb, text, text), public.skor_set_totw_auto(text, boolean) to authenticated;
revoke execute on function public.skor_totw_admin(text), public.skor_totw_round_admin(uuid), public.skor_totw_generate(text, int, text, boolean, int),
  public.skor_totw_update(uuid, int, int, boolean), public.skor_totw_publish(uuid, jsonb, text, text), public.skor_set_totw_auto(text, boolean) from anon;

-- Every 10 minutes: open voting for newly finished rounds and publish closed ones.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-team-of-the-week-10m') then perform cron.unschedule('skor-team-of-the-week-10m'); end if;
  perform cron.schedule('skor-team-of-the-week-10m', '3,13,23,33,43,53 * * * *', 'select private.totw_auto_tick()');
end $$;
