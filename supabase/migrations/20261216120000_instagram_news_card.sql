-- Instagram posts use a SKOR News bite card (1080×1350 JPEG from news-card.php) instead of the raw cover photo.
-- The card template rotates so the feed looks varied: window, fade, window, story, window, lime (window is the
-- favourite, so it is every other post). The rotation follows how many Instagram jobs have been queued so far.
-- An image chosen for Instagram in the story's share options still wins. Other platforms keep the cover photo
-- (their link previews already use the 1200×630 card).
-- Rollback: execute the old definition stored in audit_logs (INSTAGRAM_NEWS_CARD_ENABLED, old_value->>'queue_story_social').
do $mig$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.queue_story_social()'::regprocedure);
  d2 := replace(d,
    $a$image:=coalesce(nullif(opt->>'image_url',''),nullif(new.cover_image_url,''),new.cover_image);$a$,
    $a$image:=coalesce(nullif(opt->>'image_url',''),
     case when c.platform='instagram' and new.slug is not null then 'https://skor.africa/news-card.php?slug='||new.slug
       ||'&t='||(array['window','fade','window','story','window','lime'])[1+((select count(*) from public.social_publish_jobs j where j.platform='instagram')%6)::int]
       ||'&v='||floor(extract(epoch from coalesce(new.updated_at,now())))::bigint end,
     nullif(new.cover_image_url,''),new.cover_image);$a$);
  if d2 = d then raise exception 'queue_story_social did not match the expected text'; end if;
  execute d2;
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('INSTAGRAM_NEWS_CARD_ENABLED', 'system', 'queue_story_social',
    'Instagram posts use the rotating SKOR News bite card instead of the raw cover photo',
    jsonb_build_object('queue_story_social', d), '{}'::jsonb);
end $mig$;
