-- Newsroom stories can carry an official report (report_documents). The story shows the report's cover card
-- with Read and Download; the PDF itself stays in one place (/reports/<slug>) so reads and downloads count there.

alter table public.blog_posts add column if not exists report_id uuid references public.report_documents(id) on delete set null;
create index if not exists blog_posts_report_idx on public.blog_posts (report_id) where report_id is not null;

-- Editors can attach a report from the story editor.
do $$
declare def text; nd text;
begin
  def := pg_get_functiondef('public.newsroom_save_post(text,jsonb)'::regprocedure);
  nd := replace(def, '''player_id'',''club_id'',''match_id'',', '''player_id'',''club_id'',''match_id'',''report_id'',');
  if nd = def then raise exception 'newsroom_save_post: allowed list not found'; end if;
  def := nd;
  nd := replace(def, 'club_id = rec.club_id, match_id = rec.match_id,', 'club_id = rec.club_id, match_id = rec.match_id, report_id = rec.report_id,');
  if nd = def then raise exception 'newsroom_save_post: update list not found'; end if;
  execute nd;
end $$;

-- When a report is first published: link the newsroom story already written about it (a story for the same
-- competition tagged "Technical report", not yet linked), otherwise open a draft for the newsroom desk.
create or replace function private.report_newsroom_story(p_report uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.report_documents; v_story text; v_comp text;
begin
  select * into r from public.report_documents where id = p_report;
  if r.id is null or r.status <> 'published' then return; end if;
  if exists (select 1 from public.blog_posts b where b.report_id = r.id) then return; end if;
  select b.id into v_story from public.blog_posts b
   where b.competition_id = r.competition_id and b.report_id is null
     and exists (select 1 from unnest(coalesce(b.tags, '{}')) t where lower(t) in ('technical report', 'season report', 'official report'))
   order by b.created_at desc limit 1;
  if v_story is not null then
    update public.blog_posts set report_id = r.id where id = v_story;
    return;
  end if;
  select c.name into v_comp from public.competitions c where c.id = r.competition_id;
  insert into public.blog_posts (title, slug, status, excerpt, content, category, newsroom_section, source_type, tags,
                                 competition_id, tournament_id, report_id, created_by, author, author_name, author_slug)
  values (coalesce(v_comp || ': ', '') || r.title, 'draft-' || replace(gen_random_uuid()::text, '-', ''), 'Draft',
          r.summary,
          '<p>' || coalesce(v_comp, 'The organisers') || ' have published the ' || r.title || coalesce(' (' || r.season_label || ')', '') || ' on SKOR Africa.</p>'
            || coalesce('<p>' || replace(r.summary, chr(10), '</p><p>') || '</p>', '')
            || '<p>[Newsroom: write up the key findings before publishing. The full report is attached below this story.]</p>',
          'News', 'News', 'skor_original', array['Technical report', coalesce(v_comp, 'Competition reports')],
          r.competition_id, r.tournament_id, r.id, p_user, 'SKOR Africa Newsroom', 'SKOR Africa Newsroom', 'skor-africa-newsroom');
end $$;
revoke all on function private.report_newsroom_story(uuid, uuid) from public, anon, authenticated;

do $$
declare def text; nd text;
begin
  def := pg_get_functiondef('public.skor_report_save(jsonb)'::regprocedure);
  nd := replace(def, E'  end if;\n  return to_jsonb(r);\nend',
                E'  end if;\n  if r.status = ''published'' then perform private.report_newsroom_story(r.id, auth.uid()); end if;\n  return to_jsonb(r);\nend');
  if nd = def then raise exception 'skor_report_save: return not found'; end if;
  execute nd;
end $$;
