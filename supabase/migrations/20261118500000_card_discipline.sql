-- v309: card discipline for teams and organisers.
-- Every card in a match becomes a card record (with an optional fine). The team's manager, owner and coaches are
-- notified straight away; the club dashboard shows each player's cards, suspension risk and fines; the organiser
-- marks fines paid (or waived) to keep proper records.

create table if not exists public.card_fine_settings (
  tournament_id text primary key references public.tournaments(id) on delete cascade,
  enabled boolean not null default true,
  yellow_fee numeric(12,2), red_fee numeric(12,2), currency text not null default 'NGN',
  payment_note text,                         -- how to pay (account, cash at the venue...), shown to teams
  updated_by uuid, updated_at timestamptz not null default now()
);
alter table public.card_fine_settings enable row level security;

create table if not exists public.card_fines (
  id uuid primary key default gen_random_uuid(),
  match_event_id text not null unique,
  match_id text not null, tournament_id text not null references public.tournaments(id) on delete cascade,
  team_id text, player_id text, player_name text,
  card_type text not null check (card_type in ('yellow', 'red')),
  minute integer, amount numeric(12,2),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'waived', 'void')),
  note text, cleared_by uuid, cleared_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists card_fines_team_idx on public.card_fines (team_id, status);
create index if not exists card_fines_tournament_idx on public.card_fines (tournament_id, status);
alter table public.card_fines enable row level security;

-- People who look after a team: its manager, plus the club's active owner / manager / coach roles.
create or replace function private.team_staff_user_ids(p_team text) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct u.id), '{}') from auth.users u
  where u.id::text in (
    select t.manager_user_id from public.teams t where t.id = p_team
    union select c.owner_user_id from public.teams t join public.clubs c on c.id = t.club_id where t.id = p_team
    union select c.manager_user_id from public.teams t join public.clubs c on c.id = t.club_id where t.id = p_team
    union select r.user_id from public.teams t join public.club_roles r on r.club_id = t.club_id
      where t.id = p_team and lower(coalesce(r.status, 'active')) = 'active' and r.role in ('owner', 'manager', 'coach'));
$$;

create or replace function private.card_kind(p_type text) returns text language sql immutable as $$
  select case when lower(coalesce(p_type, '')) = 'yellow_card' then 'yellow'
    when lower(coalesce(p_type, '')) in ('red_card', 'second_yellow', 'second_yellow_red', 'yellow_red') then 'red' end;
$$;

-- Card added, changed or removed in a match.
create or replace function private.card_fine_capture() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_kind text; v_set public.card_fine_settings; v_m public.matches; v_amount numeric; v_yellows int; v_threshold int; v_line text; v_fine text; uid uuid; v_void boolean;
begin
  if tg_op = 'DELETE' then
    update public.card_fines set status = 'void', updated_at = now() where match_event_id = old.id and status = 'unpaid';
    return old;
  end if;
  v_kind := private.card_kind(new.event_type);
  v_void := lower(coalesce(new.status, 'approved')) in ('deleted', 'cancelled', 'void', 'rejected');
  if tg_op = 'UPDATE' then
    if v_kind is null or v_void then update public.card_fines set status = 'void', updated_at = now() where match_event_id = new.id and status = 'unpaid'; return new; end if;
    update public.card_fines set player_id = new.player_id, player_name = new.player_name, team_id = new.team_id, minute = new.minute, card_type = v_kind,
      status = case when status = 'void' then 'unpaid' else status end, updated_at = now() where match_event_id = new.id;
    if found then return new; end if;
  end if;
  if v_kind is null or v_void or coalesce(new.player_id, '') = '' then return new; end if;
  select * into v_m from public.matches where id = new.match_id;
  if v_m.id is null or v_m.waug_event_id is not null or v_m.tournament_id is null then return new; end if;
  select * into v_set from public.card_fine_settings where tournament_id = v_m.tournament_id;
  if v_set.tournament_id is not null and not v_set.enabled then return new; end if;
  v_amount := case v_kind when 'yellow' then v_set.yellow_fee else v_set.red_fee end;
  insert into public.card_fines (match_event_id, match_id, tournament_id, team_id, player_id, player_name, card_type, minute, amount)
  values (new.id, new.match_id, v_m.tournament_id, new.team_id, new.player_id, new.player_name, v_kind, new.minute, v_amount)
  on conflict (match_event_id) do nothing;
  if not found then return new; end if;

  -- What it means for the player this season (yellow count against the competition's suspension threshold).
  select nullif(regexp_replace(coalesce(t.suspension_yellow, '3'), '\D', '', 'g'), '')::int into v_threshold from public.tournaments t where t.id = v_m.tournament_id;
  v_threshold := coalesce(v_threshold, 3);
  select count(*) into v_yellows from public.match_events e where e.tournament_id = v_m.tournament_id and e.player_id = new.player_id
    and lower(e.event_type) = 'yellow_card' and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected');
  v_line := case when v_kind = 'red' then 'A red card means a suspension. Check the Discipline section for how many matches.'
    when v_yellows > 0 and mod(v_yellows, v_threshold) = 0 then format('That is %s yellow cards this season: suspended for the next match.', v_yellows)
    when v_threshold - mod(v_yellows, v_threshold) = 1 then format('%s of %s yellow cards: one more means a suspension.', mod(v_yellows, v_threshold), v_threshold)
    else format('%s of %s yellow cards before a suspension.', mod(v_yellows, v_threshold), v_threshold) end;
  v_fine := case when v_amount > 0 then format(' Fine: %s %s, payable to the organiser.', coalesce(v_set.currency, 'NGN'), to_char(v_amount, 'FM999,999,990')) else '' end;
  foreach uid in array private.team_staff_user_ids(new.team_id) loop
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (uid, 'discipline_card', format('%s card: %s', initcap(v_kind), coalesce(new.player_name, 'a player')),
      format('%s, %s vs %s%s. %s%s', coalesce(new.player_name, 'Your player'), v_m.home_team_name, v_m.away_team_name,
        case when new.minute is not null then format(' (%s'')', new.minute) else '' end, v_line, v_fine),
      '/club-manager-dashboard?section=discipline', 'card_fine', new.id);
  end loop;
  return new;
exception when others then
  raise warning 'card_fine_capture: %', sqlerrm; -- never block recording a card
  if tg_op = 'DELETE' then return old; end if; return new;
end $$;
drop trigger if exists zz_card_fine_capture on public.match_events;
create trigger zz_card_fine_capture after insert or update of event_type, status, player_id, player_name, team_id, minute or delete on public.match_events
  for each row execute function private.card_fine_capture();

-- Existing cards from matches in the last 60 days; no notifications for these.
insert into public.card_fines (match_event_id, match_id, tournament_id, team_id, player_id, player_name, card_type, minute, amount)
select e.id, e.match_id, m.tournament_id, e.team_id, e.player_id, e.player_name, private.card_kind(e.event_type), e.minute,
  case private.card_kind(e.event_type) when 'yellow' then s.yellow_fee else s.red_fee end
from public.match_events e join public.matches m on m.id = e.match_id left join public.card_fine_settings s on s.tournament_id = m.tournament_id
where private.card_kind(e.event_type) is not null and coalesce(e.player_id, '') <> '' and m.waug_event_id is null and m.tournament_id is not null
  and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected')
  and m.match_date >= current_date - 60
on conflict (match_event_id) do nothing;

/* ---------- reading and clearing ---------- */
create or replace function private.can_manage_tournament_any(p text) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(private.current_user_is_admin(), false) or coalesce(private.can_manage_tournament(p), false);
$$;

create or replace function private.card_fine_row(f public.card_fines) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', f.id, 'match_id', f.match_id, 'team_id', f.team_id, 'team', (select name from public.teams where id = f.team_id),
    'player_id', f.player_id, 'player', f.player_name, 'type', f.card_type, 'minute', f.minute, 'amount', f.amount, 'status', f.status, 'note', f.note, 'cleared_at', f.cleared_at,
    'match', (select m.home_team_name || ' vs ' || m.away_team_name from public.matches m where m.id = f.match_id),
    'date', (select m.match_date from public.matches m where m.id = f.match_id), 'created_at', f.created_at);
$$;

create or replace function public.skor_card_fine_settings_save(p_tournament_id text, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.can_manage_tournament_any(p_tournament_id) then raise exception 'Only the organiser can change card fines'; end if;
  insert into public.card_fine_settings as s (tournament_id, enabled, yellow_fee, red_fee, currency, payment_note, updated_by, updated_at)
  values (p_tournament_id, coalesce((p_settings->>'enabled')::boolean, true), nullif(p_settings->>'yellow_fee', '')::numeric, nullif(p_settings->>'red_fee', '')::numeric,
    coalesce(nullif(left(p_settings->>'currency', 5), ''), 'NGN'), nullif(left(trim(p_settings->>'payment_note'), 400), ''), auth.uid(), now())
  on conflict (tournament_id) do update set enabled = excluded.enabled, yellow_fee = excluded.yellow_fee, red_fee = excluded.red_fee, currency = excluded.currency,
    payment_note = excluded.payment_note, updated_by = excluded.updated_by, updated_at = now();
  -- New fee applies to cards not yet paid or waived that have no amount set.
  update public.card_fines f set amount = case f.card_type when 'yellow' then nullif(p_settings->>'yellow_fee', '')::numeric else nullif(p_settings->>'red_fee', '')::numeric end, updated_at = now()
  where f.tournament_id = p_tournament_id and f.status = 'unpaid' and f.amount is null;
  return public.skor_org_card_fines(p_tournament_id);
end $$;

-- Organiser view: every card in the competition with its fine status, and totals.
create or replace function public.skor_org_card_fines(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.can_manage_tournament_any(p_tournament_id) then raise exception 'Only the organiser can see card fines'; end if;
  return jsonb_build_object(
    'settings', coalesce((select to_jsonb(s) - 'updated_by' from public.card_fine_settings s where s.tournament_id = p_tournament_id), jsonb_build_object('enabled', true, 'currency', 'NGN')),
    'totals', (select jsonb_build_object('unpaid', count(*) filter (where status = 'unpaid'), 'unpaid_amount', coalesce(sum(amount) filter (where status = 'unpaid'), 0),
        'paid', count(*) filter (where status = 'paid'), 'paid_amount', coalesce(sum(amount) filter (where status = 'paid'), 0), 'waived', count(*) filter (where status = 'waived'),
        'yellow', count(*) filter (where card_type = 'yellow' and status <> 'void'), 'red', count(*) filter (where card_type = 'red' and status <> 'void'))
      from public.card_fines where tournament_id = p_tournament_id),
    'cards', coalesce((select jsonb_agg(private.card_fine_row(f) order by f.created_at desc) from public.card_fines f where f.tournament_id = p_tournament_id and f.status <> 'void'), '[]'::jsonb));
end $$;

-- Organiser marks a card paid / waived (or back to unpaid); the team is told.
create or replace function public.skor_card_fine_update(p_id uuid, p_status text, p_amount numeric default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare f public.card_fines; uid uuid;
begin
  select * into f from public.card_fines where id = p_id;
  if f.id is null then raise exception 'Card not found'; end if;
  if not private.can_manage_tournament_any(f.tournament_id) then raise exception 'Only the organiser can clear cards'; end if;
  if p_status not in ('paid', 'waived', 'unpaid') then raise exception 'Unknown status'; end if;
  update public.card_fines set status = p_status, amount = coalesce(p_amount, amount), note = coalesce(nullif(trim(p_note), ''), note),
    cleared_by = case when p_status = 'unpaid' then null else auth.uid() end, cleared_at = case when p_status = 'unpaid' then null else now() end, updated_at = now()
  where id = p_id returning * into f;
  if p_status in ('paid', 'waived') then
    foreach uid in array private.team_staff_user_ids(f.team_id) loop
      insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
      values (uid, 'discipline_card', format('Card cleared: %s', coalesce(f.player_name, 'player')),
        format('The organiser marked %s''s %s card (%s) as %s.', coalesce(f.player_name, 'your player'), f.card_type,
          (select m.home_team_name || ' vs ' || m.away_team_name from public.matches m where m.id = f.match_id), case p_status when 'paid' then 'paid' else 'waived (no payment needed)' end),
        '/club-manager-dashboard?section=discipline', 'card_fine', f.id::text);
    end loop;
  end if;
  return private.card_fine_row(f);
end $$;

-- Team view (club dashboard): players' cards, suspension risk, suspensions and fines for the teams the user looks after.
create or replace function public.skor_team_discipline(p_team_ids text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by x->>'tournament', x->>'team'), '[]'::jsonb) from (
    select jsonb_build_object('team_id', t.id, 'team', t.name, 'tournament_id', t.tournament_id, 'tournament', tr.name,
      'threshold', coalesce(nullif(regexp_replace(coalesce(tr.suspension_yellow, '3'), '\D', '', 'g'), '')::int, 3),
      'payment_note', s.payment_note, 'currency', coalesce(s.currency, 'NGN'), 'yellow_fee', s.yellow_fee, 'red_fee', s.red_fee,
      'cards', coalesce((select jsonb_agg(private.card_fine_row(f) order by f.created_at desc) from public.card_fines f where f.team_id = t.id and f.tournament_id = t.tournament_id and f.status <> 'void'), '[]'::jsonb),
      'players', coalesce((select jsonb_agg(jsonb_build_object('player_id', p.player_id, 'player', p.player, 'yellow', p.yellow, 'red', p.red, 'unpaid', p.unpaid, 'unpaid_amount', p.unpaid_amount) order by p.total desc, p.player)
        from (select f.player_id, max(f.player_name) as player, count(*) as total, count(*) filter (where f.card_type = 'yellow') as yellow,
            count(*) filter (where f.card_type = 'red') as red, count(*) filter (where f.status = 'unpaid') as unpaid, coalesce(sum(f.amount) filter (where f.status = 'unpaid'), 0) as unpaid_amount
          from public.card_fines f where f.team_id = t.id and f.tournament_id = t.tournament_id and f.status <> 'void' group by f.player_id) p), '[]'::jsonb),
      'suspensions', coalesce((select jsonb_agg(jsonb_build_object('player', coalesce(tp.display_name, pp.full_name), 'reason', d.reason, 'type', d.sanction_type,
          'matches', d.matches_suspended, 'served', d.matches_served, 'status', d.status))
        from public.season_player_discipline d left join public.player_profiles pp on pp.id::text = d.player_profile_id
        left join public.tournament_players tp on tp.profile_id::text = d.player_profile_id and tp.tournament_id = t.tournament_id
        where d.team_id = t.id and coalesce(d.matches_served, 0) < coalesce(d.matches_suspended, 0) and lower(coalesce(d.status, 'active')) not in ('served', 'cancelled', 'void', 'expired')), '[]'::jsonb)) x
    from public.teams t join public.tournaments tr on tr.id = t.tournament_id left join public.card_fine_settings s on s.tournament_id = t.tournament_id
    where t.id = any(p_team_ids) and (coalesce(private.current_user_is_admin(), false) or coalesce(private.can_manage_team(t.id), false) or auth.uid() = any(private.team_staff_user_ids(t.id)))) q;
$$;

grant execute on function public.skor_card_fine_settings_save(text, jsonb), public.skor_org_card_fines(text), public.skor_card_fine_update(uuid, text, numeric, text), public.skor_team_discipline(text[]) to authenticated;
revoke execute on function public.skor_card_fine_settings_save(text, jsonb), public.skor_org_card_fines(text), public.skor_card_fine_update(uuid, text, numeric, text), public.skor_team_discipline(text[]) from anon;
