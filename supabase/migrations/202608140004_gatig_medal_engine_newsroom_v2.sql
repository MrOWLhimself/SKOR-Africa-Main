-- GATIG official result/medal verification + SKOR Newsroom 2.0
alter table public.blog_posts
  add column if not exists newsroom_section text,
  add column if not exists source_type text not null default 'skor_original',
  add column if not exists source_name text,
  add column if not exists source_url text,
  add column if not exists is_featured boolean not null default false,
  add column if not exists is_trending boolean not null default false,
  add column if not exists featured_rank integer,
  add column if not exists view_count bigint not null default 0,
  add column if not exists share_count bigint not null default 0,
  add column if not exists game_id uuid references public.multi_sport_games(id) on delete set null;
create index if not exists idx_blog_posts_published_section on public.blog_posts(status, newsroom_section, published_at desc);
create index if not exists idx_blog_posts_featured on public.blog_posts(is_featured, featured_rank, published_at desc);
create index if not exists idx_blog_posts_trending on public.blog_posts(is_trending, view_count desc, published_at desc);
create index if not exists idx_blog_posts_game_id on public.blog_posts(game_id, published_at desc);

create or replace function public.record_newsroom_view(p_post_id text) returns bigint language plpgsql security definer set search_path=public as $$
declare v_count bigint; begin update public.blog_posts set view_count=coalesce(view_count,0)+1 where id=p_post_id and lower(coalesce(status,''))='published' returning view_count into v_count; return coalesce(v_count,0); end; $$;
grant execute on function public.record_newsroom_view(text) to anon, authenticated;

alter table public.game_events add column if not exists verification_status text not null default 'pending', add column if not exists verified_by uuid, add column if not exists verified_at timestamptz, add column if not exists result_source text, add column if not exists result_notes text;
alter table public.game_medals add column if not exists verification_status text not null default 'verified', add column if not exists verified_by uuid, add column if not exists verified_at timestamptz;
create index if not exists idx_game_events_verification on public.game_events(game_id, verification_status, event_date, start_time);
create index if not exists idx_game_medals_verified on public.game_medals(game_id, verification_status, medal);
create unique index if not exists uq_game_medal_event_medal_institution on public.game_medals(event_id, medal, institution_id) where event_id is not null;

create or replace function public.confirm_game_event_result(p_event_id uuid,p_home_score numeric default null,p_away_score numeric default null,p_result_text text default null,p_winner_institution_id uuid default null,p_result_source text default 'official',p_result_notes text default null,p_medals jsonb default '[]'::jsonb) returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_event public.game_events%rowtype; v_medal jsonb; v_medal_count integer:=0; begin
 select * into v_event from public.game_events where id=p_event_id for update; if not found then raise exception 'Game event not found'; end if; if not private.can_manage_game(v_event.game_id) then raise exception 'Games management access required'; end if;
 update public.game_events set home_score=coalesce(p_home_score,home_score),away_score=coalesce(p_away_score,away_score),result_text=coalesce(p_result_text,result_text),winner_institution_id=coalesce(p_winner_institution_id,winner_institution_id),status='completed',verification_status='verified',verified_by=auth.uid(),verified_at=now(),result_source=p_result_source,result_notes=p_result_notes,updated_at=now() where id=p_event_id;
 if jsonb_typeof(p_medals)='array' then delete from public.game_medals where event_id=p_event_id; for v_medal in select * from jsonb_array_elements(p_medals) loop if lower(coalesce(v_medal->>'medal','')) in ('gold','silver','bronze') and nullif(v_medal->>'institution_id','') is not null then insert into public.game_medals(game_id,sport_id,institution_id,event_id,medal,category,athlete_name,team_name,awarded_at,verification_status,verified_by,verified_at) values(v_event.game_id,v_event.sport_id,(v_medal->>'institution_id')::uuid,p_event_id,lower(v_medal->>'medal'),coalesce(v_medal->>'category',v_event.category),nullif(v_medal->>'athlete_name',''),nullif(v_medal->>'team_name',''),now(),'verified',auth.uid(),now()); v_medal_count:=v_medal_count+1; end if; end loop; end if;
 return jsonb_build_object('success',true,'event_id',p_event_id,'medals_recorded',v_medal_count); end; $$;
grant execute on function public.confirm_game_event_result(uuid,numeric,numeric,text,uuid,text,text,jsonb) to authenticated;
