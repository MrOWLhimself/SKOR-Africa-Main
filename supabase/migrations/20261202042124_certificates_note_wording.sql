-- certificates_note_wording (already applied to the live database)
create or replace function private.cert_note(c public.certificates, p_message text)
returns text language plpgsql stable set search_path to '' as $$
declare fn text := initcap(split_part(trim(c.player_name), ' ', 1)); apps int := coalesce((c.stats->>'apps')::int,0);
  g int := coalesce((c.stats->>'goals')::int,0); a int := coalesce((c.stats->>'assists')::int,0); motm int := coalesce((c.stats->>'motm')::int,0);
  cs int := coalesce((c.stats->>'clean_sheets')::int,0); parts text[] := '{}'; did text; team text := coalesce(c.team_name,'your team'); body text;
begin
  if coalesce(trim(p_message),'') <> '' then
    return replace(replace(replace(replace(replace(replace(replace(replace(p_message,
      '{first_name}', fn), '{name}', c.player_name), '{team}', team), '{competition}', c.competition_name),
      '{apps}', apps::text), '{goals}', g::text), '{assists}', a::text), '{honour}', coalesce(c.honour,''));
  end if;
  if g > 0 then parts := parts || (g || ' goal' || case when g > 1 then 's' else '' end); end if;
  if a > 0 then parts := parts || (a || ' assist' || case when a > 1 then 's' else '' end); end if;
  if cs > 0 then parts := parts || (cs || ' clean sheet' || case when cs > 1 then 's' else '' end); end if;
  if motm > 0 then parts := parts || case when motm = 1 then 'a Man of the Match award' else motm || ' Man of the Match awards' end; end if;
  did := case cardinality(parts) when 0 then null when 1 then parts[1]
         else array_to_string(parts[1:cardinality(parts)-1], ', ') || ' and ' || parts[cardinality(parts)] end;
  body := case c.kind
    when 'champion' then 'Dear ' || fn || E',\n\nChampions. Say it slowly and let it sink in. You and ' || team || ' climbed to the top of the ' || c.competition_name
      || ', and nobody can ever take that away from you. Remember the early mornings, the sore legs and the belief you kept when it was hard. This is what it was all for.'
    when 'runner_up' then 'Dear ' || fn || E',\n\nYou went all the way to the final of the ' || c.competition_name || '. It hurts to come so close, but only the brave get that far. Hold your head high — the road you walked with ' || team || ' is one most players only dream about.'
    when 'third_place' then 'Dear ' || fn || E',\n\nA medal finish in the ' || c.competition_name || '. You picked yourselves up and finished strong with ' || team || ' — that says everything about your character.'
    when 'participation' then 'Dear ' || fn || E',\n\nYou wore the shirt of ' || team || ' in the ' || c.competition_name || ' — ' || apps || ' match' || case when apps = 1 then '' else 'es' end
      || coalesce(', with ' || did || ' to your name', '') || '. '
      || case when did is null then 'Every run, every tackle and every minute you gave counted for your team. ' else 'Those moments belong to you forever. ' end
      || 'Win or lose, you showed up, you competed, and you made memories that will stay with you long after the final whistle.'
    else 'Dear ' || fn || E',\n\n' || coalesce(c.honour, 'This award') || '. Out of every player in the ' || c.competition_name || ', this honour is yours'
      || coalesce(' — ' || did || ' in ' || apps || ' match' || case when apps = 1 then '' else 'es' end, '') || '. Be proud of it. You earned every bit of it.' end;
  return body || E'\n\nThis certificate is your official record on SKOR. Keep it, share it, and let it remind you of what you are capable of. The next chapter starts now.\n\nWith pride,\n'
    || coalesce(nullif(c.organiser_name,''), 'The ' || c.competition_name || ' organisers') || ' & SKOR Africa';
end $$;
revoke all on function private.cert_note(public.certificates, text) from public, anon, authenticated;;
