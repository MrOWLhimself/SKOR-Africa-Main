-- Athlete crawler page: title "Name · Position · Team" (seo-render.php adds " | SKOR Africa"), title-cased name,
-- and players who switch on "hide from search" get noindex.
do $mig$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.seo_athlete_content(text)'::regprocedure);
  d2 := replace(d,
    $a$'indexable', private.seo_athlete_ok(pp.id::text, pp.bio),$a$,
    $a$'indexable', private.seo_athlete_ok(pp.id::text, pp.bio) and not coalesce(pp.search_hidden, false),$a$);
  d2 := replace(d2,
    $a$'title', pp.full_name || ': stats and profile', 'h1', pp.full_name,$a$,
    $a$'title', concat_ws(' · ', public.display_person_name(pp.full_name), nullif(trim(pp.primary_position), ''), nullif(trim(pp.current_team), '')), 'h1', public.display_person_name(pp.full_name),$a$);
  if d2 = d or position('search_hidden' in d2) = 0 or position('display_person_name' in d2) = 0 then
    raise exception 'seo_athlete_content did not match the expected text';
  end if;
  execute d2;
end $mig$;

-- Team falls back to the team shown on the player page when current_team is empty.
do $mig$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.seo_athlete_content(text)'::regprocedure);
  d2 := replace(d,
    $a$nullif(trim(pp.current_team), '')), 'h1'$a$,
    $a$coalesce(nullif(trim(pp.current_team), ''), public.skor_player_page(pp.id::text)->'profile'->>'team')), 'h1'$a$);
  if d2 = d then raise exception 'seo_athlete_content did not match the expected text'; end if;
  execute d2;
end $mig$;
