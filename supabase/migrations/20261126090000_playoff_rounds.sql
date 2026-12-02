-- v325: playoffs can have more than one round.
-- Example: 12 teams play 6 playoff games; the 6 winners meet again in 3 games (winner of playoff 1 v winner of
-- playoff 2, 3 v 4, 5 v 6) and only those 3 winners go to the quarter-finals. Each table's rules can now say
-- "playoff_rounds": 1 (as before), 2, 3 or 4. Playoff rounds are numbered 0, 1, ... and the knockout starts after
-- them; with one playoff round nothing changes. Winners advance through the existing automatic advancement.
-- Safe to re-run.

do $$
declare v text; n text;
  procedure_patch text[][] := array[
    -- 1. variables
    array['fixture_count integer:=0; third boolean;',
          'fixture_count integer:=0; third boolean; pr integer; maxpr integer:=1; prev jsonb; nxt jsonb; k integer; need integer;'],
    -- 2. how many playoff rounds the longest table has (the knockout starts after them)
    array[$a$third:=coalesce((p_plan->>'third_place')::boolean,false);$a$,
          $b$third:=coalesce((p_plan->>'third_place')::boolean,false);
 select greatest(1,coalesce(max(coalesce((x->>'playoff_rounds')::integer,1)) filter (where coalesce((x->>'playoff_rank_start')::integer,0)>0 or coalesce((x->>'playoff_rank_end')::integer,0)>0),1)) into maxpr from jsonb_array_elements(p_plan->'scopes') x;
 if maxpr>4 then raise exception 'Choose 1 to 4 playoff rounds';end if;$b$],
    -- 3. first-round playoff winners are collected per table
    array[$a$ranks:='{}';$a$, $b$ranks:='{}'; prev:='[]';$b$],
    array[$a$'round',0,'slot',po,'round_name','Playoffs',$a$, $b$'round',0,'slot',po,'round_name',case when maxpr>1 then 'Playoffs round 1' else 'Playoffs' end,$b$],
    array[$a$entrants:=entrants||jsonb_build_array(jsonb_build_object('winner',key));$a$, $b$prev:=prev||jsonb_build_array(jsonb_build_object('winner',key));$b$],
    -- 4. later playoff rounds: winner PO1 v winner PO2, PO3 v PO4, ...; only the last round's winners qualify
    array[$a$if cardinality(ranks)<>last_rank-first_rank+1 then raise exception 'Every playoff position must be paired';end if;$a$,
          $b$if cardinality(ranks)<>last_rank-first_rank+1 then raise exception 'Every playoff position must be paired';end if;
  pr:=coalesce((g->>'playoff_rounds')::integer,1);
  if pr<1 or pr>4 then raise exception 'Choose 1 to 4 playoff rounds';end if;
  need:=power(2,pr-1)::integer;
  if mod(jsonb_array_length(prev),need)<>0 then raise exception 'With % playoff rounds the first playoff round needs a multiple of % games',pr,need;end if;
  for k in 1..pr-1 loop
   nxt:='[]';
   for i in 0..jsonb_array_length(prev)/2-1 loop
    po:=po+1;key:='PO'||po;
    nodes:=nodes||jsonb_build_array(jsonb_build_object('key',key,'round',k,'slot',po,'round_name','Playoffs round '||(k+1),'home',prev->(i*2),'away',prev->(i*2+1)));
    nxt:=nxt||jsonb_build_array(jsonb_build_object('winner',key));
   end loop;
   prev:=nxt;
  end loop;
  entrants:=entrants||prev;$b$],
    -- 5. the organiser's first knockout round comes after the playoff rounds
    array[$a$where (value->>'round')::integer=1 order by (value->>'slot')::integer$a$, $b$where (value->>'round')::integer=maxpr order by (value->>'slot')::integer$b$],
    array['size:=n;r:=1;', 'size:=n;r:=maxpr;']
  ];
  i int;
begin
  v := pg_get_functiondef('private.create_progression_bracket_v188(text,jsonb)'::regprocedure);
  if position('maxpr' in v) > 0 then raise notice 'already supports playoff rounds'; return; end if;
  n := v;
  for i in 1..array_length(procedure_patch, 1) loop
    if position(procedure_patch[i][1] in n) = 0 then raise exception 'create_progression_bracket_v188: part % not found; not patched', i; end if;
    n := replace(n, procedure_patch[i][1], procedure_patch[i][2]);
  end loop;
  execute n;
end $$;

-- Check: the bracket builder supports playoff rounds.
select position('maxpr' in pg_get_functiondef('private.create_progression_bracket_v188(text,jsonb)'::regprocedure)) > 0 as playoff_rounds_supported;
