-- player_profile_merge_players_fix (already applied to the live database)
do $$ declare src text;
begin
  src := pg_get_functiondef('public.skor_admin_merge_player_profiles(text,text[])'::regprocedure);
  src := replace(src,
    'update public.players set profile_id=k.id, sport_person_id=coalesce(k.sport_person_id, sport_person_id) where profile_id=d.id;',
    'update public.players pl set profile_id=k.id, sport_person_id=case when k.sport_person_id is not null and not exists(select 1 from public.players x where x.sport_person_id=k.sport_person_id and x.id<>pl.id) then k.sport_person_id else pl.sport_person_id end where pl.profile_id=d.id;');
  execute src;
end $$;;
