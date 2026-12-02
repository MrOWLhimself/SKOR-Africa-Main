DO $migration$
DECLARE definition text; old_fragment text := 'from public.blog_posts where game_id=g.id and lower(status)=''published'''; new_fragment text := 'from public.blog_posts where (game_id=g.id or (game_id is null and coalesce(tags,ARRAY[]::text[]) @> ARRAY[''WAUG 2026'']::text[])) and lower(status)=''published''';
BEGIN
SELECT pg_get_functiondef('public.waug_public_v1(text,jsonb,integer)'::regprocedure) INTO definition;
IF strpos(definition,old_fragment)=0 THEN RAISE EXCEPTION 'Expected published news predicate missing'; END IF;
EXECUTE replace(definition,old_fragment,new_fragment);
END $migration$;
