-- Official individual awards decided by the organiser (Golden Boot, Player of the Tournament, Best Goalkeeper, ...).
-- Pick a registered player or type a name. Shown on the competition report and on the winner's player page.

create table if not exists public.tournament_awards (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  award_key text not null,
  label text not null check (length(trim(label)) between 2 and 80),
  tournament_player_id text references public.tournament_players(id) on delete set null,
  profile_id text,
  player_name text not null check (length(trim(player_name)) between 2 and 160),
  team_id text,
  team_name text,
  value_text text check (value_text is null or length(value_text) <= 60),
  sort_order int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tournament_awards_tournament on public.tournament_awards (tournament_id, sort_order);
create index if not exists tournament_awards_profile on public.tournament_awards (profile_id) where profile_id is not null;
alter table public.tournament_awards enable row level security;
drop policy if exists tournament_awards_read on public.tournament_awards;
create policy tournament_awards_read on public.tournament_awards for select using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and coalesce(t.is_public, true)) or private.can_manage_tournament(tournament_id));
grant select on public.tournament_awards to anon, authenticated;

-- Replace the competition's award list in one go (organiser only).
create or replace function public.skor_set_tournament_awards(p_tournament_id text, p_awards jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare a jsonb; i int := 0; tp public.tournament_players; v_name text; v_label text; v_team text; v_team_name text;
begin
  if not private.can_manage_tournament(p_tournament_id) then raise exception 'Only the organiser can set awards' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_awards, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_awards, '[]'::jsonb)) > 30 then raise exception 'Send at most 30 awards'; end if;
  delete from public.tournament_awards where tournament_id = p_tournament_id;
  for a in select value from jsonb_array_elements(coalesce(p_awards, '[]'::jsonb)) loop
    i := i + 1;
    v_label := nullif(trim(coalesce(a->>'label', '')), '');
    if v_label is null then raise exception 'Award % needs a name', i; end if;
    tp := null;
    if nullif(a->>'tournament_player_id', '') is not null then
      select * into tp from public.tournament_players where id = a->>'tournament_player_id' and tournament_id = p_tournament_id;
      if tp.id is null then raise exception 'Award "%": that player is not registered in this competition', v_label; end if;
    end if;
    v_name := coalesce(nullif(trim(coalesce(a->>'player_name', '')), ''), tp.display_name);
    if v_name is null or length(v_name) < 2 then raise exception 'Award "%": pick a player or type a name', v_label; end if;
    v_team := coalesce(tp.team_id, nullif(a->>'team_id', ''));
    select name into v_team_name from public.teams where id = v_team;
    insert into public.tournament_awards (tournament_id, award_key, label, tournament_player_id, profile_id, player_name, team_id, team_name, value_text, sort_order)
    values (p_tournament_id, coalesce(nullif(a->>'award_key', ''), 'custom'), v_label, tp.id, tp.profile_id, v_name, v_team,
            coalesce(v_team_name, nullif(trim(coalesce(a->>'team_name', '')), '')), nullif(trim(coalesce(a->>'value_text', '')), ''), i);
  end loop;
  return jsonb_build_object('saved', i);
end $$;
revoke all on function public.skor_set_tournament_awards(text, jsonb) from public, anon;
grant execute on function public.skor_set_tournament_awards(text, jsonb) to authenticated;

-- Show official awards in the player page honours.
do $d$ declare def text; old_txt text := $o$      ) hh), '[]'::jsonb),$o$; begin
  def := pg_get_functiondef('public.skor_player_page(text)'::regprocedure);
  if position('tournament_awards' in def) > 0 then return; end if;
  if position(old_txt in def) = 0 then raise exception 'honours block not found'; end if;
  def := replace(def, old_txt, $n$        union all
        select jsonb_build_object('type', 'official_award', 'label', ta.label, 'count', 1, 'tournament', t2.name, 'value', ta.value_text)
        from public.tournament_awards ta left join public.tournaments t2 on t2.id = ta.tournament_id
        where ta.profile_id::text = p.id::text
      ) hh), '[]'::jsonb),$n$);
  execute def;
end $d$;
