alter table public.game_individual_awards
  add column if not exists award_photo_url text,
  add column if not exists award_photo_storage_path text,
  add column if not exists award_photo_caption text,
  add column if not exists award_photo_uploaded_at timestamptz,
  add column if not exists award_photo_uploaded_by uuid references auth.users(id) on delete set null;

create or replace view public.gatig_individual_awards_public as
select
  a.id, a.game_id, a.sport_id, a.event_id, a.athlete_id, a.institution_id,
  a.award_type, a.award_label, a.award_scope, a.value_numeric, a.value_text,
  a.athlete_name, a.institution_name, a.sport_name, a.notes, a.awarded_at,
  a.source_type, ga.profile_id, ga.sport_person_id, ga.photo_url, ga.gender,
  gi.short_name as institution_short_name, gi.logo_url as institution_logo_url,
  gs.slug as sport_slug, ge.title as event_title, ge.stage as event_stage,
  ge.event_date, mg.edition as game_edition, mg.slug as game_slug,
  a.award_photo_url, a.award_photo_storage_path, a.award_photo_caption,
  a.award_photo_uploaded_at,
  coalesce(a.award_photo_url, ga.photo_url) as display_photo_url,
  ge.home_name, ge.away_name, ge.home_score, ge.away_score, ge.result_text
from public.game_individual_awards a
left join public.game_athletes ga on ga.id = a.athlete_id
left join public.game_institutions gi on gi.id = a.institution_id
left join public.game_sports gs on gs.id = a.sport_id
left join public.game_events ge on ge.id = a.event_id
join public.multi_sport_games mg on mg.id = a.game_id
where a.status = 'active' and a.is_verified;

grant select on public.gatig_individual_awards_public to anon, authenticated;

create or replace function public.update_gatig_individual_award_photo_v1(
  p_award_id uuid,
  p_photo_url text,
  p_storage_path text default null,
  p_caption text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_award public.game_individual_awards%rowtype;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_award from public.game_individual_awards where id = p_award_id;
  if v_award.id is null then raise exception 'Award not found'; end if;
  if not private.can_manage_game(v_award.game_id) and not private.current_user_is_admin() then
    raise exception 'Not authorized to manage this Games award';
  end if;
  if nullif(trim(coalesce(p_photo_url,'')), '') is null then raise exception 'Photo URL is required'; end if;
  update public.game_individual_awards
     set award_photo_url = trim(p_photo_url),
         award_photo_storage_path = nullif(trim(coalesce(p_storage_path,'')),''),
         award_photo_caption = nullif(trim(coalesce(p_caption,'')),''),
         award_photo_uploaded_at = now(),
         award_photo_uploaded_by = v_uid,
         updated_at = now()
   where id = p_award_id;
  return jsonb_build_object('success', true, 'award_id', p_award_id, 'photo_url', trim(p_photo_url));
end;
$$;

grant execute on function public.update_gatig_individual_award_photo_v1(uuid,text,text,text) to authenticated;

create or replace function public.remove_gatig_individual_award_photo_v1(p_award_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_award public.game_individual_awards%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_award from public.game_individual_awards where id = p_award_id;
  if v_award.id is null then raise exception 'Award not found'; end if;
  if not private.can_manage_game(v_award.game_id) and not private.current_user_is_admin() then
    raise exception 'Not authorized to manage this Games award';
  end if;
  update public.game_individual_awards
     set award_photo_url=null, award_photo_storage_path=null, award_photo_caption=null,
         award_photo_uploaded_at=null, award_photo_uploaded_by=null, updated_at=now()
   where id=p_award_id;
  return jsonb_build_object('success', true, 'award_id', p_award_id);
end;
$$;

grant execute on function public.remove_gatig_individual_award_photo_v1(uuid) to authenticated;

create index if not exists game_individual_awards_game_type_awarded_idx
  on public.game_individual_awards(game_id, award_type, awarded_at desc)
  where status='active' and is_verified=true;
