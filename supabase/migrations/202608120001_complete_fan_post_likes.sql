alter table public.fan_posts
  add column if not exists liked_by text not null default '';
