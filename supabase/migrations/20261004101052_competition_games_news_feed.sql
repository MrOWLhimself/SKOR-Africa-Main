CREATE OR REPLACE FUNCTION public.competition_games_news_v1(p_competition text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.published_at DESC NULLS LAST,n.id),'[]'::jsonb)
FROM (
SELECT DISTINCT b.id,b.title,b.slug,b.excerpt,b.cover_image_url,b.cover_image,b.category,b.published_at,b.created_at,b.tournament_id,b.competition_id
FROM public.game_sports s
JOIN public.multi_sport_games g ON g.id=s.game_id AND g.is_public
JOIN public.blog_posts b ON (b.game_id=g.id OR (b.game_id IS NULL AND g.slug='waug-2026' AND coalesce(b.tags,ARRAY[]::text[]) @> ARRAY['WAUG 2026']::text[]))
WHERE s.competition_id::text=p_competition AND s.status NOT IN ('draft','cancelled')
AND lower(b.status)='published'
AND (b.game_sport_id IS NULL OR b.game_sport_id=s.id)
ORDER BY b.published_at DESC NULLS LAST,b.id LIMIT 60
)n
$$;
REVOKE ALL ON FUNCTION public.competition_games_news_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.competition_games_news_v1(text) TO anon,authenticated;
