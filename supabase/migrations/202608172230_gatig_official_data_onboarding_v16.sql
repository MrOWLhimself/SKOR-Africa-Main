-- SKOR Africa V16
-- GATIG Official Data Onboarding + Competition Analytics Sponsor Reporting

create table if not exists public.game_official_data_batches (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  dataset_type text not null check (dataset_type in ('institutions','athletes','sport_entries','venues','officials','programme')),
  source_name text,
  source_authority text,
  version_label text,
  file_name text,
  status text not null default 'draft' check (status in ('draft','validated','approved','applied','rejected')),
  total_rows integer not null default 0,
  valid_rows integer not null default 0,
  invalid_rows integer not null default 0,
  validation_summary jsonb not null default '{}'::jsonb,
  approved_by uuid,
  approved_at timestamptz,
  applied_by uuid,
  applied_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_official_data_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.game_official_data_batches(id) on delete cascade,
  row_number integer not null,
  raw_data jsonb not null default '{}'::jsonb,
  normalized_data jsonb not null default '{}'::jsonb,
  validation_status text not null default 'pending' check (validation_status in ('pending','valid','invalid','applied')),
  validation_errors jsonb not null default '[]'::jsonb,
  applied_entity_type text,
  applied_entity_id text,
  created_at timestamptz not null default now(),
  unique(batch_id,row_number)
);

create index if not exists idx_game_official_batches_game on public.game_official_data_batches(game_id,created_at desc);
create index if not exists idx_game_official_rows_batch on public.game_official_data_rows(batch_id,row_number);

alter table public.game_official_data_batches enable row level security;
alter table public.game_official_data_rows enable row level security;

drop policy if exists game_official_batches_manage on public.game_official_data_batches;
create policy game_official_batches_manage on public.game_official_data_batches for all to authenticated
using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_official_rows_manage on public.game_official_data_rows;
create policy game_official_rows_manage on public.game_official_data_rows for all to authenticated
using (exists(select 1 from public.game_official_data_batches b where b.id=batch_id and private.can_manage_game(b.game_id)))
with check (exists(select 1 from public.game_official_data_batches b where b.id=batch_id and private.can_manage_game(b.game_id)));

create or replace function public.create_gatig_official_data_batch(
  p_game_id uuid,
  p_dataset_type text,
  p_rows jsonb,
  p_source_name text default null,
  p_source_authority text default null,
  p_version_label text default null,
  p_file_name text default null
) returns uuid
language plpgsql security definer set search_path=public,private as $$
declare v_batch uuid; v_row jsonb; v_i int:=0;
begin
  if not private.can_manage_game(p_game_id) then raise exception 'Games management access required'; end if;
  if p_dataset_type not in ('institutions','athletes','sport_entries','venues','officials','programme') then raise exception 'Unsupported dataset type'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a JSON array'; end if;
  insert into public.game_official_data_batches(game_id,dataset_type,source_name,source_authority,version_label,file_name,total_rows)
  values(p_game_id,p_dataset_type,p_source_name,p_source_authority,p_version_label,p_file_name,jsonb_array_length(p_rows)) returning id into v_batch;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i:=v_i+1;
    insert into public.game_official_data_rows(batch_id,row_number,raw_data,normalized_data)
    values(v_batch,v_i,v_row,v_row);
  end loop;
  return v_batch;
end $$;

create or replace function public.validate_gatig_official_data_batch(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare b public.game_official_data_batches%rowtype; r record; errs jsonb; valid_count int:=0; invalid_count int:=0; norm jsonb; inst uuid; sport uuid;
begin
  select * into b from public.game_official_data_batches where id=p_batch_id;
  if b.id is null then raise exception 'Batch not found'; end if;
  if not private.can_manage_game(b.game_id) then raise exception 'Games management access required'; end if;

  for r in select * from public.game_official_data_rows where batch_id=p_batch_id order by row_number loop
    errs:='[]'::jsonb; norm:=r.raw_data;
    if b.dataset_type='institutions' then
      if nullif(trim(coalesce(r.raw_data->>'name','')),'') is null then errs:=errs||jsonb_build_array('name is required'); end if;
    elsif b.dataset_type='athletes' then
      if nullif(trim(coalesce(r.raw_data->>'full_name','')),'') is null then errs:=errs||jsonb_build_array('full_name is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'institution','')),'') is null and nullif(trim(coalesce(r.raw_data->>'institution_id','')),'') is null then errs:=errs||jsonb_build_array('institution or institution_id is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'matric_number','')),'') is null and nullif(trim(coalesce(r.raw_data->>'student_id','')),'') is null then errs:=errs||jsonb_build_array('matric_number or student_id is required for safe identity'); end if;
      inst:=null;
      begin inst:=nullif(r.raw_data->>'institution_id','')::uuid; exception when others then inst:=null; end;
      if inst is null and nullif(trim(coalesce(r.raw_data->>'institution','')),'') is not null then
        select id into inst from public.game_institutions where game_id=b.game_id and (lower(name)=lower(trim(r.raw_data->>'institution')) or lower(coalesce(short_name,''))=lower(trim(r.raw_data->>'institution'))) limit 1;
      end if;
      if inst is null then errs:=errs||jsonb_build_array('institution could not be resolved'); else norm:=norm||jsonb_build_object('resolved_institution_id',inst); end if;
    elsif b.dataset_type='sport_entries' then
      if nullif(trim(coalesce(r.raw_data->>'institution','')),'') is null then errs:=errs||jsonb_build_array('institution is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'sport_slug','')),'') is null then errs:=errs||jsonb_build_array('sport_slug is required'); end if;
      select id into inst from public.game_institutions where game_id=b.game_id and (lower(name)=lower(trim(r.raw_data->>'institution')) or lower(coalesce(short_name,''))=lower(trim(r.raw_data->>'institution'))) limit 1;
      select id into sport from public.game_sports where game_id=b.game_id and lower(slug)=lower(trim(r.raw_data->>'sport_slug')) limit 1;
      if inst is null then errs:=errs||jsonb_build_array('institution could not be resolved'); else norm:=norm||jsonb_build_object('resolved_institution_id',inst); end if;
      if sport is null then errs:=errs||jsonb_build_array('sport could not be resolved'); else norm:=norm||jsonb_build_object('resolved_sport_id',sport); end if;
    elsif b.dataset_type='venues' then
      if nullif(trim(coalesce(r.raw_data->>'name','')),'') is null then errs:=errs||jsonb_build_array('name is required'); end if;
    elsif b.dataset_type='officials' then
      if nullif(trim(coalesce(r.raw_data->>'full_name','')),'') is null then errs:=errs||jsonb_build_array('full_name is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'role','')),'') is null then errs:=errs||jsonb_build_array('role is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'sport_slug','')),'') is null then errs:=errs||jsonb_build_array('sport_slug is required'); end if;
      select id into sport from public.game_sports where game_id=b.game_id and lower(slug)=lower(trim(r.raw_data->>'sport_slug')) limit 1;
      if sport is null then errs:=errs||jsonb_build_array('sport could not be resolved'); else norm:=norm||jsonb_build_object('resolved_sport_id',sport); end if;
    elsif b.dataset_type='programme' then
      if nullif(trim(coalesce(r.raw_data->>'sport_slug','')),'') is null then errs:=errs||jsonb_build_array('sport_slug is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'title','')),'') is null then errs:=errs||jsonb_build_array('title is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'event_date','')),'') is null then errs:=errs||jsonb_build_array('event_date is required'); end if;
      if nullif(trim(coalesce(r.raw_data->>'start_time','')),'') is null then errs:=errs||jsonb_build_array('start_time is required'); end if;
      select id into sport from public.game_sports where game_id=b.game_id and lower(slug)=lower(trim(r.raw_data->>'sport_slug')) limit 1;
      if sport is null then errs:=errs||jsonb_build_array('sport could not be resolved'); else norm:=norm||jsonb_build_object('resolved_sport_id',sport); end if;
      inst:=null;
      if nullif(trim(coalesce(r.raw_data->>'venue','')),'') is not null then
        select id into inst from public.game_venues where game_id=b.game_id and lower(name)=lower(trim(r.raw_data->>'venue')) limit 1;
        if inst is null then errs:=errs||jsonb_build_array('venue could not be resolved'); else norm:=norm||jsonb_build_object('resolved_venue_id',inst); end if;
      end if;
    end if;

    if jsonb_array_length(errs)=0 then
      valid_count:=valid_count+1;
      update public.game_official_data_rows set validation_status='valid',validation_errors='[]'::jsonb,normalized_data=norm where id=r.id;
    else
      invalid_count:=invalid_count+1;
      update public.game_official_data_rows set validation_status='invalid',validation_errors=errs,normalized_data=norm where id=r.id;
    end if;
  end loop;

  update public.game_official_data_batches set status=case when invalid_count=0 then 'validated' else 'draft' end,valid_rows=valid_count,invalid_rows=invalid_count,
    validation_summary=jsonb_build_object('valid',valid_count,'invalid',invalid_count,'validated_at',now()),updated_at=now() where id=p_batch_id;
  return jsonb_build_object('batch_id',p_batch_id,'valid',valid_count,'invalid',invalid_count,'ready_to_approve',invalid_count=0);
end $$;

create or replace function public.approve_gatig_official_data_batch(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare b public.game_official_data_batches%rowtype;
begin
 select * into b from public.game_official_data_batches where id=p_batch_id;
 if b.id is null then raise exception 'Batch not found'; end if;
 if not private.can_manage_game(b.game_id) then raise exception 'Games management access required'; end if;
 if b.status<>'validated' or b.invalid_rows>0 then raise exception 'Batch must be fully validated before approval'; end if;
 update public.game_official_data_batches set status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() where id=p_batch_id;
 return jsonb_build_object('success',true,'batch_id',p_batch_id,'status','approved');
end $$;

create or replace function public.apply_gatig_official_data_batch(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare b public.game_official_data_batches%rowtype; r record; entity_id text; inst uuid; sport uuid; venue uuid; applied int:=0;
begin
 select * into b from public.game_official_data_batches where id=p_batch_id for update;
 if b.id is null then raise exception 'Batch not found'; end if;
 if not private.can_manage_game(b.game_id) then raise exception 'Games management access required'; end if;
 if b.status<>'approved' then raise exception 'Batch must be approved before applying'; end if;

 for r in select * from public.game_official_data_rows where batch_id=p_batch_id and validation_status='valid' order by row_number loop
   entity_id:=null;
   if b.dataset_type='institutions' then
     select id into inst from public.game_institutions where game_id=b.game_id and lower(name)=lower(trim(r.normalized_data->>'name')) limit 1;
     if inst is null then
       insert into public.game_institutions(game_id,name,short_name,city,state,delegation_head,contact_email,contact_phone,status,registration_status,accreditation_status,institution_type,website_url)
       values(b.game_id,trim(r.normalized_data->>'name'),nullif(trim(r.normalized_data->>'short_name'),''),nullif(trim(r.normalized_data->>'city'),''),nullif(trim(r.normalized_data->>'state'),''),nullif(trim(r.normalized_data->>'delegation_head'),''),nullif(trim(r.normalized_data->>'contact_email'),''),nullif(trim(r.normalized_data->>'contact_phone'),''),'active','submitted','pending',coalesce(nullif(trim(r.normalized_data->>'institution_type'),''),'tertiary'),nullif(trim(r.normalized_data->>'website_url'),'')) returning id into inst;
     end if; entity_id:=inst::text;
   elsif b.dataset_type='venues' then
     select id into venue from public.game_venues where game_id=b.game_id and lower(name)=lower(trim(r.normalized_data->>'name')) limit 1;
     if venue is null then insert into public.game_venues(game_id,name,address,city,capacity,status) values(b.game_id,trim(r.normalized_data->>'name'),nullif(trim(r.normalized_data->>'address'),''),coalesce(nullif(trim(r.normalized_data->>'city'),''),'Abeokuta'),nullif(r.normalized_data->>'capacity','')::integer,'active') returning id into venue; end if; entity_id:=venue::text;
   elsif b.dataset_type='athletes' then
     inst:=(r.normalized_data->>'resolved_institution_id')::uuid;
     select id::text into entity_id from public.game_athletes where game_id=b.game_id and institution_id=inst and ((nullif(trim(r.normalized_data->>'matric_number'),'') is not null and matric_number=trim(r.normalized_data->>'matric_number')) or (nullif(trim(r.normalized_data->>'student_id'),'') is not null and student_id=trim(r.normalized_data->>'student_id'))) limit 1;
     if entity_id is null then
       insert into public.game_athletes(game_id,institution_id,full_name,matric_number,student_id,gender,date_of_birth,phone,email,faculty,department,level,medical_clearance_status,eligibility_status,registration_status,accreditation_status)
       values(b.game_id,inst,trim(r.normalized_data->>'full_name'),nullif(trim(r.normalized_data->>'matric_number'),''),nullif(trim(r.normalized_data->>'student_id'),''),nullif(trim(r.normalized_data->>'gender'),''),nullif(r.normalized_data->>'date_of_birth','')::date,nullif(trim(r.normalized_data->>'phone'),''),nullif(trim(r.normalized_data->>'email'),''),nullif(trim(r.normalized_data->>'faculty'),''),nullif(trim(r.normalized_data->>'department'),''),nullif(trim(r.normalized_data->>'level'),''),'pending','pending','submitted','pending') returning id::text into entity_id;
     end if;
   elsif b.dataset_type='sport_entries' then
     inst:=(r.normalized_data->>'resolved_institution_id')::uuid; sport:=(r.normalized_data->>'resolved_sport_id')::uuid;
     select id::text into entity_id from public.game_institution_sport_entries where game_id=b.game_id and institution_id=inst and sport_id=sport limit 1;
     if entity_id is null then insert into public.game_institution_sport_entries(game_id,institution_id,sport_id,status,male_entry,female_entry,mixed_entry,team_name,delegation_size,notes) values(b.game_id,inst,sport,'submitted',coalesce((r.normalized_data->>'male_entry')::boolean,false),coalesce((r.normalized_data->>'female_entry')::boolean,false),coalesce((r.normalized_data->>'mixed_entry')::boolean,false),nullif(trim(r.normalized_data->>'team_name'),''),coalesce(nullif(r.normalized_data->>'delegation_size','')::integer,0),nullif(trim(r.normalized_data->>'notes'),'')) returning id::text into entity_id; end if;
   elsif b.dataset_type='officials' then
     sport:=(r.normalized_data->>'resolved_sport_id')::uuid;
     select id::text into entity_id from public.game_technical_officials where game_id=b.game_id and sport_id=sport and lower(full_name)=lower(trim(r.normalized_data->>'full_name')) and lower(role)=lower(trim(r.normalized_data->>'role')) limit 1;
     if entity_id is null then insert into public.game_technical_officials(game_id,sport_id,full_name,phone,email,role,association,license_no,status,availability_notes,created_by) values(b.game_id,sport,trim(r.normalized_data->>'full_name'),nullif(trim(r.normalized_data->>'phone'),''),nullif(trim(r.normalized_data->>'email'),''),trim(r.normalized_data->>'role'),nullif(trim(r.normalized_data->>'association'),''),nullif(trim(r.normalized_data->>'license_no'),''),'active',nullif(trim(r.normalized_data->>'availability_notes'),''),auth.uid()) returning id::text into entity_id; end if;
   elsif b.dataset_type='programme' then
     sport:=(r.normalized_data->>'resolved_sport_id')::uuid; venue:=nullif(r.normalized_data->>'resolved_venue_id','')::uuid;
     select id::text into entity_id from public.game_events where game_id=b.game_id and sport_id=sport and event_date=(r.normalized_data->>'event_date')::date and start_time=trim(r.normalized_data->>'start_time') and lower(title)=lower(trim(r.normalized_data->>'title')) limit 1;
     if entity_id is null then insert into public.game_events(game_id,sport_id,venue_id,event_date,start_time,end_time,title,stage,category,gender,event_type,status,home_name,away_name,is_medal_event,schedule_source,verification_status,operational_status) values(b.game_id,sport,venue,(r.normalized_data->>'event_date')::date,trim(r.normalized_data->>'start_time'),nullif(trim(r.normalized_data->>'end_time'),''),trim(r.normalized_data->>'title'),nullif(trim(r.normalized_data->>'stage'),''),nullif(trim(r.normalized_data->>'category'),''),nullif(trim(r.normalized_data->>'gender'),''),coalesce(nullif(trim(r.normalized_data->>'event_type'),''),'fixture'),'scheduled',nullif(trim(r.normalized_data->>'home_name'),''),nullif(trim(r.normalized_data->>'away_name'),''),coalesce((r.normalized_data->>'is_medal_event')::boolean,false),'official_data_onboarding','pending','scheduled') returning id::text into entity_id; end if;
   end if;
   update public.game_official_data_rows set validation_status='applied',applied_entity_type=b.dataset_type,applied_entity_id=entity_id where id=r.id;
   applied:=applied+1;
 end loop;
 update public.game_official_data_batches set status='applied',applied_by=auth.uid(),applied_at=now(),updated_at=now() where id=p_batch_id;
 return jsonb_build_object('success',true,'batch_id',p_batch_id,'applied_rows',applied,'dataset_type',b.dataset_type);
end $$;
