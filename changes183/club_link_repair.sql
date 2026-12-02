begin;
update public.teams t set club_id=c.id from public.clubs c
where t.club_id is null and (
(t.name='Adult Education' and t.tournament_id='tfc25' and c.id='6a1eefaa11bef7ef41aae61c')
or (t.id='d094d705-d02c-47ed-92fe-e87c9b5adc7e' and c.id='41d0f690-b430-4f02-8578-cb1b24bff955')
or (t.id='755d42a8-7125-4b6d-93fa-7c772c6c831b' and c.id='b367c84c-7b1f-4718-8eb6-de2a25637b91'));
update public.teams set club_id='6a1eefaa11bef7ef41aae61c' where id='tfc25_adult_education' and club_id is null;
do $$
declare r record; cid text; institution text;
begin
 for r in select distinct t.id,t.name,t.logo_url,t.manager_user_id,t.manager_email,tr.name tournament_name
 from public.teams t join public.team_registrations reg on reg.team_id=t.id join public.tournaments tr on tr.id=t.tournament_id
 where not exists(select 1 from public.clubs c where c.id=t.club_id)
 and lower(coalesce(reg.registration_status,reg.status,'')) in ('approved','confirmed','paid','active')
 loop
 institution:=case when r.tournament_name like 'FUOYE%' then 'Federal University Oye-Ekiti' when r.tournament_name like 'HUPERECHO%' then 'Ladoke Akintola University of Technology' when r.tournament_name like 'WAUG%' then r.name else null end;
 insert into public.clubs(name,slug,logo_url,institution_type,institution_name,is_public,owner_user_id,manager_email)
 values(r.name,trim(both '-' from regexp_replace(lower(r.name),'[^a-z0-9]+','-','g'))||'-'||left(r.id,8),r.logo_url,'university',institution,true,r.manager_user_id,r.manager_email) returning id into cid;
 update public.teams set club_id=cid where id=r.id;
 end loop;
end $$;
update public.team_registrations r set club_id=t.club_id from public.teams t where r.team_id=t.id and r.club_id is distinct from t.club_id and t.club_id is not null and (r.club_id is null or not exists(select 1 from public.clubs c where c.id=r.club_id));
update public.tournament_players p set club_id=t.club_id from public.teams t where p.team_id=t.id and p.club_id is null and t.club_id is not null;
commit;
