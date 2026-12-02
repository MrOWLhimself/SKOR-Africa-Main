create or replace function public.competition_racket_entries_v1(p_competition_id text)
returns jsonb language sql stable security definer set search_path='' as $body$
with visible_draws as (
 select d.*,b.tournament_id,b.game_id from public.sport_engine_draws d
 join public.sport_engine_bindings b on b.id=d.binding_id and b.status='active'
 join public.competitions c on c.id=b.competition_id and c.is_public and lower(c.status)<>'draft'
 join public.tournaments t on t.id=b.tournament_id and t.is_public and lower(t.status)<>'draft'
 join public.multi_sport_games g on g.id=b.game_id and g.is_public
 where c.id=p_competition_id and d.draw_type='entry_list' and d.configuration->>'entry_list_public'='true'
), safe_members as (
 select d.id draw_id,de.id entry_id,a.id athlete_id,a.full_name,a.institution_id,i.name institution_name,i.short_name,a.sport_person_id
 from visible_draws d join public.sport_engine_draw_entries de on de.draw_id=d.id
 cross join lateral jsonb_array_elements(case when jsonb_typeof(de.metadata->'members')='array' then de.metadata->'members' else jsonb_build_array(jsonb_build_object('athlete_id',de.metadata->>'athlete_id')) end) member
 join public.game_athletes a on a.id::text=member->>'athlete_id' and a.game_id=d.game_id and a.registration_status='approved'
 join public.game_institutions i on i.id=a.institution_id and i.game_id=d.game_id and i.status not in ('draft','rejected')
 join public.tournament_players tp on tp.sport_person_id=a.sport_person_id and tp.tournament_id=d.tournament_id and tp.registration_status='approved'
), safe_entries as (
 select draw_id,entry_id,jsonb_build_object('id',entry_id,'institution',min(institution_name),'institution_id',min(institution_id::text),'school',min(short_name),'members',jsonb_agg(jsonb_build_object('athlete_id',athlete_id,'name',full_name) order by full_name)) entry
 from safe_members group by draw_id,entry_id
 having count(distinct institution_id)=1 and count(*)=case when (select configuration->>'event_category' from visible_draws where id=draw_id)='mixed_doubles' then 2 else 1 end
)
select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'event_category',d.configuration->>'event_category','tournament_id',d.tournament_id,'entries',coalesce((select jsonb_agg(entry order by entry->>'institution',entry->'members'->0->>'name') from safe_entries where draw_id=d.id),'[]'::jsonb),'partners_pending',d.configuration->>'event_category' in ('men_doubles','women_doubles'),'unpaired',case when d.configuration->>'event_category'='mixed_doubles' then coalesce((select jsonb_agg(jsonb_build_object('athlete_id',a.id,'name',a.full_name,'institution',i.name,'school',i.short_name) order by i.name,a.full_name) from public.tournament_players tp join public.game_athletes a on a.sport_person_id=tp.sport_person_id and a.game_id=d.game_id and a.registration_status='approved' join public.game_institutions i on i.id=a.institution_id and i.status not in ('draft','rejected') where tp.tournament_id=d.tournament_id and tp.registration_status='approved' and not exists(select 1 from safe_members m where m.draw_id=d.id and m.athlete_id=a.id)),'[]'::jsonb) else '[]'::jsonb end) order by case d.configuration->>'event_category' when 'men_singles' then 1 when 'women_singles' then 2 when 'men_doubles' then 3 when 'women_doubles' then 4 else 5 end),'[]'::jsonb) from visible_draws d;
$body$;
revoke all on function public.competition_racket_entries_v1(text) from public;
grant execute on function public.competition_racket_entries_v1(text) to anon,authenticated,service_role;
