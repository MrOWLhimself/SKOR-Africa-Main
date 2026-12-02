create or replace view private.waug_public_events with(security_invoker=true) as  SELECT e.id,
    e.game_id,
    e.sport_id,
    e.title,
    e.event_type,
    e.category,
    e.gender,
    e.stage,
    e.event_date,
    e.start_time,
    e.status,
    e.verification_status,
    e.venue_id,
    e.venue_area,
    e.is_medal_event,
    e.home_institution_id,
    e.away_institution_id,
    case when e.verification_status='official' and e.published_at is not null then e.winner_institution_id end as winner_institution_id,
    e.home_athlete_id,
    e.away_athlete_id,
    case when e.verification_status='official' and e.published_at is not null then e.winner_athlete_id end as winner_athlete_id,
    e.home_name,
    e.away_name,
    e.source_match_id,
    e.next_event_id,
    e.next_slot,
    e.group_id,
    e.published_at,
    e.result_revision,
    s.name AS sport_name,
    s.slug AS sport_slug,
    v.name AS venue_name,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL OR e.status = 'live'::text THEN e.home_score
            ELSE NULL::numeric
        END AS home_score,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL OR e.status = 'live'::text THEN e.away_score
            ELSE NULL::numeric
        END AS away_score,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL THEN e.result_text
            ELSE NULL::text
        END AS result_text,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL THEN e.result_method
            ELSE NULL::text
        END AS result_method,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL THEN COALESCE(( SELECT jsonb_agg(jsonb_build_object('athlete_id', p.value ->> 'athlete_id'::text, 'institution_id', COALESCE(a.institution_id::text, p.value ->> 'institution_id'::text), 'name', COALESCE(a.full_name, i.name), 'institution', COALESCE(ai.name, i.name), 'position', p.value ->> 'position'::text, 'mark', p.value ->> 'mark'::text, 'unit', p.value ->> 'unit'::text, 'status_code', p.value ->> 'status_code'::text, 'medal', p.value ->> 'medal'::text, 'record', p.value ->> 'record'::text, 'wind', p.value ->> 'wind'::text, 'lane', p.value ->> 'lane'::text, 'qualified', p.value ->> 'qualified'::text, 'previous_record',left(p.value->>'previous_record',200),'record_holder',left(p.value->>'record_holder',200),'attempts', p.value -> 'attempts'::text, 'statistics', p.value -> 'statistics'::text)) AS jsonb_agg
               FROM jsonb_array_elements(COALESCE(e.score_detail -> 'performances'::text, '[]'::jsonb)) p(value)
                 LEFT JOIN game_athletes a ON a.id = NULLIF(p.value ->> 'athlete_id'::text, ''::text)::uuid AND a.game_id = e.game_id
                 LEFT JOIN game_institutions i ON i.id = NULLIF(p.value ->> 'institution_id'::text, ''::text)::uuid AND i.game_id = e.game_id
                 LEFT JOIN game_institutions ai ON ai.id = a.institution_id), '[]'::jsonb)
            ELSE '[]'::jsonb
        END AS performances,
        CASE
            WHEN e.verification_status = 'official'::text AND e.published_at IS NOT NULL OR e.status = 'live'::text THEN COALESCE(e.score_detail -> 'units'::text, '[]'::jsonb)
            ELSE '[]'::jsonb
        END AS units
   FROM game_events e
     JOIN multi_sport_games g ON g.id = e.game_id AND g.slug = 'waug-2026'::text AND g.is_public
     JOIN game_sports s ON s.id = e.sport_id
     LEFT JOIN game_venues v ON v.id = e.venue_id
  WHERE s.status <> ALL (ARRAY['draft'::text, 'cancelled'::text]);
create function private.waug_is_match(p_match text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.matches where id=p_match and waug_event_id is not null)$$;
revoke all on function private.waug_is_match(text) from public,anon,authenticated;
grant execute on function private.waug_is_match(text) to anon,authenticated;
drop policy waug_event_feed_boundary on public.match_events;
create policy waug_event_feed_boundary on public.match_events as restrictive for select to anon,authenticated using(not private.waug_is_match(match_id) or private.waug_match_feed_readable(match_id));
create policy waug_medal_athletes_rpc_only on private.waug_medal_athletes for all to anon,authenticated using(false) with check(false);
create policy waug_result_sheets_rpc_only on private.waug_result_sheets for all to anon,authenticated using(false) with check(false);
create index waug_medal_athlete_lookup_idx on private.waug_medal_athletes(athlete_id,medal_id);
create index waug_result_sheet_event_idx on private.waug_result_sheets(event_id,created_at desc);
create index waug_blog_sport_idx on public.blog_posts(game_sport_id) where game_sport_id is not null;
create index waug_blog_athlete_idx on public.blog_posts(game_athlete_id) where game_athlete_id is not null;
create index waug_blog_institution_idx on public.blog_posts(game_institution_id) where game_institution_id is not null;
create index waug_blog_event_idx on public.blog_posts(game_event_id) where game_event_id is not null;
create index waug_match_related_athlete_idx on public.match_events(waug_related_athlete_id) where waug_related_athlete_id is not null;
create index waug_lineup_athlete_idx on public.match_lineups(waug_athlete_id) where waug_athlete_id is not null;
create index waug_match_home_institution_idx on public.matches(waug_home_institution_id) where waug_home_institution_id is not null;
create index waug_match_away_institution_idx on public.matches(waug_away_institution_id) where waug_away_institution_id is not null;
create index waug_engine_programme_idx on public.sport_engine_bindings(game_sport_id) where game_sport_id is not null;
create index waug_engine_event_mirror_idx on public.sport_engine_events(mirror_game_event_id) where mirror_game_event_id is not null;
create index waug_lineup_submission_institution_idx on public.waug_lineup_submissions(institution_id);
create index waug_lineup_submission_actor_idx on public.waug_lineup_submissions(submitted_by) where submitted_by is not null;
create index waug_event_qualification_idx on public.game_events(qualification_event_id) where qualification_event_id is not null;
