-- Instagram posts use the SKOR News bite card (1080×1350 JPEG from news-card.php) instead of the raw cover photo.
-- An image chosen for Instagram in the story's share options still wins. Other platforms keep the cover photo
-- (their link previews already use the 1200×630 card).
do $mig$
declare d text; d2 text;
begin
  d := pg_get_functiondef('private.queue_story_social()'::regprocedure);
  d2 := replace(d,
    $a$image:=coalesce(nullif(opt->>'image_url',''),nullif(new.cover_image_url,''),new.cover_image);$a$,
    $a$image:=coalesce(nullif(opt->>'image_url',''),
     case when c.platform='instagram' and new.slug is not null then 'https://skor.africa/news-card.php?slug='||new.slug||'&v='||floor(extract(epoch from coalesce(new.updated_at,now())))::bigint end,
     nullif(new.cover_image_url,''),new.cover_image);$a$);
  if d2 = d then raise exception 'queue_story_social did not match the expected text'; end if;
  execute d2;
end $mig$;
