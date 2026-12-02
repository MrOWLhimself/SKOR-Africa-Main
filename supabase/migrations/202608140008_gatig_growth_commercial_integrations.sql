-- GATIG growth/commercial integration layer

alter table public.multi_sport_games
  add column if not exists medal_ranking_rule text not null default 'gold_silver_bronze_total',
  add column if not exists medal_rule_status text not null default 'awaiting_confirmation',
  add column if not exists medal_rule_notes text,
  add column if not exists medal_rule_confirmed_at timestamptz,
  add column if not exists medal_rule_confirmed_by uuid;

create table if not exists public.game_sponsors (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null,
  company_name text not null,
  logo_url text,
  tier text not null default 'Partner',
  category text,
  tagline text,
  website_url text,
  accent_color text,
  placement jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_game_sponsors_game on public.game_sponsors(game_id,is_active,display_order);

create table if not exists public.game_sponsor_metrics (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sponsor_id uuid not null references public.game_sponsors(id) on delete cascade,
  event_id uuid references public.game_events(id) on delete set null,
  placement text,
  metric_type text not null default 'impression',
  page_path text,
  value integer not null default 1,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_game_sponsor_metrics on public.game_sponsor_metrics(game_id,sponsor_id,created_at desc);

create table if not exists public.game_newsroom_tasks (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null,
  event_id uuid references public.game_events(id) on delete set null,
  task_type text not null default 'story',
  title text not null,
  brief text,
  due_at timestamptz,
  status text not null default 'planned',
  priority text not null default 'normal',
  assigned_to uuid,
  post_id text references public.blog_posts(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_game_newsroom_tasks_game on public.game_newsroom_tasks(game_id,status,due_at);

create table if not exists public.game_notification_subscribers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  chat_id bigint not null,
  chat_username text,
  sport_id uuid references public.game_sports(id) on delete cascade,
  institution_id uuid references public.game_institutions(id) on delete cascade,
  alert_schedule boolean not null default true,
  alert_results boolean not null default true,
  alert_medals boolean not null default true,
  alert_news boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(game_id,chat_id,sport_id,institution_id)
);
create index if not exists idx_game_notification_subscribers on public.game_notification_subscribers(game_id,chat_id);

create table if not exists public.game_notification_queue (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null,
  institution_id uuid references public.game_institutions(id) on delete set null,
  event_id uuid references public.game_events(id) on delete set null,
  notification_type text not null,
  title text,
  message text not null,
  target_scope text not null default 'all',
  status text not null default 'draft',
  scheduled_for timestamptz,
  sent_at timestamptz,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_game_notification_queue on public.game_notification_queue(game_id,status,scheduled_for);

alter table public.game_predictions
  add column if not exists sponsor_id uuid references public.game_sponsors(id) on delete set null,
  add column if not exists share_count integer not null default 0,
  add column if not exists settled_at timestamptz;

create or replace function public.get_game_medal_table(p_game_id uuid)
returns table (
  rank_position integer,
  game_id uuid,
  institution_id uuid,
  institution_name text,
  short_name text,
  logo_url text,
  gold integer,
  silver integer,
  bronze integer,
  total integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r text;
begin
  select medal_ranking_rule into r from public.multi_sport_games where id = p_game_id;
  if coalesce(r,'gold_silver_bronze_total') = 'total_medals' then
    return query
      select row_number() over(order by t.total desc,t.gold desc,t.silver desc,t.bronze desc,t.institution_name)::int,
             t.game_id,t.institution_id,t.institution_name,t.short_name,t.logo_url,t.gold,t.silver,t.bronze,t.total
      from public.game_medal_table t where t.game_id=p_game_id
      order by t.total desc,t.gold desc,t.silver desc,t.bronze desc,t.institution_name;
  elsif r = 'points' then
    return query
      select row_number() over(order by (t.gold*3+t.silver*2+t.bronze) desc,t.gold desc,t.silver desc,t.bronze desc,t.institution_name)::int,
             t.game_id,t.institution_id,t.institution_name,t.short_name,t.logo_url,t.gold,t.silver,t.bronze,t.total
      from public.game_medal_table t where t.game_id=p_game_id
      order by (t.gold*3+t.silver*2+t.bronze) desc,t.gold desc,t.silver desc,t.bronze desc,t.institution_name;
  else
    return query
      select row_number() over(order by t.gold desc,t.silver desc,t.bronze desc,t.total desc,t.institution_name)::int,
             t.game_id,t.institution_id,t.institution_name,t.short_name,t.logo_url,t.gold,t.silver,t.bronze,t.total
      from public.game_medal_table t where t.game_id=p_game_id
      order by t.gold desc,t.silver desc,t.bronze desc,t.total desc,t.institution_name;
  end if;
end $$;

grant execute on function public.get_game_medal_table(uuid) to anon, authenticated;

create or replace function public.gatig_public_snapshot(p_game_id uuid)
returns jsonb
language sql
stable
security definer
set search_path=public
as $$
  select jsonb_build_object(
    'game',(select to_jsonb(g) from multi_sport_games g where g.id=p_game_id),
    'sports',(select coalesce(jsonb_agg(to_jsonb(s) order by s.display_order),'[]'::jsonb) from game_sports s where s.game_id=p_game_id),
    'institutions',(select coalesce(jsonb_agg(to_jsonb(i) order by i.display_order,i.name),'[]'::jsonb) from game_institutions i where i.game_id=p_game_id and i.status <> 'rejected'),
    'live',(select coalesce(jsonb_agg(to_jsonb(e) order by e.start_time),'[]'::jsonb) from game_events e where e.game_id=p_game_id and lower(coalesce(e.status,''))='live'),
    'upcoming',(select coalesce(jsonb_agg(to_jsonb(e) order by e.event_date,e.start_time),'[]'::jsonb) from (select * from game_events where game_id=p_game_id and lower(coalesce(status,'')) in ('scheduled','upcoming') order by event_date,start_time limit 12) e),
    'recent_results',(select coalesce(jsonb_agg(to_jsonb(e) order by e.event_date desc,e.start_time desc),'[]'::jsonb) from (select * from game_events where game_id=p_game_id and lower(coalesce(status,'')) in ('completed','ended') order by event_date desc,start_time desc limit 12) e),
    'medal_table',(select coalesce(jsonb_agg(to_jsonb(m) order by m.rank_position),'[]'::jsonb) from get_game_medal_table(p_game_id) m),
    'sponsors',(select coalesce(jsonb_agg(to_jsonb(s) order by s.display_order,s.company_name),'[]'::jsonb) from game_sponsors s where s.game_id=p_game_id and s.is_active=true)
  );
$$;
grant execute on function public.gatig_public_snapshot(uuid) to anon, authenticated;

alter table public.game_sponsors enable row level security;
alter table public.game_sponsor_metrics enable row level security;
alter table public.game_newsroom_tasks enable row level security;
alter table public.game_notification_subscribers enable row level security;
alter table public.game_notification_queue enable row level security;

drop policy if exists game_sponsors_public_read on public.game_sponsors;
create policy game_sponsors_public_read on public.game_sponsors for select to public using (is_active or private.can_manage_game(game_id));
drop policy if exists game_sponsors_manager_write on public.game_sponsors;
create policy game_sponsors_manager_write on public.game_sponsors for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_sponsor_metrics_manager on public.game_sponsor_metrics;
create policy game_sponsor_metrics_manager on public.game_sponsor_metrics for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_newsroom_tasks_manager on public.game_newsroom_tasks;
create policy game_newsroom_tasks_manager on public.game_newsroom_tasks for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_notification_subscribers_service on public.game_notification_subscribers;
create policy game_notification_subscribers_service on public.game_notification_subscribers for select to authenticated using (private.can_manage_game(game_id));

drop policy if exists game_notification_queue_manager on public.game_notification_queue;
create policy game_notification_queue_manager on public.game_notification_queue for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));
