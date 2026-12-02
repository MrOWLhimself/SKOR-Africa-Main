insert into public.sport_identity_links(
  entity_type,person_id,source_table,source_id,confidence,link_status,metadata
)
select
  'person',tp.sport_person_id,'tournament_players',tp.id,
  coalesce(tp.identity_confidence,1),
  case when tp.identity_status='review_required' then 'provisional' else coalesce(nullif(tp.identity_status,'unresolved'),'linked') end,
  jsonb_build_object('method',coalesce(tp.identity_resolution_method,'v52_2_existing_link_backfill'),'profile_id',tp.profile_id,'tournament_id',tp.tournament_id)
from public.tournament_players tp
where tp.sport_person_id is not null
  and not exists(
    select 1 from public.sport_identity_links l
    where l.source_table='tournament_players' and l.source_id=tp.id
  )
on conflict(source_table,source_id) do nothing;

