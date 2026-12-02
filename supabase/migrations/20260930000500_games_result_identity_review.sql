create table if not exists private.games_result_identity_audit (
  id bigint generated always as identity primary key,
  source_table text not null,
  source_id uuid not null,
  athlete_id uuid not null,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now()
);
revoke all on private.games_result_identity_audit from public, anon, authenticated;

create or replace function public.get_games_result_identity_review_queue(p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.game_name,q.source_type,q.athlete_name)
    from (
      select 'medal'::text source_type,m.id source_id,m.game_id,g.name game_name,m.sport_id,
             m.institution_id,m.athlete_name,m.category description
      from public.game_medals m join public.multi_sport_games g on g.id=m.game_id
      where m.athlete_id is null and m.verification_status='verified'
        and nullif(trim(m.athlete_name),'') is not null
      union all
      select 'athletics_entry',e.id,e.game_id,g.name,e.sport_id,e.institution_id,
             e.participant_name,d.name
      from public.game_athletics_entries e join public.multi_sport_games g on g.id=e.game_id
      left join public.game_athletics_disciplines d on d.id=e.discipline_id
      where e.athlete_id is null and nullif(trim(e.participant_name),'') is not null
        and exists (select 1 from public.game_athletics_performances p
                    where p.entry_id=e.id and p.verified_at is not null)
      order by game_name,source_type,athlete_name limit least(greatest(p_limit,1),100)
    ) q),'[]'::jsonb);
end$$;

create or replace function public.search_games_athlete_candidates(p_game_id uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  if length(trim(coalesce(p_query,'')))<3 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.full_name)
    from (select id,full_name,institution_id,sport_person_id from public.game_athletes
      where game_id=p_game_id and full_name ilike '%'||replace(replace(trim(p_query),'%',''),'_','')||'%'
      order by full_name limit 30) a),'[]'::jsonb);
end$$;

create or replace function public.resolve_games_result_athlete(p_source_type text,p_source_id uuid,p_athlete_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.game_athletes%rowtype; v_game uuid; v_institution uuid; v_sport uuid; v_existing uuid;
begin
  if auth.uid() is null or not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  select * into a from public.game_athletes where id=p_athlete_id;
  if not found then raise exception 'Games athlete not found'; end if;
  if p_source_type='medal' then
    select game_id,institution_id,sport_id,athlete_id into v_game,v_institution,v_sport,v_existing
    from public.game_medals where id=p_source_id and verification_status='verified' for update;
  elsif p_source_type='athletics_entry' then
    select game_id,institution_id,sport_id,athlete_id into v_game,v_institution,v_sport,v_existing
    from public.game_athletics_entries where id=p_source_id for update;
    if not exists(select 1 from public.game_athletics_performances p
                  where p.entry_id=p_source_id and p.verified_at is not null) then
      raise exception 'No verified athletics performance for this entry';
    end if;
  else raise exception 'Unsupported result source'; end if;
  if v_game is null or v_existing is not null then raise exception 'Result is missing or already linked'; end if;
  if a.game_id <> v_game or (v_institution is not null and a.institution_id is distinct from v_institution) then
    raise exception 'Games or institution does not match';
  end if;
  if v_sport is not null and not exists(select 1 from public.game_athlete_sport_entries e
                                        where e.athlete_id=a.id and e.sport_id=v_sport) then
    raise exception 'Athlete is not registered for this sport';
  end if;
  if p_source_type='medal' then
    update public.game_medals set athlete_id=a.id where id=p_source_id;
  else
    update public.game_athletics_entries set athlete_id=a.id,profile_link_status='LINKED',updated_at=now()
    where id=p_source_id;
  end if;
  insert into private.games_result_identity_audit(source_table,source_id,athlete_id,reviewed_by)
  values(p_source_type,p_source_id,a.id,auth.uid());
  return jsonb_build_object('source_type',p_source_type,'source_id',p_source_id,'athlete_id',a.id);
end$$;

revoke all on function public.get_games_result_identity_review_queue(integer),
 public.search_games_athlete_candidates(uuid,text),public.resolve_games_result_athlete(text,uuid,uuid) from public,anon;
grant execute on function public.get_games_result_identity_review_queue(integer),
 public.search_games_athlete_candidates(uuid,text),public.resolve_games_result_athlete(text,uuid,uuid) to authenticated;
