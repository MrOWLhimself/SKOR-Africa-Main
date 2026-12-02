-- Keep root-level Institution URLs collision-free as the platform adds routes.
-- This is additive and does not change any existing Institution identity.

insert into public.platform_reserved_root_slugs(slug, reason, active) values
  ('institution-compare','SKOR Institution network route',true),
  ('sports-schedule','SKOR network schedule route',true),
  ('live','SKOR live route',true),
  ('results','SKOR results route',true),
  ('institution-rankings','SKOR Institution rankings route',true),
  ('institution-leaderboards','SKOR Institution leaderboards route',true),
  ('trending-athletes','SKOR athlete discovery route',true),
  ('opportunities','SKOR opportunities route',true),
  ('my-skor','SKOR personalised network route',true),
  ('sports-search','SKOR network search route',true),
  ('embed','SKOR embed route',true),
  ('organizers','SKOR organiser route',true),
  ('partnerships','SKOR partnership route',true),
  ('fan-zone','SKOR fan route',true),
  ('hall-of-fame','SKOR records route',true),
  ('sport-history','SKOR sport history route',true),
  ('season-review','SKOR season review route',true),
  ('skor-id','SKOR identity route',true),
  ('basketball','SKOR sport route',true),
  ('athletics','SKOR sport route',true),
  ('copyright','SKOR policy route',true),
  ('cookies','SKOR policy route',true),
  ('community-guidelines','SKOR policy route',true)
on conflict(slug) do update
set reason=excluded.reason, active=true;

insert into public.institution_public_slug_redirects(
  institution_id, old_path, target_path, redirect_status, active, reason
)
select
  ip.id,
  '/institutions/olabisi-onabanjo-university/' || route.section,
  '/oou/' || route.target,
  308,
  true,
  'Phase 5 premium Institution child-route migration'
from public.institution_profiles ip
cross join (values
  ('sports','sports'),
  ('schedule','schedule'),
  ('results','results'),
  ('teams','teams'),
  ('athletes','athletes'),
  ('competitions','competitions'),
  ('news','news'),
  ('faculties','faculties'),
  ('departments','departments'),
  ('records','records'),
  ('medals','medals'),
  ('awards','honours'),
  ('honours','honours'),
  ('leaderboards','leaderboards'),
  ('history','history'),
  ('representing','representing'),
  ('external-competitions','external-competitions'),
  ('gatig','gatig')
) as route(section,target)
where ip.slug='olabisi-onabanjo-university'
on conflict(old_path) do update
set target_path=excluded.target_path,
    redirect_status=excluded.redirect_status,
    active=true,
    reason=excluded.reason;

notify pgrst, 'reload schema';
