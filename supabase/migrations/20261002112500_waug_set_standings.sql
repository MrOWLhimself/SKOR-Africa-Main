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
  if s.scoring_mode='sets' and s.best_of_default=5 and s.rules ?& array['points_win_3_2','points_loss_2_3','points_win_3_0_or_3_1','points_loss_0_3_or_1_3'] then
   win_points:=(s.rules->>'points_win_3_0_or_3_1')::numeric;loss_points:=(s.rules->>'points_loss_0_3_or_1_3')::numeric;draw_points:=0;
  elsif s.rules ?& array['points_win','points_draw','points_loss'] then
   win_points:=(s.rules->>'points_win')::numeric;draw_points:=(s.rules->>'points_draw')::numeric;loss_points:=(s.rules->>'points_loss')::numeric;
  else raise exception 'Confirm the sport standings points rules before publishing group results'; end if;
  delete from public.game_group_standings where group_id=e.group_id;
  insert into public.game_group_standings(game_id,sport_id,group_id,institution_id,played,won,drawn,lost,points_for,points_against,sets_for,sets_against,table_points)
  select e.game_id,e.sport_id,e.group_id,m.institution_id,count(r.id),count(r.id) filter(where r.winner_institution_id=m.institution_id),count(r.id) filter(where (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score))),count(r.id) filter(where r.winner_institution_id is not null and r.winner_institution_id<>m.institution_id),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.home_institution_id=m.institution_id then r.home_score else r.away_score end),0),coalesce(sum(case when r.home_institution_id=m.institution_id then r.away_score else r.home_score end),0),
  coalesce(sum(case when r.id is null then 0 when r.winner_institution_id=m.institution_id then case when s.rules ? 'points_win_3_2' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_win_3_2')::numeric else win_points end when (r.result_method in ('draw','tie') or (r.winner_institution_id is null and r.home_score=r.away_score)) then draw_points else case when s.rules ? 'points_loss_2_3' and greatest(r.home_score,r.away_score)=3 and least(r.home_score,r.away_score)=2 then (s.rules->>'points_loss_2_3')::numeric else loss_points end end),0)
  from public.game_group_members m left join public.game_events r on r.group_id=m.group_id and r.verification_status='official' and r.published_at is not null and r.status='completed' and m.institution_id in (r.home_institution_id,r.away_institution_id)
  where m.group_id=e.group_id and m.institution_id is not null group by m.institution_id;
  -- Qualification is not assumed. WAUG must confirm tie and qualification rules.
  with ranked as(select id,dense_rank() over(order by table_points desc,score_difference desc,points_for desc) r from public.game_group_standings where group_id=e.group_id)
  update public.game_group_standings t set rank=r.r,qualified=false from ranked r where t.id=r.id;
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
end $function$
