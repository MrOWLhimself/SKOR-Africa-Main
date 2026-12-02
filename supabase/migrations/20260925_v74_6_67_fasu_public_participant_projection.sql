create or replace view public.fasu_public_athletes with (security_invoker = true) as
select a.id,a.edition_id,a.institution_id,a.delegation_id,a.external_id,a.full_name,a.gender,a.nationality,a.photo_url,a.eligibility_status,a.verification_status,a.is_active,i.name as institution_name,i.short_name as institution_short_name,i.country_name
from public.fasu_athletes a
left join public.fasu_institutions i on i.id=a.institution_id
join public.fasu_games_editions e on e.id=a.edition_id
where a.is_active=true and a.archived_at is null and e.public_status='published' and a.eligibility_status='eligible';
grant select on public.fasu_public_athletes to anon, authenticated;
