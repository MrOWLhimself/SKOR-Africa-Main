-- player_profile_merge (already applied to the live database)
-- v338: merge duplicate player profiles. Re-linking who an event belongs to is not a result correction.
create or replace function private.phase10_invalidate_on_canonical_change()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare mid text; v public.match_verifications%rowtype;
  markers text[] := array['kickoff','half_time','second_half_start','second_half','full_time','period_start','period_end',
    'extra_time_first_half','extra_time_break','extra_time_second_half','penalty_shootout_start'];
begin
  if tg_table_schema='public' and tg_table_name='match_events' and exists(select 1 from public.matches where id=(case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'match_id' and waug_event_id is not null) then if tg_op='DELETE' then return old;else return new;end if;end if;
  if tg_table_name = 'match_analysis_events' then
    update public.match_verifications set analysis_verified = false, statistics_verified = false, updated_at = now()
     where match_id = coalesce(new.match_id, old.match_id) and (analysis_verified or statistics_verified);
    return coalesce(new, old);
  end if;
  if tg_table_name='match_events'
     and lower(coalesce((case when tg_op='INSERT' then to_jsonb(new) else to_jsonb(old) end)->>'event_type',''))=any(markers)
     and lower(coalesce((case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'event_type',''))=any(markers) then
    return coalesce(new,old);
  end if;
  if tg_op='UPDATE' and (to_jsonb(new)-'updated_at')=(to_jsonb(old)-'updated_at') then return new; end if;
  -- Linking an event to the right player profile (duplicate merge) does not change the result.
  if tg_op='UPDATE' and (to_jsonb(new)-'updated_at'-'profile_id'-'sport_person_id')=(to_jsonb(old)-'updated_at'-'profile_id'-'sport_person_id') then return new; end if;
 mid:=coalesce(new.match_id,old.match_id); select * into v from public.match_verifications where match_id=mid;
 if found and v.verification_status in ('UNDER_REVIEW','VERIFIED','PUBLISHED') then
  update public.match_verifications set verification_status='CORRECTION_REQUIRED',source_revision=source_revision+1,official_events_verified=false,analysis_verified=false,statistics_verified=false,ratings_verified=false,updated_at=now() where match_id=mid;
  update public.match_verification_signoffs set status='INVALIDATED',invalidated_at=now(),invalidation_reason='Canonical source changed' where match_id=mid and verification_revision=v.current_revision and status='SIGNED';
  update public.matches set publication_status='CORRECTION_REQUIRED',official_verified_lock=false where id=mid;
 end if;
 return coalesce(new,old);
end $function$;

create table if not exists public.player_profile_merges (
  id uuid primary key default gen_random_uuid(),
  kept_profile_id uuid not null,
  merged_profile_id uuid not null,
  merged_slug text,
  merged_person_id uuid,
  moved jsonb not null default '{}',
  merged_by uuid,
  created_at timestamptz not null default now()
);
alter table public.player_profile_merges enable row level security;
revoke all on public.player_profile_merges from anon, authenticated;

-- Admin only. Moves everything from p_merge profiles onto p_keep and hides the duplicates; old links redirect via previous_slugs.
create or replace function public.skor_admin_merge_player_profiles(p_keep uuid, p_merge uuid[])
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare k public.player_profiles%rowtype; d public.player_profiles%rowtype; n int; moved jsonb; total jsonb := '[]';
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  select * into k from public.player_profiles where id=p_keep for update;
  if not found then raise exception 'Profile to keep not found'; end if;
  if p_keep = any(p_merge) then raise exception 'Cannot merge a profile into itself'; end if;
  foreach n in array array[1] loop end loop;
  for d in select * from public.player_profiles where id = any(p_merge) for update loop
    if d.user_id is not null and k.user_id is not null and d.user_id <> k.user_id then
      raise exception '% is claimed by a different account; not merged', d.full_name;
    end if;
    if exists(select 1 from public.player_match_records a join public.player_match_records b on a.match_id=b.match_id where a.profile_id=k.id::text and b.profile_id=d.id::text) then
      raise exception '% and % played in the same match; they are different players', k.full_name, d.full_name;
    end if;
    moved := '{}';
    update public.tournament_players set profile_id=k.id, sport_person_id=coalesce(k.sport_person_id, sport_person_id)
      where profile_id=d.id or (d.sport_person_id is not null and sport_person_id=d.sport_person_id);
    get diagnostics n=row_count; moved := moved || jsonb_build_object('squad_entries', n);
    update public.team_players set profile_id=k.id where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('club_squads', n);
    update public.players set profile_id=k.id::text, sport_person_id=coalesce(k.sport_person_id, sport_person_id) where profile_id=d.id::text; get diagnostics n=row_count; moved := moved || jsonb_build_object('players', n);
    update public.match_events set profile_id=k.id::text where profile_id=d.id::text; get diagnostics n=row_count; moved := moved || jsonb_build_object('events', n);
    update public.player_match_records set profile_id=k.id::text where profile_id=d.id::text; get diagnostics n=row_count; moved := moved || jsonb_build_object('match_records', n);
    update public.match_player_awards set profile_id=k.id::text, person_id=coalesce(k.sport_person_id, person_id) where profile_id=d.id::text; get diagnostics n=row_count; moved := moved || jsonb_build_object('awards', n);
    update public.player_appearance_confirmations set profile_id=k.id::text where profile_id=d.id::text;
    delete from public.player_followers f where f.player_id=d.id::text and exists(select 1 from public.player_followers g where g.player_id=k.id::text and g.user_id=f.user_id);
    update public.player_followers set player_id=k.id::text where player_id=d.id::text;
    if d.sport_person_id is not null and k.sport_person_id is not null and d.sport_person_id<>k.sport_person_id then
      update public.sport_identity_links set person_id=k.sport_person_id where person_id=d.sport_person_id;
      update public.sport_people set status='merged', merged_into_id=k.sport_person_id, updated_at=now() where id=d.sport_person_id;
    end if;
    update public.player_profiles set previous_slugs = (select array_agg(distinct s) from unnest(coalesce(previous_slugs,'{}') || array[d.public_slug] || coalesce(d.previous_slugs,'{}')) s where s is not null)
      where id=k.id;
    insert into public.player_profile_merges(kept_profile_id, merged_profile_id, merged_slug, merged_person_id, moved, merged_by)
      values (k.id, d.id, d.public_slug, d.sport_person_id, moved, auth.uid());
    update public.player_profiles set public_slug = d.public_slug || '-merged-' || left(d.id::text, 4), previous_slugs = '{}', is_public=false, updated_at=now() where id=d.id;
    total := total || jsonb_build_object('merged', d.full_name, 'slug', d.public_slug, 'moved', moved);
  end loop;
  return jsonb_build_object('kept', k.full_name, 'slug', k.public_slug, 'merged', total);
end $$;
revoke all on function public.skor_admin_merge_player_profiles(uuid, uuid[]) from public, anon;
grant execute on function public.skor_admin_merge_player_profiles(uuid, uuid[]) to authenticated;;
