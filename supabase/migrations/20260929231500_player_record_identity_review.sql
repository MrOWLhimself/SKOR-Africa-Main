create table if not exists public.player_record_identity_resolutions (
  record_key text primary key,
  match_id text not null references public.matches(id) on delete cascade,
  profile_id text not null references public.player_profiles(id),
  resolution_source text not null check (resolution_source in ('EXPLICIT_LINEUP','EXPLICIT_EVENT','ADMIN_REVIEW')),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz not null default now()
);
alter table public.player_record_identity_resolutions enable row level security;
revoke all on public.player_record_identity_resolutions from anon,authenticated;

-- The rebuild deletes and recreates reconstructed records. Keep reviewed links.
create or replace function private.apply_player_record_identity_resolution()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_profile text;
begin
  select profile_id into v_profile from public.player_record_identity_resolutions
  where record_key=new.record_key and match_id=new.match_id;
  if v_profile is not null then new.profile_id:=v_profile; end if;
  return new;
end$$;
drop trigger if exists apply_player_record_identity_resolution on public.player_match_records;
create trigger apply_player_record_identity_resolution before insert on public.player_match_records
for each row execute function private.apply_player_record_identity_resolution();

insert into public.player_record_identity_resolutions(record_key,match_id,profile_id,resolution_source)
select r.record_key,r.match_id,p.id,'EXPLICIT_LINEUP'
from public.player_match_records r
join public.match_lineup_players lp on r.source_ids ? lp.id and lp.match_id=r.match_id and lp.team_id=r.team_id
join public.player_profiles p on p.id=lp.player_id
where r.profile_id=p.id and r.tournament_player_id is null
on conflict (record_key) do nothing;

insert into public.player_record_identity_resolutions(record_key,match_id,profile_id,resolution_source)
select r.record_key,r.match_id,e.profile_id,'EXPLICIT_EVENT'
from public.player_match_records r
join public.match_events e on r.source_ids ? e.id::text and e.match_id=r.match_id and e.team_id=r.team_id
where r.profile_id=e.profile_id and e.profile_id is not null and r.tournament_player_id is null
on conflict (record_key) do nothing;

create or replace function public.get_player_identity_review_queue(p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.match_id,r.player_name)
    from (select record_key,match_id,tournament_id,team_id,player_name,evidence_source,verification_status,source_ids
      from public.player_match_records where profile_id is null and appearance_confirmed
      order by match_id,player_name limit least(greatest(p_limit,1),100)) r),'[]'::jsonb);
end$$;

create or replace function public.search_player_identity_candidates(p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  if length(trim(coalesce(p_query,'')))<3 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) order by p.full_name)
    from (select id,full_name,unique_code,current_team from public.player_profiles
      where full_name ilike '%'||replace(replace(trim(p_query),'%',''), '_','')||'%'
         or unique_code ilike '%'||replace(replace(trim(p_query),'%',''), '_','')||'%'
      order by full_name limit 20) p),'[]'::jsonb);
end$$;

create or replace function public.resolve_player_match_record_identity(p_record_key text,p_profile_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.player_match_records%rowtype; p public.player_profiles%rowtype;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  select * into r from public.player_match_records where record_key=p_record_key for update;
  if not found or r.profile_id is not null then raise exception 'This record is no longer awaiting identity review'; end if;
  select * into p from public.player_profiles where id=p_profile_id;
  if not found then raise exception 'Player profile not found'; end if;
  if exists(select 1 from public.player_match_records where match_id=r.match_id and profile_id=p_profile_id) then
    raise exception 'This profile already has a record in this match';
  end if;
  insert into public.player_record_identity_resolutions(record_key,match_id,profile_id,resolution_source,resolved_by)
  values(r.record_key,r.match_id,p.id,'ADMIN_REVIEW',auth.uid());
  update public.player_match_records set profile_id=p.id,updated_at=now() where record_key=r.record_key;
  return jsonb_build_object('record_key',r.record_key,'profile_id',p.id,'player_name',p.full_name);
end$$;
revoke all on function public.get_player_identity_review_queue(integer),public.search_player_identity_candidates(text),public.resolve_player_match_record_identity(text,text) from public,anon;
grant execute on function public.get_player_identity_review_queue(integer),public.search_player_identity_candidates(text),public.resolve_player_match_record_identity(text,text) to authenticated;
