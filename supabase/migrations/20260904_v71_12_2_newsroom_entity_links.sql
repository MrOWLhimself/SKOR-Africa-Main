-- Attach newsroom stories only where the title/tags identify one live competition unambiguously.
update public.blog_posts
set tournament_id = t.id, competition_id = t.competition_id
from public.tournaments t
where blog_posts.competition_id is null and blog_posts.tournament_id is null
  and t.slug = 'gatig-2026-football-male'
  and published_at >= timestamptz '2026-09-01'
  and (title ilike '%GATIG%' or array_to_string(tags, ' ') ilike '%GATIG%Football%');

update public.blog_posts
set tournament_id = t.id, competition_id = t.competition_id
from public.tournaments t
where blog_posts.competition_id is null and blog_posts.tournament_id is null
  and t.slug = 'ijebu-premier-league-26th-edition'
  and (title ilike '%Ijebu Premier League%' or array_to_string(tags, ' ') ilike '%Ijebu Premier League%');

update public.blog_posts
set tournament_id = t.id, competition_id = t.competition_id
from public.tournaments t
where blog_posts.competition_id is null and blog_posts.tournament_id is null
  and t.slug = 'nfac-super-cup-2026'
  and (title ilike '%NFAC Super Cup%' or array_to_string(tags, ' ') ilike '%NFAC Super Cup%');

update public.blog_posts
set tournament_id = t.id, competition_id = t.competition_id
from public.tournaments t
where blog_posts.competition_id is null and blog_posts.tournament_id is null
  and t.slug = 'tasfued-sug-cup-2026-6gud'
  and (title ilike '%TASFUED SUG Cup%' or array_to_string(tags, ' ') ilike '%SUG Cup 2026%');

update public.blog_posts
set tournament_id = t.id, competition_id = t.competition_id
from public.tournaments t
where blog_posts.competition_id is null and blog_posts.tournament_id is null
  and t.slug = 'cosmas-dean-s-cup'
  and (title ilike '%COSMAS DEAN%' or array_to_string(tags, ' ') ilike '%COSMASDEAN%');
