-- Instagram news bite card: the editor picks the design per story instead of an automatic rotation.
-- social_post_options.options->'instagram'->>'card' is one of window, fade, story, lime or cover
-- (cover = post the plain cover photo). Missing or unknown values use window.
-- An image URL chosen for Instagram in the share options still wins.
-- Rollback: execute the old definitions stored in audit_logs (INSTAGRAM_CARD_CHOICE, old_value).
do $mig$
declare q text; q2 text; s text; s2 text;
begin
  q := pg_get_functiondef('private.queue_story_social()'::regprocedure);
  q2 := replace(q,
    $a$||'&t='||(array['window','fade','window','story','window','lime'])[1+((select count(*) from public.social_publish_jobs j where j.platform='instagram')%6)::int]$a$,
    $a$||'&t='||case when opt->>'card' in ('window','fade','story','lime') then opt->>'card' else 'window' end$a$);
  q2 := replace(q2,
    $a$case when c.platform='instagram' and new.slug is not null then$a$,
    $a$case when c.platform='instagram' and new.slug is not null and coalesce(opt->>'card','')<>'cover' then$a$);
  if q2 = q or position('opt->>''card''' in q2) = 0 or position('coalesce(opt->>''card'','''')<>''cover''' in q2) = 0
    then raise exception 'queue_story_social did not match the expected text'; end if;
  execute q2;

  s := pg_get_functiondef('public.newsroom_save_social_post(text,jsonb,jsonb)'::regprocedure);
  s2 := replace(s,
    $a$if length(coalesce(o->>'caption',''))>2200 then raise exception 'Caption is too long'; end if;$a$,
    $a$if length(coalesce(o->>'caption',''))>2200 then raise exception 'Caption is too long'; end if;
  if coalesce(o->>'card','window') not in ('window','fade','story','lime','cover') then raise exception 'Unknown card design'; end if;$a$);
  if s2 = s then raise exception 'newsroom_save_social_post did not match the expected text'; end if;
  execute s2;

  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('INSTAGRAM_CARD_CHOICE', 'system', 'queue_story_social,newsroom_save_social_post',
    'Instagram news bite card design is chosen per story (default window) instead of rotating',
    jsonb_build_object('queue_story_social', q, 'newsroom_save_social_post', s), '{}'::jsonb);
end $mig$;
