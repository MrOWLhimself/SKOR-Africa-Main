-- Treat nullable person and organization positions as equal for milestone identity.
-- This makes concurrent recalculation idempotent without changing existing achievements.
drop index if exists public.sport_achievements_milestone_source_uq;
create unique index sport_achievements_milestone_source_uq
on public.sport_achievements(institution_id,achievement_type,person_id,organization_id,source_type,source_id,category) nulls not distinct
where achievement_type='milestone' and verification_status='verified';
