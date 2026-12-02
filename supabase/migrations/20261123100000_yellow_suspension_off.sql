-- v321: a competition whose yellow-card suspension setting is "no" / "none" / "off" / "0" now really has no yellow-card
-- suspensions. Before, the value was not a number, so it fell back to "2 yellows = ban" (Ability Cup: Ajayi Daniel was
-- suspended after 2 yellows; cancelled by hand on 23 Nov). Card notifications and the club Discipline page also stop
-- counting down to a ban. Whitespace-insensitive patches, safe to re-run.

create or replace function private.yellow_suspension_off(p_value text) returns boolean language sql immutable as $$
  select lower(trim(coalesce(p_value, ''))) in ('no', 'none', 'off', '0', 'false', 'disabled', 'n/a', 'na');
$$;

do $$
declare v text; n text;
begin
  -- 1. Suspensions engine
  v := pg_get_functiondef('public.apply_match_event_discipline'::regproc);
  if position('yellow_suspension_off' in v) = 0 then
    -- single-line exact text (line endings do not matter)
    n := replace(v, $a$v_rules.yellow_card_threshold := coalesce((select nullif(regexp_replace(coalesce(tt.suspension_yellow, ''), '\D', '', 'g'), '')::int from public.tournaments tt where tt.id = v_match.tournament_id), 2);$a$,
      $r$v_rules.yellow_card_threshold := coalesce((select case when private.yellow_suspension_off(tt.suspension_yellow) then 100000 else nullif(regexp_replace(coalesce(tt.suspension_yellow, ''), '\D', '', 'g'), '')::int end from public.tournaments tt where tt.id = v_match.tournament_id), 2);$r$);
    if n = v then raise exception 'apply_match_event_discipline: yellow threshold line not found; not patched'; end if;
    execute n;
  end if;

  -- 2. Card notifications to teams
  v := pg_get_functiondef('private.card_fine_capture'::regproc);
  if position('yellow_suspension_off' in v) = 0 then
    n := replace(v, 'v_threshold := coalesce(v_threshold, 3);',
      $r$if exists (select 1 from public.tournaments t where t.id = v_m.tournament_id and private.yellow_suspension_off(t.suspension_yellow)) then v_threshold := 0; else v_threshold := coalesce(v_threshold, 3); end if;$r$);
    n := replace(n, 'v_line := case when ', $r$v_line := case when v_kind = 'yellow' and v_threshold = 0 then 'Yellow cards do not lead to a suspension in this competition.' when $r$);
    if position('yellow_suspension_off' in n) = 0 then raise exception 'card_fine_capture: threshold line not found; not patched'; end if;
    execute n;
  end if;

  -- 3. Club Discipline page: threshold 0 means "no yellow-card bans"
  v := pg_get_functiondef('public.skor_team_discipline(text[])'::regprocedure);
  if position('yellow_suspension_off' in v) = 0 then
    n := replace(v, $a$'threshold', coalesce(nullif(regexp_replace(coalesce(tr.suspension_yellow, '3'), '\D', '', 'g'), '')::int, 3),$a$,
      $b$'threshold', case when private.yellow_suspension_off(tr.suspension_yellow) then 0 else coalesce(nullif(regexp_replace(coalesce(tr.suspension_yellow, '3'), '\D', '', 'g'), '')::int, 3) end,$b$);
    if n = v then raise exception 'skor_team_discipline: threshold not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- Check: all three use the new rule.
select position('yellow_suspension_off' in pg_get_functiondef('public.apply_match_event_discipline'::regproc)) > 0 as suspensions_engine,
  position('yellow_suspension_off' in pg_get_functiondef('private.card_fine_capture'::regproc)) > 0 as card_notifications,
  position('yellow_suspension_off' in pg_get_functiondef('public.skor_team_discipline(text[])'::regprocedure)) > 0 as club_page;
