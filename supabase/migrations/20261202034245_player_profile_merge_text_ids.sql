-- player_profile_merge_text_ids (already applied to the live database)
drop function if exists public.skor_admin_merge_player_profiles(uuid, uuid[]);
alter table public.player_profile_merges alter column kept_profile_id type text, alter column merged_profile_id type text;

create or replace function public.skor_admin_merge_player_profiles(p_keep text, p_merge text[])
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare k public.player_profiles%rowtype; d public.player_profiles%rowtype; n int; moved jsonb; total jsonb := '[]';
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  select * into k from public.player_profiles where id=p_keep for update;
  if not found then raise exception 'Profile to keep not found'; end if;
  if p_keep = any(p_merge) then raise exception 'Cannot merge a profile into itself'; end if;
  for d in select * from public.player_profiles where id = any(p_merge) for update loop
    if d.user_id is not null and k.user_id is not null and d.user_id <> k.user_id then
      raise exception '% is claimed by a different account; not merged', d.full_name;
    end if;
    if exists(select 1 from public.player_match_records a join public.player_match_records b on a.match_id=b.match_id where a.profile_id=k.id and b.profile_id=d.id) then
      raise exception '% and % played in the same match; they are different players', k.full_name, d.full_name;
    end if;
    moved := '{}';
    update public.tournament_players set profile_id=k.id, sport_person_id=coalesce(k.sport_person_id, sport_person_id)
      where profile_id=d.id or (d.sport_person_id is not null and sport_person_id=d.sport_person_id);
    get diagnostics n=row_count; moved := moved || jsonb_build_object('squad_entries', n);
    update public.team_players set profile_id=k.id where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('club_squads', n);
    update public.players set profile_id=k.id, sport_person_id=coalesce(k.sport_person_id, sport_person_id) where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('players', n);
    update public.match_events set profile_id=k.id where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('events', n);
    update public.player_match_records set profile_id=k.id where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('match_records', n);
    update public.match_player_awards set profile_id=k.id, person_id=coalesce(k.sport_person_id, person_id) where profile_id=d.id; get diagnostics n=row_count; moved := moved || jsonb_build_object('awards', n);
    update public.player_appearance_confirmations set profile_id=k.id where profile_id=d.id;
    delete from public.player_followers f where f.player_id=d.id and exists(select 1 from public.player_followers g where g.player_id=k.id and g.user_id=f.user_id);
    update public.player_followers set player_id=k.id where player_id=d.id;
    if d.sport_person_id is not null and k.sport_person_id is not null and d.sport_person_id<>k.sport_person_id then
      update public.sport_identity_links set person_id=k.sport_person_id where person_id=d.sport_person_id;
      update public.sport_people set status='merged', merged_into_id=k.sport_person_id, updated_at=now() where id=d.sport_person_id;
    end if;
    update public.player_profiles set previous_slugs = (select array_agg(distinct s) from unnest(coalesce(previous_slugs,'{}') || array[d.public_slug] || coalesce(d.previous_slugs,'{}')) s where s is not null)
      where id=k.id;
    insert into public.player_profile_merges(kept_profile_id, merged_profile_id, merged_slug, merged_person_id, moved, merged_by)
      values (k.id, d.id, d.public_slug, d.sport_person_id, moved, auth.uid());
    update public.player_profiles set public_slug = d.public_slug || '-merged-' || left(d.id, 4), previous_slugs = '{}', is_public=false, updated_at=now() where id=d.id;
    total := total || jsonb_build_object('merged', d.full_name, 'slug', d.public_slug, 'moved', moved);
  end loop;
  return jsonb_build_object('kept', k.full_name, 'slug', k.public_slug, 'merged', total);
end $$;
revoke all on function public.skor_admin_merge_player_profiles(text, text[]) from public, anon;
grant execute on function public.skor_admin_merge_player_profiles(text, text[]) to authenticated;;
