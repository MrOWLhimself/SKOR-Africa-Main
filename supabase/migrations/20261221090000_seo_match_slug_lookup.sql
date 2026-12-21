-- Google reported ~980 match pages as "Not found (404)".
-- Cause: match pages moved to name-style addresses (/matches/<competition>-<round>-<home>-vs-<away>-<date>),
-- stored in match_public_slugs. Crawlers are sent from /matches/<id> to that address, but
-- private.seo_match_content only looked matches up by id, so the name-style address answered 404 + noindex.
-- Fix: look the address up in match_public_slugs first (current or older name), then by id.
-- Links to other results in the same round now use the name-style address too (no extra redirect).
--
-- Rollback: execute audit_logs.old_value->>'seo_match_content' for action SEO_MATCH_SLUG_LOOKUP.

do $m$
declare
  v_old text := pg_get_functiondef('private.seo_match_content(text)'::regprocedure);
  v_new text := v_old;
  a1 text := 'where mm.id = v and mm.waug_event_id is null;';
  b1 text := 'where mm.id = coalesce((select s.match_id from public.match_public_slugs s where s.slug = lower(v) limit 1), v) and mm.waug_event_id is null;';
  a2 text := '''href'', ''/matches/'' || x.id)';
  b2 text := '''href'', ''/matches/'' || coalesce((select s.slug from public.match_public_slugs s where s.match_id = x.id and s.is_current limit 1), x.id))';
begin
  if strpos(v_old, a1) = 0 or strpos(v_old, a2) = 0 then
    raise exception 'seo_match_content has changed; patch not applied';
  end if;
  v_new := replace(replace(v_new, a1, b1), a2, b2);
  insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('SEO_MATCH_SLUG_LOOKUP', 'function', 'private.seo_match_content',
    'Crawler match pages resolve name-style addresses (fixes Search Console 404s on /matches/<slug>)',
    jsonb_build_object('seo_match_content', v_old), jsonb_build_object('seo_match_content', v_new));
  execute v_new;
end $m$;
