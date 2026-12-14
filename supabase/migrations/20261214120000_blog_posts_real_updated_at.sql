-- Page views (view_count) and newsroom flags must not change a story's updated_at.
-- updated_at feeds dateModified, article:modified_time and the visible "Updated" line,
-- so it should move only when the story itself is edited.
create or replace function private.blog_posts_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
declare volatile text[] := array['updated_at','view_count','is_trending','featured_rank','is_featured','is_breaking','breaking_until'];
begin
  if (to_jsonb(new) - volatile) is distinct from (to_jsonb(old) - volatile) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;

drop trigger if exists blog_posts_updated_at on public.blog_posts;
create trigger blog_posts_updated_at before update on public.blog_posts
  for each row execute function private.blog_posts_touch_updated_at();
