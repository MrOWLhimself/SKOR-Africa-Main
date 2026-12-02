-- Newhope Naija is one permanent club with separate U17 and U19 squads.
alter table public.club_squads add column if not exists source_team_id text references public.teams(id) on delete set null;
create unique index if not exists uq_club_squads_source_team on public.club_squads(club_id, source_team_id) where source_team_id is not null;

update public.clubs set name='Newhope Naija Football Club',slug='newhope-naija-football-club',description='Newhope Naija Football Club is a youth football academy represented by its U17 and U19 squads. Follow its teams, players, fixtures and NFAC competition records on SKOR Africa.',seo_title='Newhope Naija Football Club | U17 and U19',seo_description='Official Newhope Naija Football Club page covering its U17 and U19 squads, players, fixtures, results and competition history.',updated_at=now() where id='nfac-club-53e5d5de';
update public.teams set club_id='nfac-club-53e5d5de' where club_id in ('nfac-club-837f46bb','nfac-club-53e5d5de');

insert into public.club_squads(club_id,name,squad_type,age_group,gender,sport_slug,is_active,source_team_id) values
('nfac-club-53e5d5de','Newhope Naija U17','youth','U17','male','football',true,'nfac-team-837f46bb'),
('nfac-club-53e5d5de','Newhope Naija U19','youth','U19','male','football',true,'nfac-team-53e5d5de')
on conflict(club_id,source_team_id) where source_team_id is not null do update set name=excluded.name,squad_type=excluded.squad_type,age_group=excluded.age_group,gender=excluded.gender,sport_slug=excluded.sport_slug,is_active=true,updated_at=now();

update public.clubs set is_public=false,description='Merged into Newhope Naija Football Club as the U17 squad.',updated_at=now() where id='nfac-club-837f46bb';
update public.sport_organizations set name='Newhope Naija Football Club',short_name='Newhope Naija FC',updated_at=now() where id='58e6473b-5c70-46c4-b0ea-05e6777bce0e';
update public.sport_organizations set status='merged',merged_into_id='58e6473b-5c70-46c4-b0ea-05e6777bce0e',updated_at=now() where id='bfaad743-df80-49a4-9de7-8d62c0b3c504';
