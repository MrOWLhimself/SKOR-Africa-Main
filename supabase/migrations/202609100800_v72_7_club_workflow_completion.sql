-- V72.7 workflow completion: analysis submission and club newsroom review.

create or replace function public.submit_club_analysis(p_club_id text, p_analysis_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  out_row jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.v727_has_club_access(p_club_id, 'analysis.manage') then
    raise exception 'Permission denied for this club action';
  end if;
  if not private.v727_plan_allows(p_club_id, 'analysis') then
    raise exception 'This feature requires Club Pro';
  end if;

  update public.club_match_analyses
  set submission_status = 'submitted', submitted_at = now(), updated_at = now()
  where id = p_analysis_id and club_id = p_club_id
  returning to_jsonb(club_match_analyses) into out_row;

  if out_row is null then raise exception 'Analysis report not found'; end if;
  return out_row;
end;
$$;

create or replace function public.get_club_newsroom_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.current_user_is_admin() then
    raise exception 'Newsroom administration access required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'title', b.title,
        'excerpt', b.excerpt,
        'content', b.content,
        'cover_image_url', b.cover_image_url,
        'category', b.category,
        'status', b.status,
        'club_submission_status', b.club_submission_status,
        'club_submitted_at', b.club_submitted_at,
        'club_submission_note', b.club_submission_note,
        'club_id', b.club_id,
        'club_name', c.name,
        'club_slug', c.slug,
        'created_at', b.created_at
      ) order by b.club_submitted_at desc nulls last
    )
    from public.blog_posts b
    left join public.clubs c on c.id = b.club_id
    where b.club_submission_status in ('submitted', 'changes_requested')
  ), '[]'::jsonb);
end;
$$;

create or replace function public.review_club_news_submission(
  p_post_id text,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  out_row jsonb;
begin
  if auth.uid() is null or not private.current_user_is_admin() then
    raise exception 'Newsroom administration access required';
  end if;
  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'Invalid newsroom decision';
  end if;

  update public.blog_posts
  set club_submission_status = p_decision,
      club_submission_note = nullif(trim(p_note), ''),
      newsroom_reviewed_by = auth.uid(),
      newsroom_reviewed_at = now(),
      status = case when p_decision = 'approved' then 'Published' else 'Draft' end,
      published_at = case when p_decision = 'approved' then coalesce(published_at, now()) else null end,
      updated_at = now()
  where id = p_post_id and club_submission_status is not null
  returning to_jsonb(blog_posts) into out_row;

  if out_row is null then raise exception 'Club submission not found'; end if;
  return out_row;
end;
$$;

revoke all on function public.submit_club_analysis(text, uuid) from public, anon;
revoke all on function public.get_club_newsroom_queue() from public, anon;
revoke all on function public.review_club_news_submission(text, text, text) from public, anon;
grant execute on function public.submit_club_analysis(text, uuid) to authenticated;
grant execute on function public.get_club_newsroom_queue() to authenticated;
grant execute on function public.review_club_news_submission(text, text, text) to authenticated;
