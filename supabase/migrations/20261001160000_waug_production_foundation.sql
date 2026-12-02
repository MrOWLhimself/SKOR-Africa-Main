-- WAUG uses the existing Games model. Existing editions keep their policies and workflows.
alter table public.game_institutions add column if not exists country_name text;
alter table public.game_events add column if not exists result_revision integer not null default 0;
alter table public.game_events add column if not exists submitted_at timestamptz;
alter table public.game_events add column if not exists submitted_by uuid;
alter table public.game_events add column if not exists published_at timestamptz;
alter table public.game_events add column if not exists published_by uuid;

create table public.game_event_participants (
 id uuid primary key default gen_random_uuid(),
 game_id uuid not null references public.multi_sport_games(id) on delete cascade,
 event_id uuid not null references public.game_events(id) on delete cascade,
 institution_id uuid not null references public.game_institutions(id),
 athlete_id uuid references public.game_athletes(id),
 bib_number text, lane integer check(lane>0), role text,
 created_at timestamptz not null default now()
);
create unique index game_event_participant_athlete_uq on public.game_event_participants(event_id,athlete_id) where athlete_id is not null;
create unique index game_event_participant_team_uq on public.game_event_participants(event_id,institution_id) where athlete_id is null;
create index game_event_participants_game_event on public.game_event_participants(game_id,event_id);
create table public.games_operations_audit (
 id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
 entity_type text not null, entity_id uuid, action text not null, actor_id uuid,
 before_value jsonb, after_value jsonb, reason text, created_at timestamptz not null default now()
);
create index games_operations_audit_game_time on public.games_operations_audit(game_id,created_at desc);
create table public.games_import_jobs (
 id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
 entity_type text not null, file_name text, rows jsonb not null, validation jsonb not null default '[]',
 status text not null default 'preview' check(status in ('preview','invalid','committed')),
 created_by uuid not null, created_at timestamptz not null default now(), committed_at timestamptz
);
alter table public.game_event_participants enable row level security;
alter table public.games_operations_audit enable row level security;
alter table public.games_import_jobs enable row level security;
revoke all on public.game_event_participants,public.games_operations_audit,public.games_import_jobs from anon,authenticated;

create function private.is_waug_game(p_game uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.multi_sport_games where id=p_game and slug='waug-2026');
$$;
create function private.waug_can(p_game uuid,p_action text,p_sport uuid default null) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_waug_game(p_game) and (
 private.current_user_is_admin() or exists(select 1 from public.multi_sport_games where id=p_game and owner_user_id=auth.uid()) or
 exists(select 1 from public.game_staff s where s.game_id=p_game and s.user_id=auth.uid() and s.status='active'
 and (s.sport_id is null or (p_sport is not null and s.sport_id=p_sport))
 and (s.role in ('waug_admin','competition_admin') or
 (p_action='view' and s.role in ('sport_admin','results_officer','verifier','editor','observer')) or
 (p_action in ('setup','result','operate') and s.role='sport_admin') or
 (p_action in ('result','operate') and s.role='results_officer') or
 (p_action='verify' and s.role='verifier') or (p_action='media' and s.role='editor'))));
$$;
revoke all on function private.is_waug_game(uuid),private.waug_can(uuid,text,uuid) from public;
grant execute on function private.is_waug_game(uuid),private.waug_can(uuid,text,uuid) to anon,authenticated;

-- WAUG raw tables are operational data. Public reads use explicitly redacted RPCs.
do $$ declare t text; begin
 for t in select table_name from information_schema.columns where table_schema='public' and column_name='game_id' and table_name like 'game_%' and exists(select 1 from pg_tables where schemaname='public' and tablename=table_name) loop
  execute format('create policy waug_raw_read_boundary on public.%I as restrictive for select using (not private.is_waug_game(game_id) or private.waug_can(game_id,''setup''))',t);
  execute format('create policy waug_insert_boundary on public.%I as restrictive for insert with check (not private.is_waug_game(game_id))',t);
  execute format('create policy waug_update_boundary on public.%I as restrictive for update using (not private.is_waug_game(game_id)) with check (not private.is_waug_game(game_id))',t);
  execute format('create policy waug_delete_boundary on public.%I as restrictive for delete using (not private.is_waug_game(game_id))',t);
 end loop;
end $$;

create function private.waug_write_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb; g uuid; k text; v uuid; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end; g:=(j->>'game_id')::uuid;
 if not private.is_waug_game(g) then
  if tg_op='UPDATE' and private.is_waug_game(old.game_id) then raise exception 'Games identity cannot be reassigned'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
 end if;
 if coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Use the WAUG operations workflow'; end if;
 if tg_op='DELETE' then return old; end if;
 if tg_op='UPDATE' and new.game_id<>old.game_id then raise exception 'Games identity cannot be reassigned'; end if;
 foreach k in array array['sport_id','venue_id','institution_id','home_institution_id','away_institution_id','winner_institution_id','athlete_id','home_athlete_id','away_athlete_id','winner_athlete_id','event_id','group_id','next_event_id'] loop
  v:=nullif(j->>k,'')::uuid; if v is null then continue; end if;
  if k='sport_id' then if not exists(select 1 from public.game_sports where id=v and game_id=g) then raise exception 'Sport belongs to another Games'; end if;
  elsif k='venue_id' then if not exists(select 1 from public.game_venues where id=v and game_id=g) then raise exception 'Venue belongs to another Games'; end if;
  elsif k like '%institution_id' then if not exists(select 1 from public.game_institutions where id=v and game_id=g) then raise exception 'Institution belongs to another Games'; end if;
  elsif k like '%athlete_id' then if not exists(select 1 from public.game_athletes where id=v and game_id=g and (j->>'institution_id' is null or institution_id=(j->>'institution_id')::uuid)) then raise exception 'Athlete/institution mismatch'; end if;
  elsif k in ('event_id','next_event_id') then if not exists(select 1 from public.game_events where id=v and game_id=g and (j->>'sport_id' is null or sport_id=(j->>'sport_id')::uuid)) then raise exception 'Event belongs to another Games or sport'; end if;
  elsif k='group_id' then if not exists(select 1 from public.game_groups where id=v and game_id=g and sport_id=(j->>'sport_id')::uuid) then raise exception 'Group belongs to another sport'; end if;
  end if;
 end loop;
 if tg_table_name='game_athletes' then
  if new.institution_id is null then raise exception 'Athlete institution is required'; end if;
  if exists(select 1 from public.game_athletes a where a.game_id=g and a.id<>new.id and (a.sport_person_id=new.sport_person_id or (a.institution_id=new.institution_id and lower(trim(a.full_name))=lower(trim(new.full_name))))) then raise exception 'Possible duplicate athlete. Resolve the existing identity first'; end if;
 elsif tg_table_name='game_events' then
  if new.status not in ('scheduled','upcoming','live','delayed','postponed','suspended','completed','cancelled') then raise exception 'Invalid event state'; end if;
  if new.verification_status not in ('draft','submitted','verified','official','corrected','under_review') then raise exception 'Invalid result state'; end if;
  if new.home_institution_id is not null and new.home_institution_id=new.away_institution_id then raise exception 'A team cannot play itself'; end if;
  if new.event_date is not null and not exists(select 1 from public.multi_sport_games where id=g and new.event_date between start_date and end_date) then raise exception 'Date is outside the Games'; end if;
  if new.next_event_id=new.id then raise exception 'Bracket cannot progress to itself'; end if;
  if new.next_event_id is not null and exists(with recursive chain as (select id,next_event_id from public.game_events where id=new.next_event_id union select e.id,e.next_event_id from public.game_events e join chain c on e.id=c.next_event_id) select 1 from chain where id=new.id) then raise exception 'Bracket cycle detected'; end if;
 end if;
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['game_events','game_institutions','game_athletes','game_sports','game_venues','game_medals','game_staff','game_event_participants','game_groups','game_group_members','game_group_standings','game_athlete_sport_entries','game_institution_sport_entries','game_event_units','game_event_sets'] loop
 execute format('create trigger zz_waug_write_guard before insert or update or delete on public.%I for each row execute function private.waug_write_guard()',t);
 end loop;
end $$;
revoke all on function private.waug_write_guard() from public;

create function private.waug_audit(p_game uuid,p_type text,p_id uuid,p_action text,p_before jsonb,p_after jsonb,p_reason text default null) returns void language sql security definer set search_path='' as $$
 insert into public.games_operations_audit(game_id,entity_type,entity_id,action,actor_id,before_value,after_value,reason) values(p_game,p_type,p_id,p_action,auth.uid(),p_before,p_after,p_reason);
$$;
revoke all on function private.waug_audit(uuid,text,uuid,text,jsonb,jsonb,text) from public;

-- Only the authorised edition facts are seeded. No participating institutions or programme is assumed.
insert into public.multi_sport_games(slug,name,short_name,edition,theme,start_date,end_date,city,state,country,country_code,primary_venue,organizer_name,presenter_name,timezone,status,is_public,logo_url,accent_color,secondary_color,medal_ranking_rule,medal_rule_status,description,brand_config)
values('waug-2026','15th West African University Games','WAUG 2026','15th','Building the digital memory of West African university sport','2026-10-02','2026-10-12','Ile-Ife','Osun State','Nigeria','NG','Obafemi Awolowo University','West African University Games','Obafemi Awolowo University','Africa/Lagos','upcoming',true,'/assets/waug2026/logo.png','#071A3B','#E6B63C','gold_silver_bronze_total','awaiting_confirmation','WAUG 2026 Games programme, verified results and permanent sporting records.',jsonb_build_object('mode','production','result_workflow','draft_submitted_verified_official_published','official_website_url',null,'partner_attribution',null))
on conflict(slug) do nothing;

create function public.waug_admin_access_v1() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g uuid; begin select id into g from public.multi_sport_games where slug='waug-2026';
 return jsonb_build_object('game_id',g,'admin',private.waug_can(g,'admin'),'setup',private.waug_can(g,'setup'),'roles',coalesce((select jsonb_agg(jsonb_build_object('role',role,'sport_id',sport_id)) from public.game_staff where game_id=g and user_id=auth.uid() and status='active'),'[]'::jsonb)); end $$;
revoke all on function public.waug_admin_access_v1() from public,anon;
grant execute on function public.waug_admin_access_v1() to authenticated;

create function public.waug_save_record_v1(p_entity text,p_data jsonb,p_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare g uuid; s uuid; oldrow jsonb; newrow jsonb; r uuid; tab text; allowed text[]; payload jsonb; cols text; vals text; upd text; action text:='setup'; begin
 select id into g from public.multi_sport_games where slug='waug-2026'; s:=nullif(p_data->>'sport_id','')::uuid;
 tab:=case p_entity when 'institutions' then 'game_institutions' when 'athletes' then 'game_athletes' when 'sports' then 'game_sports' when 'venues' then 'game_venues' when 'events' then 'game_events' when 'entries' then 'game_event_participants' when 'teams' then 'game_institution_sport_entries' when 'rosters' then 'game_athlete_sport_entries' when 'groups' then 'game_groups' when 'group_members' then 'game_group_members' when 'operators' then 'game_staff' else null end;
 if tab is null then raise exception 'Unsupported record type'; end if;
 if p_id is not null then execute format('select to_jsonb(t) from public.%I t where id=$1 and game_id=$2 for update',tab) into oldrow using p_id,g; if oldrow is null then raise exception 'Record not found'; end if; s:=coalesce(s,(oldrow->>'sport_id')::uuid); end if;
 if p_entity='sports' then s:=p_id; end if;
 if p_entity='operators' then action:='admin'; end if;
 if not private.waug_can(g,action,s) then raise exception 'Permission denied for this record or sport'; end if;
 allowed:=case p_entity
 when 'institutions' then array['name','short_name','country_name','logo_url','status','registration_status','registration_slug','sport_organization_id']
 when 'athletes' then array['full_name','institution_id','sport_person_id','gender','photo_url','registration_status']
 when 'sports' then array['name','slug','engine_type','participant_mode','scoring_mode','rules','status','best_of_default','platform_sport_id']
 when 'venues' then array['name','city','status','address']
 when 'events' then array['sport_id','title','event_type','category','gender','stage','event_date','start_time','venue_id','venue_area','home_institution_id','away_institution_id','home_athlete_id','away_athlete_id','home_name','away_name','is_medal_event','medal_mode','group_id','next_event_id','next_slot','best_of','scoring_mode']
 when 'entries' then array['event_id','institution_id','athlete_id','bib_number','lane','role']
 when 'teams' then array['sport_id','institution_id','team_name','male_entry','female_entry','mixed_entry','status']
 when 'rosters' then array['sport_id','institution_id','athlete_id','bib_number','weight_class','event_category','position_role','status']
 when 'groups' then array['sport_id','name','qualification_slots','stage','status']
 when 'group_members' then array['sport_id','group_id','institution_id','athlete_id','seed']
 when 'operators' then array['user_id','sport_id','role','status'] end;
 if exists(select 1 from jsonb_object_keys(p_data) k where k<>all(allowed)) then raise exception 'Unsupported field in record'; end if;
 if p_entity='events' and oldrow->>'verification_status' in ('submitted','verified','official','under_review') then raise exception 'Open a correction before changing a submitted or official event'; end if;
 if p_entity='operators' and p_data->>'role' not in ('waug_admin','competition_admin','sport_admin','results_officer','verifier','editor','observer') then raise exception 'Invalid operator role'; end if;
 if p_entity in ('institutions','sports','venues') and p_id is null and nullif(trim(p_data->>'name'),'') is null then raise exception 'Name is required'; end if;
 if p_entity='institutions' and nullif(trim(p_data->>'country_name'),'') is null then raise exception 'Institution country is required'; end if;
 if p_entity='athletes' and nullif(trim(p_data->>'full_name'),'') is null then raise exception 'Athlete name is required'; end if;
 if p_entity='events' and (s is null or nullif(trim(p_data->>'title'),'') is null) then raise exception 'Sport and event title are required'; end if;
 payload:=p_data||jsonb_build_object('game_id',g);
 if p_id is null then
  if p_entity='events' then payload:=payload||jsonb_build_object('status','scheduled','verification_status','draft'); end if;
  if p_entity='athletes' then payload:=jsonb_build_object('registration_status','pending')||payload; end if;
 end if;
 perform set_config('skor.waug_operation','enabled',true);
 select string_agg(format('%I',key),','),string_agg(format('x.%I',key),','),string_agg(format('%I=x.%I',key,key),',') into cols,vals,upd from jsonb_object_keys(payload) key;
 if p_id is null then execute format('insert into public.%I(%s) select %s from jsonb_populate_record(null::public.%I,$1) x returning id',tab,cols,vals,tab) into r using payload;
 else execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) x where t.id=$2 and t.game_id=$3 returning t.id',tab,upd,tab) into r using payload,p_id,g; end if;
 execute format('select to_jsonb(t) from public.%I t where id=$1',tab) into newrow using r;
 perform private.waug_audit(g,p_entity,r,case when p_id is null then 'create' else 'update' end,oldrow,newrow,null);
 perform set_config('skor.waug_operation','',true);
 return r;
end $$;
revoke all on function public.waug_save_record_v1(text,jsonb,uuid) from public,anon;
grant execute on function public.waug_save_record_v1(text,jsonb,uuid) to authenticated;
