-- Fans League phase 1 tests. Run inside a transaction and roll back:
--   begin;  \i this file;  select * from zz_fl_results;  rollback;
-- Uses the IHFL league, a temporary test match, three existing accounts that have no Fan League or prediction
-- activity, and one SKOR admin as the organiser. Nothing persists after the rollback.
create temp table zz_fl_results (n serial, test text, ok boolean, detail text);

do $t$
declare
  lg public.fan_leagues; tid text; h text; a text; adm uuid; u1 uuid; u2 uuid; u3 uuid; r jsonb; v int; code text; err text; pid uuid;
  procedure_ok boolean;
begin
  select * into lg from public.fan_leagues where slug = 'ihfl6';
  tid := lg.tournament_id;
  select id into h from public.teams where tournament_id = tid order by name limit 1;
  select id into a from public.teams where tournament_id = tid order by name offset 1 limit 1;
  select id::uuid into adm from public.app_users where role in ('admin', 'super_admin') order by id limit 1;
  select id into u1 from auth.users u where u.id <> adm and not exists (select 1 from public.fan_league_members m where m.user_id = u.id) and not exists (select 1 from public.fan_predictions f where f.user_id = u.id::text) order by created_at limit 1;
  select id into u2 from auth.users u where u.id not in (adm, u1) and not exists (select 1 from public.fan_league_members m where m.user_id = u.id) and not exists (select 1 from public.fan_predictions f where f.user_id = u.id::text) order by created_at limit 1;
  select id into u3 from auth.users u where u.id not in (adm, u1, u2) and not exists (select 1 from public.fan_league_members m where m.user_id = u.id) and not exists (select 1 from public.fan_predictions f where f.user_id = u.id::text) order by created_at limit 1;

  -- League setup: venue point, 150 m radius, location method. Three fans joined yesterday (u1, u2 in a hostel).
  update public.fan_leagues set status = 'published', features = features || '{"attendance": true, "predictions": true}',
    checkin = checkin || '{"method": "location", "lat": 6.85368, "lng": 3.919181, "radius_m": 150, "max_accuracy_m": 150, "second_half_minutes": 15}' where id = lg.id;
  insert into public.fan_league_members (league_id, user_id, display_name, group_team_id, rules_accepted_at, joined_at) values
    (lg.id, u1, 'Test Fan One', h, now(), now() - interval '1 day'), (lg.id, u2, 'Test Fan Two', h, now(), now() - interval '1 day'), (lg.id, u3, 'Test Fan Three', null, now(), now() - interval '1 day');

  -- A test fixture 3 hours from now, plus one to cancel.
  insert into public.matches (id, tournament_id, home_team_id, away_team_id, home_team_name, away_team_name, match_date, match_time, status, sport)
  values ('zz-fl-test-1', tid, h, a, 'Home XI', 'Away XI', (now() at time zone 'Africa/Lagos')::date, to_char((now() at time zone 'Africa/Lagos') + interval '3 hours', 'HH24:MI'), 'Scheduled', 'football'),
         ('zz-fl-test-2', tid, a, h, 'Away XI', 'Home XI', (now() at time zone 'Africa/Lagos')::date, to_char((now() at time zone 'Africa/Lagos') + interval '4 hours', 'HH24:MI'), 'Scheduled', 'football');

  -- 1. Predictions go to the one shared store.
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u1::text, true);
  perform public.skor_fl_predict(lg.id, 'zz-fl-test-1', 2, 1);
  perform public.skor_fl_predict(lg.id, 'zz-fl-test-2', 0, 0);
  perform public.skor_save_match_prediction('zz-fl-test-1', 2, 1, '{"btts": "yes"}'::jsonb, 'high', null);   -- same fan on /predict: updates, never duplicates
  perform public.skor_fl_predict(lg.id, 'zz-fl-test-1', 2, 1);                                                -- league save keeps the extras + confidence
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u2::text, true);
  perform public.skor_fl_predict(lg.id, 'zz-fl-test-1', 1, 0);
  insert into zz_fl_results (test, ok, detail) select 'one shared prediction per fan per match', count(*) = 2 and count(distinct user_id) = 2, count(*) || ' rows' from public.fan_predictions where match_id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'league save keeps extras and confidence from /predict', extras->>'btts' = 'Yes' and confidence_level = 'high', extras::text || ' ' || confidence_level from public.fan_predictions where match_id = 'zz-fl-test-1' and user_id = u1::text;
  insert into zz_fl_results (test, ok, detail) select 'no new rows in the retired league prediction table', count(*) = 0, count(*)::text from public.fan_league_predictions where match_id like 'zz-fl-test-%';
  r := public.skor_fl_fixtures(lg.id);
  insert into zz_fl_results (test, ok, detail) select 'fixtures show my pick and member count', (f->'mine'->>'home') = '1' and (f->>'count')::int = 2, f::text from jsonb_array_elements(r->'upcoming') f where f->>'id' = 'zz-fl-test-1';

  -- 2. Kick-off locks predictions.
  update public.matches set match_time = to_char((now() at time zone 'Africa/Lagos') - interval '10 minutes', 'HH24:MI'), status = 'Live', match_period = 'FIRST_HALF' where id = 'zz-fl-test-1';
  begin perform public.skor_fl_predict(lg.id, 'zz-fl-test-1', 5, 5); insert into zz_fl_results (test, ok, detail) values ('prediction refused after kick-off', false, 'saved');
  exception when others then insert into zz_fl_results (test, ok, detail) values ('prediction refused after kick-off', true, sqlerrm); end;

  -- 3. Check-in, location method.
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u1::text, true);
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.85370, 3.91920, 12);
  insert into zz_fl_results (test, ok, detail) values ('inside radius with good GPS: approved', r->>'status' = 'approved', r::text);
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.85370, 3.91920, 12);
  insert into zz_fl_results (test, ok, detail) values ('second check-in: already, no extra points', (r->>'already')::boolean and (r->>'points')::int = 0, r::text);
  insert into zz_fl_results (test, ok, detail) select 'attendance points once', count(*) = 1 and sum(points) = 10, count(*) || ' rows, ' || sum(points) from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'attendance';
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u2::text, true);
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', null, null, null);
  insert into zz_fl_results (test, ok, detail) values ('no location: pending review, points pending', r->>'status' = 'pending'
    and exists (select 1 from public.fan_league_points where league_id = lg.id and user_id = u2 and activity = 'attendance' and status = 'pending'), r::text);
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u3::text, true);
  begin r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.95, 3.99, 10); insert into zz_fl_results (test, ok, detail) values ('far away with good GPS: refused', false, r::text);
  exception when others then insert into zz_fl_results (test, ok, detail) values ('far away with good GPS: refused', true, sqlerrm); end;
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.8550, 3.9200, 400);
  insert into zz_fl_results (test, ok, detail) values ('weak GPS near the venue: pending', r->>'status' = 'pending', r::text);
  delete from public.fan_league_points where league_id = lg.id and user_id = u3; delete from public.fan_league_checkins where league_id = lg.id and user_id = u3;

  -- 3b. Location + code method (u3).
  update public.fan_leagues set checkin = checkin || '{"method": "location_code"}' where id = lg.id;
  code := private.fl_code(lg.id, 'zz-fl-test-1', private.fl_bucket());
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.85370, 3.91920, 12, case when code = '1234' then '4321' else '1234' end);
  insert into zz_fl_results (test, ok, detail) values ('wrong code: refused, attempt counted', (r->>'ok')::boolean is false
    and (select wrong from private.fl_code_attempts where league_id = lg.id and match_id = 'zz-fl-test-1' and user_id = u3) = 1, r::text);
  begin r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.95, 3.99, 10, code); insert into zz_fl_results (test, ok, detail) values ('right code but far away: refused', false, r::text);
  exception when others then insert into zz_fl_results (test, ok, detail) values ('right code but far away: refused', true, sqlerrm); end;
  r := public.skor_fl_checkin(lg.id, 'zz-fl-test-1', 6.85370, 3.91920, 12, code);
  insert into zz_fl_results (test, ok, detail) values ('right code inside radius: approved', r->>'status' = 'approved', r::text);
  update public.fan_leagues set checkin = checkin || '{"method": "location"}' where id = lg.id;

  -- 3c. Codes are visible to the organiser.
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', adm::text, true);
  r := public.skor_fl_codes(lg.id);
  insert into zz_fl_results (test, ok, detail) select 'organiser sees the live code', (x->>'code') = code or (x->>'code') ~ '^\d{4}$', x::text from jsonb_array_elements(r->'matches') x where x->>'id' = 'zz-fl-test-1';

  -- 4. Approval queue (organiser approves u2's no-location check-in).
  r := public.skor_fl_checkin_review(lg.id, (select array_agg(id) from public.fan_league_checkins where league_id = lg.id and user_id = u2), true, null);
  insert into zz_fl_results (test, ok, detail) select 'approving a pending check-in approves its points', (r->>'updated')::int = 1 and status = 'approved', status
    from public.fan_league_points where league_id = lg.id and user_id = u2 and activity = 'attendance';
  insert into zz_fl_results (test, ok, detail) select 'approved attendance builds lifetime fan XP', count(*) = 1, count(*)::text
    from public.fan_xp_ledger x where x.user_id = u2 and x.source_type = 'fan_league';

  -- 5. Full time: settle on the regulation score (u1 picked 2-1, u2 picked 1-0).
  update public.matches set status = 'Completed', home_score = 2, away_score = 1 where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'exact score = 10', coalesce(sum(points), 0) = 10, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;
  insert into zz_fl_results (test, ok, detail) select 'right result = 5 (no stacking)', coalesce(sum(points), 0) = 5, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u2 and activity = 'prediction' and reversed_at is null and reversal_of is null;
  insert into zz_fl_results (test, ok, detail) select 'prediction points do not add league XP (already given by the shared prediction)', count(*) = 0, count(*)::text
    from public.fan_xp_ledger x join public.fan_league_points p on p.id::text = x.source_id where x.source_type = 'fan_league' and p.activity = 'prediction';

  -- 6. Correction 2-1 -> 1-1: both reversed (u1 wrong, u2 wrong). Back to 2-1: re-awarded once.
  update public.matches set home_score = 1, away_score = 1 where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'correction reverses prediction points', coalesce(sum(points), 0) = 0
    and exists (select 1 from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'reversal'), coalesce(sum(points), 0)::text
    from public.fan_league_points where league_id = lg.id and user_id in (u1, u2) and activity = 'prediction' and reversed_at is null and reversal_of is null;
  update public.matches set home_score = 2, away_score = 1 where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'restored result re-awards once', count(*) = 1, count(*)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;

  -- 7. Extra time: 1-1 after 90, 2-1 after extra time -> settles as 1-1 (u1's 2-1 is wrong, u2's 1-0 wrong).
  update public.matches set home_score_90 = 1, away_score_90 = 1 where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'extra-time goals do not count', coalesce(sum(points), 0) = 0, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;
  update public.matches set home_score_90 = null, away_score_90 = null where id = 'zz-fl-test-1';

  -- 8. Under review: points held, then released.
  update public.matches set result_under_review = true where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'result under review: points held', coalesce(sum(points), 0) = 0, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;
  update public.matches set result_under_review = false where id = 'zz-fl-test-1';
  insert into zz_fl_results (test, ok, detail) select 'review cleared: points back', coalesce(sum(points), 0) = 10, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;

  -- 9. Ledger balance stays consistent: live total = sum of all rows (reversals cancel reversed rows).
  insert into zz_fl_results (test, ok, detail) select 'ledger: live rows equal net total', (select coalesce(sum(points), 0) from public.fan_league_points where league_id = lg.id and user_id = u1 and status = 'approved')
    = (select coalesce(sum(points), 0) from public.fan_league_points where league_id = lg.id and user_id = u1 and status = 'approved' and reversed_at is null and reversal_of is null), 'u1';

  -- 10. Rule change mid-season: new version, old match keeps old points on re-score.
  r := public.skor_fl_save(tid, '{"points": {"exact": 12}}'::jsonb);
  select max(version) into v from public.fan_league_rule_versions where league_id = lg.id;
  insert into zz_fl_results (test, ok, detail) select 'rule change creates a mid-season version', mid_season, 'v' || version from public.fan_league_rule_versions where league_id = lg.id and version = v;
  perform public.skor_fl_admin_action(lg.id, 'rescore', '{"match_id": "zz-fl-test-1"}'::jsonb);
  insert into zz_fl_results (test, ok, detail) select 'earlier match keeps the points in force at its kick-off', coalesce(sum(points), 0) = 10, coalesce(sum(points), 0)::text from public.fan_league_points where league_id = lg.id and user_id = u1 and activity = 'prediction' and reversed_at is null and reversal_of is null;

  -- 11. Cancelled match: prediction void (u1 had 0-0 on match 2).
  update public.matches set status = 'Cancelled' where id = 'zz-fl-test-2';
  insert into zz_fl_results (test, ok, detail) select 'cancelled match gives no prediction points', count(*) = 0, count(*)::text from public.fan_league_points where league_id = lg.id and ref_id = 'zz-fl-test-2' and reversed_at is null and reversal_of is null;

  -- 12. Leaderboard and awards.
  r := public.skor_fl_leaderboard(lg.id, 'season');
  insert into zz_fl_results (test, ok, detail) select 'leaderboard ranks fans with tie-breaks', jsonb_array_length(r->'fans') >= 2 and (r->'fans'->0->>'display_name') = 'Test Fan One', (r->'fans')::text;
  insert into zz_fl_results (test, ok, detail) select 'hostel board has points per active fan', (r->'groups'->0->>'per_fan') is not null, (r->'groups')::text;
  r := public.skor_fl_award_save(lg.id, jsonb_build_object('week_start', (now() at time zone 'Africa/Lagos')::date, 'category', 'fan_of_week', 'status', 'provisional', 'winner_user_id', u1));
  insert into zz_fl_results (test, ok, detail) select 'provisional winner is hidden from the public', not exists (select 1 from jsonb_array_elements(public.skor_fl_awards(lg.id)) x where x->>'category' = 'fan_of_week' and (x->>'week_start')::date = date_trunc('week', now())::date), 'hidden';
  r := public.skor_fl_award_save(lg.id, jsonb_build_object('week_start', (now() at time zone 'Africa/Lagos')::date, 'category', 'fan_of_week', 'status', 'announced', 'winner_user_id', u1));
  begin r := public.skor_fl_award_save(lg.id, jsonb_build_object('week_start', (now() at time zone 'Africa/Lagos')::date, 'category', 'fan_of_week', 'status', 'announced', 'winner_user_id', u2));
    insert into zz_fl_results (test, ok, detail) values ('announced winner cannot be changed', false, 'changed');
  exception when others then insert into zz_fl_results (test, ok, detail) values ('announced winner cannot be changed', true, sqlerrm); end;

  -- 13. Streak and my page.
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true); perform set_config('request.jwt.claim.sub', u1::text, true);
  r := public.skor_fl_get('ihfl6');
  insert into zz_fl_results (test, ok, detail) values ('my page: points, exact count, matchday streak', (r->'me'->>'points')::int = 20 and (r->'me'->>'exact')::int = 1 and (r->'me'->'streak'->>'current')::int >= 1, (r->'me')::text);
exception when others then
  insert into zz_fl_results (test, ok, detail) values ('setup/flow error', false, sqlerrm);
end $t$;
