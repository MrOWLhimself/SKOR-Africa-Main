-- Public functions the app calls that did not exist (PostgREST answered 404 in the browser console).
-- Poll results on the TV/players screen, fan prediction count, match prediction split, prediction share landing,
-- and the club website contact form.

-- Poll votes for one competition, without who voted (no user id or email).
create or replace function public.get_public_poll_vote_activity(p_tournament_id text, p_limit int default 5000)
returns table(poll_id text, selected_ids jsonb, created_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select v.poll_id, v.selected_ids, v.created_at
  from public.poll_votes v
  join public.tournament_polls p on p.id = v.poll_id
  where v.tournament_id = p_tournament_id and coalesce(p.is_visible, true)
  order by v.created_at desc
  limit greatest(1, least(coalesce(p_limit, 5000), 20000))
$$;
grant execute on function public.get_public_poll_vote_activity(text, int) to anon, authenticated;

-- Total fan predictions on SKOR.
create or replace function public.get_public_fan_prediction_count() returns bigint
language sql stable security definer set search_path to '' as $$
  select count(*) from public.fan_predictions
$$;
grant execute on function public.get_public_fan_prediction_count() to anon, authenticated;

-- How fans predicted one match: home win / draw / away win.
create or replace function public.get_public_match_prediction_sentiment(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with p as (
    select case
      when predicted_home_score is not null and predicted_away_score is not null then
        case when predicted_home_score > predicted_away_score then 'home' when predicted_home_score < predicted_away_score then 'away' else 'draw' end
      when lower(coalesce(predicted_outcome, '')) in ('home', 'home_win', '1') then 'home'
      when lower(coalesce(predicted_outcome, '')) in ('away', 'away_win', '2') then 'away'
      when lower(coalesce(predicted_outcome, '')) in ('draw', 'x') then 'draw'
    end o
    from public.fan_predictions where match_id = p_match_id)
  select jsonb_build_object('total', count(o), 'home', count(*) filter (where o = 'home'),
    'draw', count(*) filter (where o = 'draw'), 'away', count(*) filter (where o = 'away'))
  from p
$$;
grant execute on function public.get_public_match_prediction_sentiment(text) to anon, authenticated;

-- Public prediction share card by token (for the share landing page). No user id is returned.
create or replace function public.get_public_prediction_share(p_token text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'card', to_jsonb(c) - 'user_id',
    'match', (select jsonb_build_object('id', m.id, 'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name,
                'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id, 'match_date', m.match_date, 'match_time', m.match_time,
                'status', m.status, 'home_score', m.home_score, 'away_score', m.away_score, 'tournament_id', m.tournament_id)
              from public.matches m where m.id = c.match_id),
    'prediction', (select jsonb_build_object('id', f.id, 'predicted_home_score', f.predicted_home_score, 'predicted_away_score', f.predicted_away_score,
                'predicted_outcome', f.predicted_outcome, 'is_settled', f.is_settled, 'points_awarded', f.points_awarded)
              from public.fan_predictions f where f.id = c.prediction_id),
    'fan_name', coalesce((select nullif(trim(fp.display_name), '') from public.fan_profiles fp where fp.user_id = c.user_id limit 1), 'SKOR Fan'))
  from public.prediction_share_cards c
  where c.share_token = p_token and length(coalesce(p_token, '')) >= 6
  limit 1
$$;
grant execute on function public.get_public_prediction_share(text) to anon, authenticated;

-- Club website contact form. Stored in contact_submissions for the SKOR team to follow up.
create or replace function public.submit_public_contact_request(
  p_target_type text, p_target_id text, p_sender_name text, p_sender_email text, p_sender_phone text,
  p_subject text, p_message text, p_consent_to_contact boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_target text; v_recent int;
begin
  if not coalesce(p_consent_to_contact, false) then raise exception 'Please agree to be contacted'; end if;
  if length(trim(coalesce(p_sender_name, ''))) < 2 then raise exception 'Enter your name'; end if;
  if coalesce(p_sender_email, '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if length(trim(coalesce(p_message, ''))) < 5 then raise exception 'Write a short message'; end if;
  if length(p_message) > 4000 or length(coalesce(p_subject, '')) > 200 then raise exception 'Message is too long'; end if;
  select count(*) into v_recent from public.contact_submissions
   where lower(email) = lower(trim(p_sender_email)) and created_at > now() - interval '10 minutes';
  if v_recent >= 3 then raise exception 'Too many messages. Please try again in a few minutes.'; end if;
  if lower(coalesce(p_target_type, '')) = 'club' then
    select name into v_target from public.clubs where id::text = p_target_id;
  end if;
  insert into public.contact_submissions (name, email, phone, organisation, subject, message, status)
  values (trim(p_sender_name), lower(trim(p_sender_email)), nullif(trim(coalesce(p_sender_phone, '')), ''),
          coalesce(v_target, p_target_type || ':' || coalesce(p_target_id, '')),
          left(coalesce(nullif(trim(p_subject), ''), 'Website enquiry'), 200),
          '[' || coalesce(p_target_type, 'site') || ' ' || coalesce(p_target_id, '') || '] ' || trim(p_message), 'new')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
grant execute on function public.submit_public_contact_request(text, text, text, text, text, text, text, boolean) to anon, authenticated;
