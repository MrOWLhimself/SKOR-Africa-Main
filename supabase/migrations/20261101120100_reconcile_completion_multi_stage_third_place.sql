-- reconcile_tournament_completion now closes multi-stage tournaments (qualifying/groups -> knockout) like cups,
-- and records the third-place team from a completed third-place match. Applied as a patch of the live definition.
-- Tested (rolled back) on 1xCup: with the final published it returns Tonic FC / Young Strikers FC, third JP Young Stars FC.
do $$
declare d text; a text;
begin
 d := pg_get_functiondef('public.reconcile_tournament_completion(text)'::regprocedure);
 if position('multi%stage%' in d)>0 then return; end if;
 a := $q$or lower(coalesce(v_t.tournament_type,'')) like '%cup%';$q$;
 if position(a in d)=0 then raise exception 'pattern 1 not found'; end if;
 d := replace(d, a, $q$or lower(coalesce(v_t.tournament_type,'')) like '%cup%' or lower(coalesce(v_t.tournament_type,'')) like 'multi%stage%';$q$);
 a := $q$v_now timestamptz:=now();$q$;
 if position(a in d)=0 then raise exception 'pattern 2 not found'; end if;
 d := replace(d, a, $q$v_now timestamptz:=now(); v_tp public.matches%rowtype; v_third_name text;$q$);
 a := $q$  update public.tournaments set champion_team_id=v_champion_id,champion_team_name=v_champion_name,runner_up_team_name=v_runner_name,$q$;
 if position(a in d)=0 then raise exception 'pattern 3 not found'; end if;
 d := replace(d, a, $q$  if v_is_cup then
    select * into v_tp from public.matches where tournament_id=v_t.id and lower(coalesce(status,'')) in ('completed','finished','full time','full-time','ended') and (lower(coalesce(round_name,'')) like '%third%' or lower(coalesce(round_name,'')) like '%3rd%' or lower(coalesce(round_name,'')) like '%bronze%') order by coalesce(match_date,current_date) desc,updated_at desc limit 1;
    if found then
      if coalesce(v_tp.home_score,0)>coalesce(v_tp.away_score,0) then v_third_name:=v_tp.home_team_name;
      elsif coalesce(v_tp.away_score,0)>coalesce(v_tp.home_score,0) then v_third_name:=v_tp.away_team_name;
      elsif coalesce(v_tp.home_score_pens,v_tp.home_penalty_score,-1)>coalesce(v_tp.away_score_pens,v_tp.away_penalty_score,-1) then v_third_name:=v_tp.home_team_name;
      elsif coalesce(v_tp.away_score_pens,v_tp.away_penalty_score,-1)>coalesce(v_tp.home_score_pens,v_tp.home_penalty_score,-1) then v_third_name:=v_tp.away_team_name; end if;
    end if;
  end if;
  update public.tournaments set third_place_team_name=coalesce(v_third_name,third_place_team_name),champion_team_id=v_champion_id,champion_team_name=v_champion_name,runner_up_team_name=v_runner_name,$q$);
 execute d;
end $$;
