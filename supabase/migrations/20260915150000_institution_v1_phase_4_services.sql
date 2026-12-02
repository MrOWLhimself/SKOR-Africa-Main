-- Phase 4 services: public awards, safe athlete intelligence, selection pool and judging controls.

create or replace function public.public_institution_awards(p_slug text)
returns jsonb language sql stable security invoker set search_path=public as $$
with inst as(select ip.id,so.name,so.short_name from institution_profiles ip join sport_organizations so on so.id=ip.sport_organization_id where ip.slug=p_slug and ip.status='active'),
programmes as(select p.* from institution_award_programmes p join inst i on i.id=p.institution_id where p.status='active'),
editions as(select e.* from institution_award_editions e join programmes p on p.id=e.programme_id where e.status in('published','archived')),
categories as(select c.* from institution_award_categories c join editions e on e.id=c.edition_id where c.status='active'),
results as(select r.id,r.category_id,r.nomination_id,r.placement,r.weighted_score,r.result_method,r.status,r.published_at,n.sport_person_id,sp.full_name,sp.public_code,c.name category_name,c.category_key,c.determination_type,e.name edition_name,e.edition_code,p.name programme_name
 from institution_award_results r join institution_award_nominations n on n.id=r.nomination_id join categories c on c.id=r.category_id join editions e on e.id=c.edition_id join programmes p on p.id=e.programme_id left join sport_people sp on sp.id=n.sport_person_id where r.status in('published','corrected'))
select jsonb_build_object('institution',(select to_jsonb(i) from inst i),'programmes',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from programmes p),'[]'::jsonb),'editions',coalesce((select jsonb_agg(to_jsonb(e) order by e.performance_starts_on desc) from editions e),'[]'::jsonb),'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from categories c),'[]'::jsonb),'results',coalesce((select jsonb_agg(to_jsonb(r) order by r.published_at desc,r.placement) from results r),'[]'::jsonb));$$;

create or replace function public.public_institution_athlete_intelligence(p_institution_slug text,p_sport_person_id uuid)
returns jsonb language sql stable security invoker set search_path=public as $$
with inst as(select ip.id,so.name,so.short_name from institution_profiles ip join sport_organizations so on so.id=ip.sport_organization_id where ip.slug=p_institution_slug and ip.status='active'),
person as(select id,public_code,skor_id,full_name,gender,nationality,photo_url from sport_people where id=p_sport_person_id and status='active'),
memberships as(select m.academic_session_id,s.session_code,s.name session_name,m.academic_level,m.status,m.joined_on,m.graduated_on,f.name faculty_name,d.name department_name from institution_academic_memberships m join inst i on i.id=m.institution_id join academic_sessions s on s.id=m.academic_session_id left join institution_units f on f.id=m.faculty_unit_id left join institution_units d on d.id=m.department_unit_id where m.sport_person_id=p_sport_person_id),
eligibility as(select e.academic_session_id,e.verification_status,e.effective_from,e.effective_until from institution_athlete_eligibility e join inst i on i.id=e.institution_id where e.sport_person_id=p_sport_person_id),
pbs as(select pb.event_key,pb.performance_value,pb.performance_unit,pb.achieved_on,ps.name sport_name,ps.slug sport_slug from institution_athlete_personal_bests pb join inst i on i.id=pb.institution_id join platform_sports ps on ps.id=pb.platform_sport_id where pb.sport_person_id=p_sport_person_id and pb.is_current and pb.verification_status='verified'),
awards as(select r.id,c.name category_name,e.name edition_name,p.name programme_name,r.placement,r.result_method,r.published_at from institution_award_results r join institution_award_nominations n on n.id=r.nomination_id join institution_award_categories c on c.id=r.category_id join institution_award_editions e on e.id=c.edition_id join institution_award_programmes p on p.id=e.programme_id join inst i on i.id=p.institution_id where n.sport_person_id=p_sport_person_id and r.status in('published','corrected')),
development as(select d.occurred_on,d.event_type,d.title,d.description,ps.name sport_name from institution_athlete_development_events d join inst i on i.id=d.institution_id left join platform_sports ps on ps.id=d.platform_sport_id where d.sport_person_id=p_sport_person_id and d.visibility='public' and d.verification_status='verified'),
external as(select ga.id athlete_id,g.name competition_name,g.edition,ga.sport_person_id from game_athletes ga join game_institutions gi on gi.id=ga.institution_id join institution_external_representations er on er.game_id=ga.game_id and er.game_institution_id=gi.id join multi_sport_games g on g.id=ga.game_id join inst i on i.id=er.institution_id where ga.sport_person_id=p_sport_person_id)
select jsonb_build_object('institution',(select to_jsonb(i) from inst i),'athlete',(select to_jsonb(p) from person p),'memberships',coalesce((select jsonb_agg(to_jsonb(m) order by m.session_code desc) from memberships m),'[]'::jsonb),'eligibility',coalesce((select jsonb_agg(to_jsonb(e)) from eligibility e),'[]'::jsonb),'personal_bests',coalesce((select jsonb_agg(to_jsonb(p) order by p.achieved_on desc) from pbs p),'[]'::jsonb),'awards',coalesce((select jsonb_agg(to_jsonb(a) order by a.published_at desc) from awards a),'[]'::jsonb),'development',coalesce((select jsonb_agg(to_jsonb(d) order by d.occurred_on desc) from development d),'[]'::jsonb),'external_representation',coalesce((select jsonb_agg(to_jsonb(x)) from external x),'[]'::jsonb),'coverage_note',(select public_wording from sport_history_coverage h join inst i on i.id=h.institution_id order by h.coverage_starts_on limit 1));$$;

create or replace function public.institution_selection_pool(p_institution_id uuid,p_academic_session_id uuid,p_platform_sport_id uuid default null,p_faculty_unit_id uuid default null,p_department_unit_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
begin
 if not public.has_institution_permission(p_institution_id,'selection.read') and not public.has_institution_permission(p_institution_id,'selection.manage') then raise exception 'Selection intelligence permission required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('sport_person_id',m.sport_person_id,'full_name',sp.full_name,'public_code',sp.public_code,'photo_url',sp.photo_url,'faculty_unit_id',m.faculty_unit_id,'faculty_name',f.name,'department_unit_id',m.department_unit_id,'department_name',d.name,'academic_level',m.academic_level,'membership_status',m.status,'eligibility_status',el.verification_status) order by sp.full_name)
 from institution_academic_memberships m join sport_people sp on sp.id=m.sport_person_id join institution_units f on f.id=m.faculty_unit_id join institution_units d on d.id=m.department_unit_id
 left join institution_athlete_eligibility el on el.institution_id=m.institution_id and el.academic_session_id=m.academic_session_id and el.sport_person_id=m.sport_person_id
 where m.institution_id=p_institution_id and m.academic_session_id=p_academic_session_id and m.status='active' and m.is_primary
 and (p_faculty_unit_id is null or m.faculty_unit_id=p_faculty_unit_id) and (p_department_unit_id is null or m.department_unit_id=p_department_unit_id)
 and (p_platform_sport_id is null or exists(select 1 from institution_athlete_registrations r where r.sport_person_id=m.sport_person_id and r.institution_id=m.institution_id and r.sports @> jsonb_build_array((select slug from platform_sports where id=p_platform_sport_id))))),'[]'::jsonb);
end;$$;

create or replace function public.submit_institution_award_score(p_nomination_id uuid,p_criterion_id uuid,p_score numeric,p_comment text default null,p_submit boolean default false)
returns uuid language plpgsql security invoker set search_path=public as $$
declare v_judge institution_award_judges%rowtype;v_max numeric;v_id uuid;v_status text;
begin
 select j.* into v_judge from institution_award_judges j join institution_award_judge_categories jc on jc.judge_id=j.id join institution_award_nominations n on n.category_id=jc.category_id where j.user_id=auth.uid() and j.status='active' and n.id=p_nomination_id;
 if v_judge.id is null then raise exception 'Judge is not assigned to this category'; end if;
 select max_score into v_max from institution_award_criteria where id=p_criterion_id and category_id=(select category_id from institution_award_nominations where id=p_nomination_id);
 if v_max is null or p_score<0 or p_score>v_max then raise exception 'Score outside criterion range'; end if;
 select status into v_status from institution_award_editions where id=v_judge.edition_id;
 if v_status not in('judging') then raise exception 'Judging is not open'; end if;
 insert into institution_award_scores(nomination_id,criterion_id,judge_id,score,comment,status,submitted_at) values(p_nomination_id,p_criterion_id,v_judge.id,p_score,p_comment,case when p_submit then 'submitted' else 'draft' end,case when p_submit then now() else null end)
 on conflict(nomination_id,criterion_id,judge_id) do update set score=excluded.score,comment=excluded.comment,status=excluded.status,submitted_at=excluded.submitted_at,updated_at=now() where institution_award_scores.status<>'locked' returning id into v_id;
 return v_id;
end;$$;

create or replace function public.calculate_institution_award_ranking(p_category_id uuid)
returns table(nomination_id uuid,weighted_score numeric,rank_position bigint) language sql stable security invoker set search_path=public as $$
with permitted as(select c.id from institution_award_categories c join institution_award_editions e on e.id=c.edition_id join institution_award_programmes p on p.id=e.programme_id where c.id=p_category_id and public.has_institution_permission(p.institution_id,'awards.result.manage')),
scores as(select s.nomination_id,sum((s.score/nullif(cr.max_score,0))*cr.weight)/nullif(sum(cr.weight),0)*100 weighted_score from institution_award_scores s join institution_award_criteria cr on cr.id=s.criterion_id join institution_award_nominations n on n.id=s.nomination_id join permitted p on p.id=n.category_id where s.status in('submitted','locked') group by s.nomination_id)
select nomination_id,round(weighted_score,4),dense_rank() over(order by weighted_score desc) from scores;$$;

revoke all on function public.public_institution_awards(text),public.public_institution_athlete_intelligence(text,uuid),public.institution_selection_pool(uuid,uuid,uuid,uuid,uuid),public.submit_institution_award_score(uuid,uuid,numeric,text,boolean),public.calculate_institution_award_ranking(uuid) from public;
grant execute on function public.public_institution_awards(text),public.public_institution_athlete_intelligence(text,uuid) to anon,authenticated;
grant execute on function public.institution_selection_pool(uuid,uuid,uuid,uuid,uuid),public.submit_institution_award_score(uuid,uuid,numeric,text,boolean),public.calculate_institution_award_ranking(uuid) to authenticated;
