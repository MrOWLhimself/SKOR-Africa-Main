alter table public.game_group_standings add column waug_projection boolean not null default false;
create function private.waug_standing_identity() returns trigger language plpgsql security definer set search_path='' as $$begin new.waug_projection:=private.is_waug_game(new.game_id);return new;end$$;
create trigger waug_standing_identity before insert or update on public.game_group_standings for each row execute function private.waug_standing_identity();
create unique index waug_group_institution_identity_uq on public.game_group_standings(group_id,institution_id) where waug_projection and institution_id is not null;
revoke all on function private.waug_standing_identity() from public,anon,authenticated;
create function private.waug_rank_group(p_group uuid) returns void language plpgsql security definer set search_path='' as $$
declare s public.game_sports%rowtype;g public.game_groups%rowtype;keys jsonb;k text;expr text;sorts text:='';ties text:='true';metric text;slots integer;complete boolean;begin
 select * into g from public.game_groups where id=p_group;select * into s from public.game_sports where id=g.sport_id;
 if not private.is_waug_game(g.game_id) then raise exception 'WAUG group required';end if;
 keys:=coalesce(s.rules->'rank_by',s.rules->'default_rank_by',s.rules->'group_rank_by',s.rules->'team_rank_by');
 -- Existing custom programmes require an explicit choice; do not silently apply football rules.
 if keys is null then keys:='["table_points","score_difference","points_for"]';end if;
 if jsonb_typeof(keys)<>'array' or jsonb_array_length(keys) not between 1 and 10 then raise exception 'Confirm group ranking criteria';end if;
 for k in select value from jsonb_array_elements_text(keys) loop
 metric:=case k when 'points' then 'table_points' when 'match_points' then 'table_points' when 'table_points' then 'table_points' when 'matches_won' then 'won' when 'wins' then 'won' when 'win_loss_record' then 'won' when 'goal_difference' then 'score_difference' when 'points_difference' then 'score_difference' when 'score_difference' then 'score_difference' when 'goals_for' then 'points_for' when 'points_for' then 'points_for' when 'set_difference' then 'set_difference' else null end;
 if metric is not null then expr:='g.'||metric;ties:=ties||' and other.'||metric||'=g.'||metric;
 elsif k in('set_ratio','point_ratio') then
 expr:=case k when 'set_ratio' then 'case when g.sets_against=0 then case when g.sets_for=0 then 0 else 1e20 end else g.sets_for::numeric/g.sets_against end' else 'case when g.points_against=0 then case when g.points_for=0 then 0 else 1e20 end else g.points_for::numeric/g.points_against end' end;
 ties:=ties||' and ('||replace(expr,'g.','other.')||')=('||expr||')';
 elsif k in('head_to_head','head_to_head_points','head_to_head_goal_difference') then
 expr:=format('(select coalesce(sum(%s),0) from public.game_events r join public.game_group_standings other on other.group_id=g.group_id and other.institution_id=case when r.home_institution_id=g.institution_id then r.away_institution_id else r.home_institution_id end where r.group_id=g.group_id and r.verification_status=''official'' and r.published_at is not null and g.institution_id in(r.home_institution_id,r.away_institution_id) and %s)',
 case when k='head_to_head_goal_difference' then 'case when r.home_institution_id=g.institution_id then r.home_score-r.away_score else r.away_score-r.home_score end' else
 'case when r.winner_institution_id=g.institution_id then coalesce((select (rules->>''points_win'')::numeric from public.game_sports where id=r.sport_id),case when greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then 2 else 3 end) when r.winner_institution_id is null and r.home_score=r.away_score then coalesce((select (rules->>''points_draw'')::numeric from public.game_sports where id=r.sport_id),0) else coalesce((select (rules->>''points_loss'')::numeric from public.game_sports where id=r.sport_id),case when greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then 1 else 0 end) end' end,ties);
 else raise exception 'Ranking criterion % requires a confirmed supported calculation',k;end if;
 sorts:=sorts||case when sorts='' then '' else ',' end||'('||expr||') desc';
 end loop;
 execute 'with ranked as(select g.id,dense_rank() over(order by '||sorts||') rank from public.game_group_standings g where group_id=$1) update public.game_group_standings g set rank=r.rank,qualified=false from ranked r where g.id=r.id' using p_group;
 slots:=coalesce(g.qualification_slots,0);
 complete:=exists(select 1 from public.game_events where group_id=p_group) and not exists(select 1 from public.game_events where group_id=p_group and status<>'cancelled' and (status<>'completed' or verification_status<>'official' or published_at is null));
 if slots>0 and complete then
 -- A tie across the cutoff stays unqualified until WAUG resolves it.
 update public.game_group_standings a set qualified=(select count(*) from public.game_group_standings b where b.group_id=p_group and b.rank<=a.rank)<=slots where a.group_id=p_group;
 end if;
end$$;
revoke all on function private.waug_rank_group(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.waug_recalculate(p_event uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.game_events%rowtype; s public.game_sports%rowtype; x jsonb; inst uuid; ath uuid; medal text; nextrow public.game_events%rowtype; win_points numeric; draw_points numeric; loss_points numeric; begin
 select * into e from public.game_events where id=p_event;
 if not private.is_waug_game(e.game_id) then raise exception 'WAUG event required'; end if;
 select * into s from public.game_sports where id=e.sport_id;
 perform set_config('skor.waug_operation','enabled',true);
 delete from public.game_medals where event_id=e.id;
 if e.verification_status='official' and e.published_at is not null and e.is_medal_event then
  for x in select value from jsonb_array_elements(coalesce(e.score_detail->'performances','[]')) loop
   medal:=nullif(x->>'medal',''); if medal is null then continue; end if;
   if medal not in ('gold','silver','bronze') then raise exception 'Invalid medal'; end if;
   ath:=nullif(x->>'athlete_id','')::uuid; inst:=nullif(x->>'institution_id','')::uuid;
   if ath is not null then select institution_id into inst from public.game_athletes where id=ath and game_id=e.game_id; end if;
   if inst is null then raise exception 'Medal recipient institution required'; end if;
   insert into public.game_medals(game_id,sport_id,event_id,institution_id,athlete_id,medal,category,athlete_name,team_name,verification_status,verified_by,verified_at)
   values(e.game_id,e.sport_id,e.id,inst,ath,medal,e.category,(select full_name from public.game_athletes where id=ath),case when ath is null then (select name from public.game_institutions where id=inst) end,'verified',auth.uid(),now());
  end loop;
 end if;
 if e.group_id is not null then
 perform pg_advisory_xact_lock(hashtextextended(e.group_id::text,1));
  if s.scoring_mode='sets' and s.best_of_default=5 and s.rules ?& array['points_win_3_2','points_loss_2_3','points_win_3_0_or_3_1','points_loss_0_3_or_1_3'] then
   win_points:=(s.rules->>'points_win_3_0_or_3_1')::numeric;loss_points:=(s.rules->>'points_loss_0_3_or_1_3')::numeric;draw_points:=0;
  elsif s.rules ?& array['points_win','points_draw','points_loss'] then
   win_points:=(s.rules->>'points_win')::numeric;draw_points:=(s.rules->>'points_draw')::numeric;loss_points:=(s.rules->>'points_loss')::numeric;
  else raise exception 'Confirm the sport standings points rules before publishing group results'; end if;
  delete from public.game_group_standings where group_id=e.group_id and not exists(select 1 from public.game_group_members member where member.group_id=e.group_id and member.institution_id=game_group_standings.institution_id);
  insert into public.game_group_standings(game_id,sport_id,group_id,institution_id,played,won,drawn,lost,points_for,points_against,sets_for,sets_against,table_points)
  select e.game_id,e.sport_id,e.group_id,m.institution_id,count(r.id),count(r.id) filter(where r.winner_institution_id=m.institution_id),count(r.id) filter(where (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score))),count(r.id) filter(where r.winner_institution_id is not null and r.winner_institution_id<>m.institution_id),
  coalesce(sum(case when s.scoring_mode='sets' then (select sum(case when r.home_institution_id=m.institution_id then (u->>'home_score')::numeric else (u->>'away_score')::numeric end) from jsonb_array_elements(coalesce(r.score_detail->'units','[]'))u) else case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end end),0),coalesce(sum(case when s.scoring_mode='sets' then (select sum(case when r.home_institution_id=m.institution_id then (u->>'away_score')::numeric else (u->>'home_score')::numeric end) from jsonb_array_elements(coalesce(r.score_detail->'units','[]'))u) else case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end end),0),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.id is null then 0 when r.winner_institution_id=m.institution_id then case when s.rules ? 'points_win_3_2' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_win_3_2')::numeric else win_points end when (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score)) then draw_points else case when s.rules ? 'points_loss_2_3' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_loss_2_3')::numeric else loss_points end end),0)
  from public.game_group_members m left join public.game_events r on r.group_id=m.group_id and r.verification_status='official' and r.published_at is not null and r.status='completed' and m.institution_id in (r.home_institution_id,r.away_institution_id)
  where m.group_id=e.group_id and m.institution_id is not null group by m.institution_id
 on conflict(group_id,institution_id) where waug_projection and institution_id is not null do update set played=excluded.played,won=excluded.won,drawn=excluded.drawn,lost=excluded.lost,points_for=excluded.points_for,points_against=excluded.points_against,sets_for=excluded.sets_for,sets_against=excluded.sets_against,table_points=excluded.table_points;
  -- Qualification is not assumed. WAUG must confirm tie and qualification rules.
  perform private.waug_rank_group(e.group_id);
 end if;
 if e.next_event_id is not null then
  select * into nextrow from public.game_events where id=e.next_event_id for update;
  if nextrow.game_id<>e.game_id or nextrow.sport_id<>e.sport_id then raise exception 'Invalid bracket destination'; end if;
  if nextrow.status not in ('scheduled','upcoming') or nextrow.verification_status not in ('draft','corrected') then raise exception 'Next round already started. Resolve the downstream result before correcting this bracket'; end if;
  if e.next_slot not in ('home','away') then raise exception 'Bracket slot must be home or away'; end if;
  if e.next_slot='home' then
   update public.game_events set home_institution_id=case when e.verification_status='official' and e.published_at is not null then e.winner_institution_id end,home_athlete_id=case when e.verification_status='official' and e.published_at is not null then e.winner_athlete_id end,home_name=case when e.verification_status='official' and e.published_at is not null then coalesce((select full_name from public.game_athletes where id=e.winner_athlete_id),(select name from public.game_institutions where id=e.winner_institution_id)) end where id=nextrow.id;
  else
   update public.game_events set away_institution_id=case when e.verification_status='official' and e.published_at is not null then e.winner_institution_id end,away_athlete_id=case when e.verification_status='official' and e.published_at is not null then e.winner_athlete_id end,away_name=case when e.verification_status='official' and e.published_at is not null then coalesce((select full_name from public.game_athletes where id=e.winner_athlete_id),(select name from public.game_institutions where id=e.winner_institution_id)) end where id=nextrow.id;
  end if;
  perform private.waug_audit(e.game_id,'events',nextrow.id,'bracket_recalculation',to_jsonb(nextrow),(select to_jsonb(t) from public.game_events t where id=nextrow.id),'Source result publication or correction');
 end if;
perform private.waug_recalculate_extensions(e.id);
end $function$;
-- WAUG multi-sport statistics use their official Games projection; legacy football aggregation remains unchanged elsewhere.
create or replace view public.season_match_player_statistics with(security_invoker=true) as  WITH eligible AS (
         SELECT e_1.id,
            e_1.match_id,
            e_1.tournament_id,
            e_1.season_id,
            e_1.competition_id,
            e_1.team_id,
            e_1.player_id,
            e_1.profile_id,
            e_1.player_name,
            e_1.event_type,
            e_1.minute,
            e_1.related_player_id,
            e_1.related_player_name,
            e_1.status,
            e_1.created_by,
            e_1.created_at,
            e_1.event_second,
            e_1.period,
            e_1.source_event_id,
            e_1.source_system,
            e_1.event_outcome,
            e_1.event_value,
            e_1.position_x,
            e_1.position_y,
            e_1.metadata,
            e_1.updated_at,
            e_1.mutation_id,
            e_1.updated_by,
            e_1.correction_reason,
            e_1.official_visibility,
            m.season_id AS match_season_id,
            m.competition_id AS match_competition_id,
            m.tournament_id AS match_tournament_id,
            lower(regexp_replace(regexp_replace(TRIM(BOTH FROM COALESCE(e_1.player_name, ''::text)), '^#?[0-9]+[[:space:]]+'::text, ''::text), '[[:space:]]+'::text, ' '::text, 'g'::text)) AS clean_name
           FROM match_events e_1
             JOIN matches m ON m.id = e_1.match_id
          WHERE (lower(COALESCE(e_1.status, 'approved'::text)) = ANY (ARRAY['approved'::text, 'confirmed'::text, 'published'::text])) AND (lower(m.status) = ANY (ARRAY['completed'::text, 'finished'::text, 'ended'::text, 'full_time'::text, 'full time'::text, 'ft'::text])) AND m.season_id IS NOT NULL AND m.waug_event_id IS NULL AND e_1.team_id IS NOT NULL
        ), events AS (
         SELECT COALESCE(eligible.match_season_id, eligible.season_id) AS season_id,
            COALESCE(eligible.match_competition_id, eligible.competition_id) AS competition_id,
            COALESCE(eligible.match_tournament_id, eligible.tournament_id) AS tournament_id,
            eligible.team_id,
            COALESCE(NULLIF(eligible.profile_id, ''::text), NULLIF(eligible.player_id, ''::text), (('name:'::text || eligible.team_id) || ':'::text) || eligible.clean_name) AS player_id,
            max(regexp_replace(regexp_replace(TRIM(BOTH FROM eligible.player_name), '^#?[0-9]+[[:space:]]+'::text, ''::text), '[[:space:]]+'::text, ' '::text, 'g'::text)) AS player_name,
            count(*) FILTER (WHERE lower(eligible.event_type) = ANY (ARRAY['goal'::text, 'penalty_goal'::text])) AS goals,
            count(*) FILTER (WHERE lower(eligible.event_type) = 'assist'::text) AS assists,
            count(*) FILTER (WHERE lower(eligible.event_type) = ANY (ARRAY['yellow_card'::text, 'yellow'::text])) AS yellow_cards,
            count(*) FILTER (WHERE lower(eligible.event_type) = ANY (ARRAY['red_card'::text, 'red'::text])) AS red_cards,
            count(*) FILTER (WHERE lower(eligible.event_type) = 'substitution'::text) AS substitutions_in
           FROM eligible
          WHERE eligible.clean_name <> ''::text OR eligible.profile_id IS NOT NULL OR eligible.player_id IS NOT NULL
          GROUP BY (COALESCE(eligible.match_season_id, eligible.season_id)), (COALESCE(eligible.match_competition_id, eligible.competition_id)), (COALESCE(eligible.match_tournament_id, eligible.tournament_id)), eligible.team_id, (COALESCE(NULLIF(eligible.profile_id, ''::text), NULLIF(eligible.player_id, ''::text), (('name:'::text || eligible.team_id) || ':'::text) || eligible.clean_name))
        ), appearances AS (
         SELECT appearances_source.season_id,
            appearances_source.competition_id,
            appearances_source.tournament_id,
            appearances_source.team_id,
            appearances_source.player_id,
            count(DISTINCT appearances_source.match_id) AS appearances
           FROM ( SELECT m.id AS match_id,
                    m.season_id,
                    m.competition_id,
                    m.tournament_id,
                    l.team_id,
                    COALESCE(NULLIF(l.player_id, ''::text), (('name:'::text || l.team_id) || ':'::text) || lower(regexp_replace(TRIM(BOTH FROM l.display_name), '[[:space:]]+'::text, ' '::text, 'g'::text))) AS player_id
                   FROM match_lineup_players l
                     JOIN matches m ON m.id = l.match_id
                  WHERE (lower(m.status) = ANY (ARRAY['completed'::text, 'finished'::text, 'ended'::text, 'full_time'::text, 'full time'::text, 'ft'::text])) AND m.season_id IS NOT NULL AND m.waug_event_id IS NULL AND (l.is_starting OR l.subbed_in_minute IS NOT NULL)
                UNION ALL
                 SELECT eligible.match_id,
                    eligible.match_season_id,
                    eligible.match_competition_id,
                    eligible.match_tournament_id,
                    eligible.team_id,
                    COALESCE(NULLIF(eligible.profile_id, ''::text), NULLIF(eligible.player_id, ''::text), (('name:'::text || eligible.team_id) || ':'::text) || eligible.clean_name) AS "coalesce"
                   FROM eligible
                  WHERE lower(eligible.event_type) = 'substitution'::text AND eligible.clean_name <> ''::text) appearances_source
          GROUP BY appearances_source.season_id, appearances_source.competition_id, appearances_source.tournament_id, appearances_source.team_id, appearances_source.player_id
        )
 SELECT COALESCE(e.season_id, a.season_id) AS season_id,
    COALESCE(e.competition_id, a.competition_id) AS competition_id,
    COALESCE(e.tournament_id, a.tournament_id) AS tournament_id,
    COALESCE(e.team_id, a.team_id) AS team_id,
    COALESCE(e.player_id, a.player_id) AS player_id,
    COALESCE(e.player_name, pp.full_name, 'Player'::text) AS player_name,
    COALESCE(e.goals, 0::bigint) AS goals,
    COALESCE(e.assists, 0::bigint) AS assists,
    COALESCE(a.appearances, 0::bigint) AS appearances,
    COALESCE(e.yellow_cards, 0::bigint) AS yellow_cards,
    COALESCE(e.red_cards, 0::bigint) AS red_cards,
    COALESCE(e.substitutions_in, 0::bigint) AS substitutions_in
   FROM events e
     FULL JOIN appearances a USING (season_id, competition_id, tournament_id, team_id, player_id)
     LEFT JOIN player_profiles pp ON pp.id = COALESCE(e.player_id, a.player_id);
