-- Drafts, stories in review, scheduled and archived stories were readable by anyone through the public API
-- (blog_posts_public_read was `true`). Public reads now see published stories only. Unpublished stories stay
-- readable by newsroom staff and admins (blog_posts_staff_read), by their own author, and by Games media teams
-- for their Games stories. Server-side functions use the service role and are unaffected.
drop policy if exists blog_posts_public_read on public.blog_posts;
create policy blog_posts_public_read on public.blog_posts for select to anon, authenticated
  using (lower(status) = 'published');

drop policy if exists blog_posts_own_read on public.blog_posts;
create policy blog_posts_own_read on public.blog_posts for select to authenticated
  using (created_by = auth.uid() or author_id = auth.uid()::text);

drop policy if exists blog_posts_games_media_read on public.blog_posts;
create policy blog_posts_games_media_read on public.blog_posts for select to authenticated
  using (game_id is not null and private.is_waug_game(game_id) and private.waug_can(game_id, 'media', game_sport_id));
