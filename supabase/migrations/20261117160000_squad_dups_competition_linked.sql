-- Follow-up to 20261117110000_squad_profile_merge: 9 more manager-typed squad entries duplicated a player whose
-- linked entry came from a competition registration (different team_id, so the first pass missed them).
-- Zero stats, no references. Backed up to private.team_players_merge_backup, then removed.
with dups as (
  select tp.id, p.id pid from public.team_players tp join public.player_profiles p on private.phone_key(coalesce(p.whatsapp,p.phone_e164))=private.phone_key(tp.player_phone)
  where tp.profile_id is null and length(private.phone_key(tp.player_phone))=10
    and (select count(*) from public.player_profiles p2 where private.phone_key(coalesce(p2.whatsapp,p2.phone_e164))=private.phone_key(tp.player_phone)) = 1
    and coalesce(tp.goals,0)+coalesce(tp.assists,0)+coalesce(tp.appearances,0)+coalesce(tp.yellow_cards,0)+coalesce(tp.red_cards,0) = 0
    and exists (select 1 from public.team_players t2 where t2.club_id=tp.club_id and t2.profile_id=p.id and t2.id<>tp.id)
    and not exists (select 1 from public.tournament_players x where x.team_player_id = tp.id)),
saved as (insert into private.team_players_merge_backup select tp.*, d.pid, now() from public.team_players tp join dups d on d.id=tp.id returning id)
delete from public.team_players where id in (select id from saved);
