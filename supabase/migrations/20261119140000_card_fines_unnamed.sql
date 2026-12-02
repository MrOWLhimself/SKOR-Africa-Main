-- v314: cards recorded against a team without naming the player now count.
-- Before: the card list (and team notifications) only took cards with a player attached, so team-only cards were
-- missed (e.g. Never Walk Alone FC's 4 yellows on 18 Nov; 158 such cards in the last 60 days across SKOR).
-- Now: they are listed as "Player not named" under the team (with the fine). When a name is added later on the
-- Match Desk, the card moves to that player. Unnamed cards do not count towards a player's suspension. Safe to re-run.

do $$
declare v text;
begin
  v := pg_get_functiondef('private.card_fine_capture'::regproc);
  v := replace(v, $a$if v_kind is null or v_void or coalesce(new.player_id, '') = '' then return new; end if;$a$,
                  $b$if v_kind is null or v_void or coalesce(new.team_id, '') = '' then return new; end if;$b$);
  if position($c$then 'No player was named yet$c$ in v) = 0 then
    v := replace(v, $a$v_line := case when v_kind = 'red'$a$,
                    $b$v_line := case when coalesce(new.player_id, '') = '' then 'No player was named yet: add the name on the Match Desk so it counts towards a suspension.' when v_kind = 'red'$b$);
  end if;
  execute v;

  -- Team view: the per-player table (suspension risk) only lists named players; unnamed cards stay in the card list and totals.
  v := pg_get_functiondef('public.skor_team_discipline(text[])'::regprocedure);
  if position($c$and f.player_id is not null group by f.player_id) p$c$ in v) = 0 then
    v := replace(v, $a$and f.status <> 'void' group by f.player_id) p$a$, $b$and f.status <> 'void' and f.player_id is not null group by f.player_id) p$b$);
    execute v;
  end if;

  v := pg_get_functiondef('private.card_fine_row(public.card_fines)'::regprocedure);
  if position($c$coalesce(f.player_name, 'Player not named')$c$ in v) = 0 then
    v := replace(v, $a$'player', f.player_name,$a$, $b$'player', coalesce(nullif(f.player_name, ''), 'Player not named'),$b$);
    execute v;
  end if;
end $$;

-- Existing unnamed cards from the last 60 days (no notifications for these).
insert into public.card_fines (match_event_id, match_id, tournament_id, team_id, player_id, player_name, card_type, minute, amount)
select e.id, e.match_id, m.tournament_id, e.team_id, nullif(e.player_id, ''), e.player_name, private.card_kind(e.event_type), e.minute,
  case private.card_kind(e.event_type) when 'yellow' then s.yellow_fee else s.red_fee end
from public.match_events e join public.matches m on m.id = e.match_id left join public.card_fine_settings s on s.tournament_id = m.tournament_id
where private.card_kind(e.event_type) is not null and coalesce(e.player_id, '') = '' and coalesce(e.team_id, '') <> ''
  and m.waug_event_id is null and m.tournament_id is not null and m.match_date >= current_date - 60
  and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected')
  and (s.tournament_id is null or s.enabled)
on conflict (match_event_id) do nothing;

-- Check: Never Walk Alone FC's cards in IHFL Season 6 (should include the 4 unnamed yellows from 18 Nov).
select f.card_type, coalesce(f.player_name, 'Player not named') as player, f.amount, f.status, m.match_date
from public.card_fines f join public.matches m on m.id = f.match_id
where f.team_id = '25e7bb89-00a3-439f-b393-d66473d68a1a' order by m.match_date, f.created_at;
