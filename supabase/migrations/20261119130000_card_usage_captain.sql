-- v312: share card usage counter + captain on squad cards. Safe to re-run.
-- Card Studio cards are drawn in the browser, so downloads were never counted. Each download / share / copy /
-- post to a social app / send is now recorded (no personal data beyond who pressed it), and the organiser sees totals.

create table if not exists public.share_card_usage (
  id bigserial primary key,
  tournament_id text not null references public.tournaments(id) on delete cascade,
  kind text not null,                 -- full_time, lineup, table, potm ...
  design text,                        -- template design key, or 'classic'
  action text not null check (action in ('download','share','copy','whatsapp','telegram','x','facebook','send')),
  source text not null default 'card_studio',   -- card_studio | lineup_button
  match_id text,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists share_card_usage_t_idx on public.share_card_usage (tournament_id, created_at desc);
alter table public.share_card_usage enable row level security;   -- read only through skor_card_usage_stats

create or replace function public.skor_card_track(p_tournament_id text, p_kind text, p_design text, p_action text, p_source text default 'card_studio', p_match_id text default null)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or p_tournament_id is null or not exists (select 1 from public.tournaments where id = p_tournament_id) then return; end if;
  if p_action not in ('download','share','copy','whatsapp','telegram','x','facebook','send') then return; end if;
  -- ignore rapid repeats of the same press (double taps)
  if exists (select 1 from public.share_card_usage u where u.user_id = auth.uid() and u.tournament_id = p_tournament_id and u.kind = left(coalesce(p_kind, 'card'), 40)
      and u.action = p_action and coalesce(u.match_id, '') = coalesce(p_match_id, '') and u.created_at > now() - interval '5 seconds') then return; end if;
  insert into public.share_card_usage (tournament_id, kind, design, action, source, match_id)
  values (p_tournament_id, left(coalesce(nullif(p_kind, ''), 'card'), 40), left(nullif(p_design, ''), 40), p_action,
    case when p_source in ('card_studio','lineup_button') then p_source else 'card_studio' end, p_match_id);
end $$;
grant execute on function public.skor_card_track(text, text, text, text, text, text) to authenticated;
revoke execute on function public.skor_card_track(text, text, text, text, text, text) from public, anon;

create or replace function public.skor_card_usage_stats(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.can_manage_tournament(p_tournament_id), false) then raise exception 'Organiser access only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.share_card_usage where tournament_id = p_tournament_id),
    'week', (select count(*) from public.share_card_usage where tournament_id = p_tournament_id and created_at > now() - interval '7 days'),
    'by_action', coalesce((select jsonb_object_agg(action, n) from (select action, count(*) n from public.share_card_usage where tournament_id = p_tournament_id group by action) x), '{}'::jsonb),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'downloads', d, 'shares', s) order by n desc) from (
        select kind, count(*) n, count(*) filter (where action = 'download') d, count(*) filter (where action <> 'download') s
        from public.share_card_usage where tournament_id = p_tournament_id group by kind order by count(*) desc limit 10) x), '[]'::jsonb),
    'by_design', coalesce((select jsonb_agg(jsonb_build_object('design', design, 'n', n) order by n desc) from (
        select design, count(*) n from public.share_card_usage where tournament_id = p_tournament_id and design is not null group by design order by count(*) desc limit 6) x), '[]'::jsonb),
    'lineup_button', (select count(*) from public.share_card_usage where tournament_id = p_tournament_id and source = 'lineup_button'),
    'people', (select count(distinct user_id) from public.share_card_usage where tournament_id = p_tournament_id),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d) from (
        select (created_at at time zone 'Africa/Lagos')::date d, count(*) n from public.share_card_usage
        where tournament_id = p_tournament_id and created_at > now() - interval '14 days' group by 1) x), '[]'::jsonb));
end $$;
grant execute on function public.skor_card_usage_stats(text) to authenticated;
revoke execute on function public.skor_card_usage_stats(text) from public, anon;

-- Captain on squad cards: the player who captained the team in its most recent lineup in this competition.
do $$
declare v text; a text := $a$'photo', tp.photo_url)$a$;
  b text := $b$'photo', tp.photo_url, 'captain', coalesce(tp.id = (select lp.tournament_player_id from public.match_lineup_players lp join public.matches mm on mm.id = lp.match_id where lp.team_id = tp.team_id and mm.tournament_id = p_tournament_id and lp.is_captain order by mm.match_date desc nulls last, lp.created_at desc limit 1), false))$b$;
begin
  v := pg_get_functiondef('public.skor_card_extras(text)'::regprocedure);
  if position($c$'captain', coalesce(tp.id$c$ in v) > 0 then return; end if;
  if position(a in v) = 0 then raise notice 'skor_card_extras has changed; squad captain not added'; return; end if;
  execute replace(v, a, b);
end $$;

-- Check: the counter is ready and squads carry a captain flag.
select to_regclass('public.share_card_usage') is not null as usage_table,
  position('''captain'', coalesce(tp.id' in pg_get_functiondef('public.skor_card_extras(text)'::regprocedure)) > 0 as squad_captain;
