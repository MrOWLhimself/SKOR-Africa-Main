-- SKOR Africa v71.12.1: reliable first-party newsroom view totals.

alter table public.blog_posts
  add column if not exists view_count bigint not null default 0;

create or replace function public.record_newsroom_view(p_post_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count bigint;
begin
  update public.blog_posts
     set view_count = coalesce(view_count, 0) + 1
   where id = p_post_id
     and lower(coalesce(status, '')) = 'published'
  returning view_count into next_count;

  return coalesce(next_count, 0);
end;
$$;

revoke all on function public.record_newsroom_view(uuid) from public;
grant execute on function public.record_newsroom_view(uuid) to anon, authenticated;

create index if not exists idx_page_views_blog_path_created
  on public.page_views (created_at desc)
  where page_path like '/blog/%';
