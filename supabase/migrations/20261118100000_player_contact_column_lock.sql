-- Part B of player contact privacy: the contact columns can no longer be read through the API (anon or signed in).
-- APPLY ONLY AFTER the v264 app is uploaded: older app copies ask for every column ("*") and signed-in users would get errors.
-- New columns added to these tables later are NOT readable until granted: add them with grant select (col) ... to anon, authenticated.
do $$
declare
  spec jsonb := jsonb_build_object(
    'tournament_players', jsonb_build_array('player_email', 'player_phone', 'claim_requester_email', 'pass_code'),
    'team_players',       jsonb_build_array('player_email', 'player_phone'),
    'player_profiles',    jsonb_build_array('whatsapp', 'phone_e164', 'agent_email', 'agent_phone'),
    'players',            jsonb_build_array('email', 'phone', 'date_of_birth'),
    'sport_people',       jsonb_build_array('email_normalized', 'phone_normalized', 'date_of_birth'),
    'poll_votes',         jsonb_build_array('user_email'));
  t text; cols text;
begin
  for t in select jsonb_object_keys(spec) loop
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = t
      and column_name not in (select jsonb_array_elements_text(spec -> t));
    execute format('revoke select on public.%I from anon, authenticated', t);
    execute format('grant select (%s) on public.%I to anon, authenticated', cols, t);
  end loop;
end $$;

