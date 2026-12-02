update public.sport_identity_links l
set person_id=tp.sport_person_id,
    confidence=coalesce(tp.identity_confidence,l.confidence,1),
    link_status=case when tp.identity_status='review_required' then 'provisional' else 'verified' end,
    metadata=coalesce(l.metadata,'{}'::jsonb)||jsonb_build_object(
      'method','v52_2_canonical_link_repair',
      'profile_id',tp.profile_id,
      'tournament_id',tp.tournament_id
    )
from public.tournament_players tp
where l.source_table='tournament_players'
  and l.source_id=tp.id
  and tp.sport_person_id is not null
  and l.person_id is distinct from tp.sport_person_id;

