-- v291: fix "column reference v is ambiguous" when an organiser saves Fan League settings (v288).
create or replace function public.skor_fl_save(p_tournament text, p_patch jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; l public.fan_leagues; before public.fan_leagues; base text; s text; n int := 1; p jsonb := coalesce(p_patch, '{}'::jsonb); started boolean; v_ver int; ck jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in as the organiser' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Competition not found'; end if;
  if not (private.can_manage_tournament(t.id) or private.current_user_is_admin()) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into l from public.fan_leagues where tournament_id = t.id for update;
  if l.id is null then
    base := trim(both '-' from regexp_replace(lower(coalesce(nullif(p->>'slug', ''), t.name)), '[^a-z0-9]+', '-', 'g'));
    base := left(coalesce(nullif(base, ''), 'fan-league'), 60); s := base;
    while exists (select 1 from public.fan_leagues where slug = s or s = any(previous_slugs)) loop n := n + 1; s := base || '-' || n; end loop;
    insert into public.fan_leagues (tournament_id, competition_id, slug, name, logo_url, created_by, checkin)
    values (t.id, t.competition_id, s, coalesce(nullif(p->>'name', ''), t.name || ' Fan League'), t.logo_url, auth.uid(), '{"second_half_minutes": 15, "method": "location", "radius_m": 150, "max_accuracy_m": 150}')
    returning * into l;
    insert into private.fl_secrets (league_id, secret) values (l.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')) on conflict do nothing;
    insert into public.fan_league_audit (league_id, actor, action) values (l.id, auth.uid(), 'created');
  end if;
  before := l;
  ck := case when jsonb_typeof(p->'checkin') = 'object' then p->'checkin' else '{}'::jsonb end;
  if ck ? 'method' and ck->>'method' not in ('location', 'location_code') then raise exception 'Choose a check-in method'; end if;
  if ck ? 'radius_m' then ck := ck || jsonb_build_object('radius_m', least(2000, greatest(30, (ck->>'radius_m')::int))); end if;
  if ck ? 'max_accuracy_m' then ck := ck || jsonb_build_object('max_accuracy_m', least(500, greatest(20, (ck->>'max_accuracy_m')::int))); end if;
  update public.fan_leagues set
    name = coalesce(nullif(p->>'name', ''), name),
    description = case when p ? 'description' then nullif(p->>'description', '') else description end,
    logo_url = case when p ? 'logo_url' then nullif(p->>'logo_url', '') else logo_url end,
    cover_url = case when p ? 'cover_url' then nullif(p->>'cover_url', '') else cover_url end,
    registration = coalesce(nullif(p->>'registration', ''), registration),
    group_label = coalesce(nullif(left(trim(p->>'group_label'), 30), ''), group_label),
    group_required = coalesce((p->>'group_required')::boolean, group_required),
    settle_on = case when p->>'settle_on' in ('final', 'confirmed') then p->>'settle_on' else settle_on end,
    features = case when jsonb_typeof(p->'features') = 'object' then features || (p->'features') else features end,
    points = case when jsonb_typeof(p->'points') = 'object' then points || (select coalesce(jsonb_object_agg(k, greatest(0, least(1000, (v #>> '{}')::int))), '{}'::jsonb) from jsonb_each(p->'points') x(k, v) where (v #>> '{}') ~ '^\d+$') else points end,
    checkin = checkin || ck,
    awards = case when jsonb_typeof(p->'awards') = 'array' then p->'awards' else awards end,
    status = coalesce(nullif(p->>'status', ''), status),
    published_at = case when p->>'status' = 'published' and published_at is null then now() else published_at end,
    updated_at = now()
  where id = l.id returning * into l;
  -- New rule version when anything that affects points changes. After the first kick-off it is marked mid-season.
  if not exists (select 1 from public.fan_league_rule_versions where league_id = l.id)
     or (l.points, l.checkin, l.features, l.settle_on) is distinct from (before.points, before.checkin, before.features, before.settle_on) then
    started := exists (select 1 from public.matches m where m.tournament_id = l.tournament_id and (private.fl_is_live(m) or private.fl_is_final(m)));
    select coalesce(max(version), 0) + 1 into v_ver from public.fan_league_rule_versions where league_id = l.id;
    insert into public.fan_league_rule_versions (league_id, version, points, checkin, features, settle_on, effective_from, mid_season, created_by)
    values (l.id, v_ver, l.points, l.checkin, l.features, l.settle_on, case when v_ver = 1 then '-infinity'::timestamptz else now() end, started and v_ver > 1, auth.uid());
    if started and v_ver > 1 then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'rules_changed_mid_season', jsonb_build_object('version', v_ver, 'points', l.points, 'previous', before.points)); end if;
  end if;
  if p ? 'status' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'status', jsonb_build_object('status', l.status)); end if;
  if p ? 'points' then insert into public.fan_league_audit (league_id, actor, action, details) values (l.id, auth.uid(), 'points_rules', l.points); end if;
  return to_jsonb(l);
end $$;
