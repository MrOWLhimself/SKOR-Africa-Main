-- certificates_note_emotional (already applied to the live database)
-- Personal, emotional notes. No statistics. Three versions for players who took part, so teammates do not all get the same letter.
create or replace function private.cert_note(c public.certificates, p_message text)
returns text language plpgsql stable set search_path to '' as $$
declare fn text := initcap(split_part(trim(c.player_name), ' ', 1)); team text := coalesce(nullif(trim(c.team_name),''),'your team');
  comp text := c.competition_name; honour text := trim(split_part(coalesce(c.honour,''), ' — ', 1)); v int := abs(hashtext(c.profile_id)) % 3;
  org text := coalesce(nullif(trim(c.organiser_name),''), 'The ' || c.competition_name || ' family'); body text;
begin
  if coalesce(trim(p_message),'') <> '' then
    return replace(replace(replace(replace(replace(p_message, '{first_name}', fn), '{name}', c.player_name), '{team}', team), '{competition}', comp), '{honour}', honour);
  end if;
  body := case
    when c.kind = 'champion' then
      E'Champions.\n\nRead that again, slowly, because it is yours now.\n\nThink about the early mornings, the tired legs and the matches where nothing felt certain. You and ' || team ||
      E' kept believing when it would have been easier to stop. Now the whole ' || comp || E' knows your name.\n\nMoments like this are rare. Hold on to this one. Share it with everyone who stood by you, and carry this belief into everything you do next.\n\nYou are a champion. Never forget it.'
    when c.kind = 'runner_up' then
      E'It hurts to come this close. We know.\n\nBut look at how far you travelled to feel this way. Only two teams reached the final of the ' || comp || ', and ' || team ||
      E' was one of them.\n\nOne day this will not feel like a loss. It will feel like the season you found out how good you can be. Let it fuel you.\n\nHold your head high. The best of you is still ahead.'
    when c.kind = 'third_place' then
      E'You could have let the disappointment win. You did not.\n\nYou and ' || team || ' picked yourselves up and finished the ' || comp ||
      E' on the podium. That tells us everything about who you are when things get hard.\n\nCarry that with you. It will matter far beyond football.'
    when c.kind <> 'participation' then
      E'Of every player in the ' || comp || ', this honour was given to you' || case when honour <> '' then ': ' || honour else '' end ||
      E'.\n\nThat does not happen by luck. It happens because of the work you put in when nobody was watching.\n\nTake a moment today to feel it. Call the people who believed in you first and tell them. This is theirs too.\n\nThen keep going. This is not the peak. It is proof of what is possible.'
    when v = 0 then
      E'Some moments never leave you.\n\nThe walk onto the pitch with ' || team || E'. The roar when your team scored. The teammates who became family in just a few weeks.\n\nYou were part of the ' || comp ||
      E', and that story is now written with your name in it. Not everyone steps up. You did.\n\nWhatever comes next, remember this feeling. The player you are becoming started right here.\n\nWe are proud of you.'
    when v = 1 then
      E'Years from now, someone will ask about your football days, and you will smile before you answer.\n\nThis is one of those days.\n\nYou gave your time, your sweat and your heart to ' || team || ' in the ' || comp ||
      E'. Some days went your way and some did not, but you kept coming back. That is what real players do.\n\nKeep this somewhere you can see it. On the hard days, let it remind you who you are.\n\nYour journey is only beginning.'
    else
      E'Before every match there was a quiet moment when you laced your boots and decided to give everything.\n\nNobody saw it. But it mattered.\n\nThank you for every one of those moments with ' || team || ' in the ' || comp ||
      E'. You made the people who came to watch you proud, and you should be proud too.\n\nThis certificate is a thank you. It is also a promise: there is more in you. Go and find it.'
  end;
  return 'Dear ' || fn || E',\n\n' || body || E'\n\nWith pride,\n' || org || E' & SKOR Africa\n\nP.S. Share it. Let the people who believed in you see what you did.';
end $$;
revoke all on function private.cert_note(public.certificates, text) from public, anon, authenticated;;
