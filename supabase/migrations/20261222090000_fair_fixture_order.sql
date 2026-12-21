-- Fairer auto-generated fixtures.
-- 1) Odd team counts: the bye takes the fixed slot of the circle method, so every real team rotates.
--    This gives every team the same number of home games (5 teams: 2 home each, was 1 to 3).
-- 2) Order inside each matchday: the earliest slot (first kick-off / first day) is given to the
--    teams that have had that slot least so far. Before, one team played the first match of every
--    round (8 teams: 7 of 7 rounds). Now each team gets the first slot 1 to 3 times a season.
--    Ties are broken by the draw seed, so a preview and the saved fixtures match.
-- Only fixtures generated from now on change. Existing fixtures are not touched.
--
-- DOWN: restore the previous definitions recorded in audit_logs (action_type FIXTURE_GENERATOR_FAIR_ORDER,
--       old_value) with EXECUTE; in private.rr_pairs change
--       `ids := array_prepend(null::text, ids)` back to `ids := array_append(ids, null)`;
--       then drop function private.rr_fair_order(jsonb, text).

create or replace function private.rr_pairs(p_ids text[])
 returns table(rnd integer, pair integer, home text, away text)
 language plpgsql immutable set search_path to ''
as $function$
declare ids text[] := p_ids; n int; r int; k int; i int; j int; tmp text;
begin
  if coalesce(array_length(ids, 1), 0) < 2 then return; end if;
  -- Odd count: the bye sits in the fixed first position so all real teams rotate (balanced home/away).
  if array_length(ids, 1) % 2 = 1 then ids := array_prepend(null::text, ids); end if;
  n := array_length(ids, 1);
  for r in 1..n - 1 loop
    for k in 1..n / 2 loop
      i := k; j := n - k + 1;
      if ids[i] is not null and ids[j] is not null then
        rnd := r; pair := k;
        if k = 1 then
          if r % 2 = 1 then home := ids[i]; away := ids[j]; else home := ids[j]; away := ids[i]; end if;
        elsif k % 2 = 0 then home := ids[j]; away := ids[i];
        else home := ids[i]; away := ids[j]; end if;
        return next;
      end if;
    end loop;
    tmp := ids[n];
    for i in reverse n..3 loop ids[i] := ids[i - 1]; end loop;
    ids[2] := tmp;
  end loop;
end $function$;

create or replace function private.rr_fair_order(p_fx jsonb, p_seed text)
 returns jsonb
 language plpgsql immutable set search_path to ''
as $function$
declare
  v_md int; rem jsonb; out_fx jsonb := '[]'::jsonb; cnt jsonb := '{}'::jsonb;
  p int; i int; bi int; x jsonb; kh text; ka text; c1 int; c2 int; h text;
  b_sum int; b_max int; b_h text;
begin
  for v_md in select distinct (v->>'md')::int from jsonb_array_elements(coalesce(p_fx, '[]'::jsonb)) v order by 1 loop
    select coalesce(jsonb_agg(v order by v->>'grp' nulls first, (v->>'pair')::int), '[]'::jsonb) into rem
      from jsonb_array_elements(p_fx) v where (v->>'md')::int = v_md;
    p := 0;
    while jsonb_array_length(rem) > 0 loop
      bi := null;
      for i in 0..jsonb_array_length(rem) - 1 loop
        x := rem->i;
        c1 := coalesce((cnt->>((x->>'home') || ':' || p))::int, 0);
        c2 := coalesce((cnt->>((x->>'away') || ':' || p))::int, 0);
        h := md5(coalesce(p_seed, '') || ':' || v_md || ':' || coalesce(x->>'grp', '') || ':' || coalesce(x->>'pair', ''));
        if bi is null or c1 + c2 < b_sum or (c1 + c2 = b_sum and (greatest(c1, c2) < b_max or (greatest(c1, c2) = b_max and h < b_h))) then
          bi := i; b_sum := c1 + c2; b_max := greatest(c1, c2); b_h := h;
        end if;
      end loop;
      x := rem->bi;
      kh := (x->>'home') || ':' || p; ka := (x->>'away') || ':' || p;
      cnt := cnt || jsonb_build_object(kh, coalesce((cnt->>kh)::int, 0) + 1);
      cnt := cnt || jsonb_build_object(ka, coalesce((cnt->>ka)::int, 0) + 1);
      out_fx := out_fx || jsonb_build_array(x || jsonb_build_object('slot', p));
      rem := rem - bi;
      p := p + 1;
    end loop;
  end loop;
  return out_fx;
end $function$;
revoke all on function private.rr_fair_order(jsonb, text) from public;

do $mig$
declare
  fn regprocedure := 'public.skor_generate_fixtures(text,jsonb,boolean)'::regprocedure;
  old_def text := pg_get_functiondef(fn);
  new_def text := old_def;
  a1 text := E'  -- Schedule: each matchday on its own day(s)';
  b1 text := E'  fxs := private.rr_fair_order(fxs, seed);\n\n  -- Schedule: each matchday on its own day(s)';
  a2 text := $q$order by (value->>'md')::int, value->>'grp' nulls first, (value->>'pair')::int loop$q$;
  b2 text := $q$order by (value->>'md')::int, (value->>'slot')::int loop$q$;
begin
  new_def := replace(new_def, E'\r\n', E'\n');
  if strpos(new_def, a1) = 0 then raise exception 'fair order: schedule marker not found'; end if;
  if strpos(new_def, a2) = 0 then raise exception 'fair order: ordering clause not found'; end if;
  new_def := replace(new_def, a1, b1);
  new_def := replace(new_def, a2, b2);
  execute new_def;
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('FIXTURE_GENERATOR_FAIR_ORDER', 'function', 'public.skor_generate_fixtures',
          'Fixture generator: fair first-slot rotation and balanced home/away for odd team counts. Existing fixtures unchanged.',
          jsonb_build_object('skor_generate_fixtures', old_def), jsonb_build_object('skor_generate_fixtures', new_def));
end $mig$;
