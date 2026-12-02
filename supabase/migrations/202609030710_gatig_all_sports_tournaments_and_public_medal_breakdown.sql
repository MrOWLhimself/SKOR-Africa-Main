-- GATIG 2026 canonical competition/tournament records for every Games sport.
-- Specialist sports keep their native GATIG public engines; these records provide
-- canonical competition identity, linking and future archive continuity.

do $$
declare
  g_id uuid;
  r record;
  comp_id text;
  male_tid text;
  female_tid text;
begin
  select id into g_id from public.multi_sport_games where slug='gatig-2026' limit 1;
  if g_id is null then raise exception 'GATIG 2026 game not found'; end if;

  for r in
    select * from (values
      ('athletics','Athletics','heats_finals'),
      ('taekwondo','Taekwondo','category_knockout'),
      ('chess','Chess','league'),
      ('table-tennis','Table Tennis','knockout'),
      ('ayo','Ayo','league'),
      ('tennis','Tennis','knockout'),
      ('badminton','Badminton','knockout')
    ) as x(sport_slug,sport_name,tournament_type)
  loop
    insert into public.competitions(name,slug,sport,description,status,is_public,location_city,location_state,organizer_name,country_code,timezone,locale)
    values(
      'GATIG 2026 '||r.sport_name,
      'gatig-2026-'||r.sport_slug,
      r.sport_name,
      'Official '||r.sport_name||' competition of the Gateway Tertiary Institutions Games 2026.',
      'Active',true,'Abeokuta','Ogun State','Gateway Tertiary Institutions Games','NG','Africa/Lagos','en-NG'
    )
    on conflict (slug) do update set sport=excluded.sport,description=excluded.description,status='Active',is_public=true,updated_at=now()
    returning id into comp_id;

    select id into male_tid from public.tournaments where slug='gatig-2026-'||r.sport_slug||'-male' order by created_at desc limit 1;
    if male_tid is null then
      insert into public.tournaments(competition_id,name,slug,sport,status,tournament_type,start_date,end_date,description,is_public,location_city,location_state,organizer_name,country_code,timezone,locale,qualification_rules)
      values(comp_id,'GATIG 2026 '||r.sport_name||' - Male','gatig-2026-'||r.sport_slug||'-male',r.sport_name,
        case when r.sport_slug='athletics' then 'Ongoing' else 'Draft' end,r.tournament_type,'2026-08-30','2026-09-05',
        'Male division of GATIG 2026 '||r.sport_name||'. Native GATIG sport-engine data remains the official result source.',true,'Abeokuta','Ogun State','Gateway Tertiary Institutions Games','NG','Africa/Lagos','en-NG',
        jsonb_build_object('gender','male','division','male','format',r.tournament_type,'data_source','gatig_native_engine')) returning id into male_tid;
    else
      update public.tournaments set competition_id=comp_id,sport=r.sport_name,tournament_type=r.tournament_type,description='Male division of GATIG 2026 '||r.sport_name||'. Native GATIG sport-engine data remains the official result source.',is_public=true,updated_at=now() where id=male_tid;
    end if;

    select id into female_tid from public.tournaments where slug='gatig-2026-'||r.sport_slug||'-female' order by created_at desc limit 1;
    if female_tid is null then
      insert into public.tournaments(competition_id,name,slug,sport,status,tournament_type,start_date,end_date,description,is_public,location_city,location_state,organizer_name,country_code,timezone,locale,qualification_rules)
      values(comp_id,'GATIG 2026 '||r.sport_name||' - Female','gatig-2026-'||r.sport_slug||'-female',r.sport_name,
        case when r.sport_slug='athletics' then 'Ongoing' else 'Draft' end,r.tournament_type,'2026-08-30','2026-09-05',
        'Female division of GATIG 2026 '||r.sport_name||'. Native GATIG sport-engine data remains the official result source.',true,'Abeokuta','Ogun State','Gateway Tertiary Institutions Games','NG','Africa/Lagos','en-NG',
        jsonb_build_object('gender','female','division','female','format',r.tournament_type,'data_source','gatig_native_engine')) returning id into female_tid;
    else
      update public.tournaments set competition_id=comp_id,sport=r.sport_name,tournament_type=r.tournament_type,description='Female division of GATIG 2026 '||r.sport_name||'. Native GATIG sport-engine data remains the official result source.',is_public=true,updated_at=now() where id=female_tid;
    end if;

    insert into public.game_sport_competition_links(game_sport_id,gender,tournament_id,competition_id,status)
    select s.id,'male',male_tid,comp_id,'active' from public.game_sports s where s.game_id=g_id and s.slug=r.sport_slug
    on conflict (game_sport_id,gender) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,status='active',updated_at=now();

    insert into public.game_sport_competition_links(game_sport_id,gender,tournament_id,competition_id,status)
    select s.id,'female',female_tid,comp_id,'active' from public.game_sports s where s.game_id=g_id and s.slug=r.sport_slug
    on conflict (game_sport_id,gender) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,status='active',updated_at=now();

    update public.game_sports set tournament_id=male_tid,updated_at=now() where game_id=g_id and slug=r.sport_slug;
  end loop;
end $$;

-- Enrich existing athletics medals with the athlete who produced the medal result.
with ranked as (
  select r.event_id,p.position,e.participant_name,e.institution_id
  from public.game_athletics_rounds r
  join public.game_athletics_performances p on p.round_id=r.id and p.position in (1,2,3)
  join public.game_athletics_entries e on e.id=p.entry_id
  where r.game_id=(select id from public.multi_sport_games where slug='gatig-2026')
    and lower(coalesce(r.round_type,''))='final'
), mapped as (
  select m.id,r.participant_name
  from public.game_medals m
  join public.game_sports s on s.id=m.sport_id and s.slug='athletics'
  join ranked r on r.event_id=m.event_id and r.institution_id=m.institution_id
    and r.position=case lower(m.medal) when 'gold' then 1 when 'silver' then 2 when 'bronze' then 3 end
  where m.game_id=(select id from public.multi_sport_games where slug='gatig-2026')
)
update public.game_medals m set athlete_name=x.participant_name from mapped x where m.id=x.id and coalesce(trim(m.athlete_name),'')='';
