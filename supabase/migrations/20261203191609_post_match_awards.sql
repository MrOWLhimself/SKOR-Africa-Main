alter table public.matches add column if not exists awarded_decision jsonb;
create table private.post_match_awards (
 id uuid primary key default gen_random_uuid(), request_id uuid unique not null,
 match_id text not null references public.matches(id), winner_team_id text not null,
 reason text not null, note text, actor_id uuid not null, created_at timestamptz not null default now(),
 before_match jsonb not null, home_score integer not null, away_score integer not null
);
alter table private.post_match_awards enable row level security;
revoke all on private.post_match_awards from public,anon,authenticated;
create unique index post_match_awards_match on private.post_match_awards(match_id);

create function public.award_played_match(p_match_id text,p_winner_team_id text,p_reason text,p_note text,p_request_id uuid,p_expected_home integer,p_expected_away integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; a private.post_match_awards%rowtype; h integer; aw integer; d jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or not coalesce(private.can_manage_tournament(m.tournament_id),false) then raise exception 'Only the competition organiser can award this match'; end if;
 select * into a from private.post_match_awards where request_id=p_request_id;
 if found then
  if a.match_id<>p_match_id or a.winner_team_id is distinct from p_winner_team_id or a.reason is distinct from p_reason or a.note is distinct from nullif(trim(p_note),'') then raise exception 'Request identifier already used'; end if;
  return jsonb_build_object('home_score',a.home_score,'away_score',a.away_score,'repeated',true);
 end if;
 if m.waug_event_id is not null or coalesce(nullif(lower(m.sport),''),(select nullif(lower(sport),'') from public.tournaments where id=m.tournament_id),'football')<>'football'
 or exists(select 1 from public.sport_engine_events where match_id=m.id) then raise exception 'This action is for football matches'; end if;
 if lower(coalesce(m.status,'')) not in ('completed','ended','finished','full_time','full time','full-time','ft','closed') or lower(coalesce(m.result_type,'')) in ('walkover','awarded') then raise exception 'Select a completed, played match without an existing award'; end if;
 if m.home_score is null or m.away_score is null or (m.home_score,m.away_score) is distinct from (p_expected_home,p_expected_away) then raise exception 'The score has changed. Refresh and review it again'; end if;
 if p_request_id is null or p_winner_team_id is null or m.home_team_id is null or m.away_team_id is null or m.home_team_id=m.away_team_id or p_winner_team_id not in(m.home_team_id,m.away_team_id) then raise exception 'Select the team receiving the win'; end if;
 if p_reason is null or p_reason not in ('Ineligible player','Suspended player','False player identity','Disciplinary ruling') or length(coalesce(p_note,''))>2000 then raise exception 'Select a reason and keep notes under 2000 characters'; end if;
 h:=case when p_winner_team_id=m.home_team_id then 3 else 0 end; aw:=3-h;
 if (p_winner_team_id=m.home_team_id and m.home_score-m.away_score>=3) or (p_winner_team_id=m.away_team_id and m.away_score-m.home_score>=3) then h:=m.home_score;aw:=m.away_score;end if;
 insert into private.post_match_awards(request_id,match_id,winner_team_id,reason,note,actor_id,before_match,home_score,away_score)
 values(p_request_id,m.id,p_winner_team_id,p_reason,nullif(trim(p_note),''),auth.uid(),to_jsonb(m),h,aw) returning * into a;
 d:=jsonb_build_object('id',a.id,'reason',p_reason,'original_home_score',m.home_score,'original_away_score',m.away_score,'decided_at',a.created_at);
 update public.matches set home_score=h,away_score=aw,result_type='awarded',awarded_decision=d,
 status='Completed',publication_status='PUBLISHED',final_score_confirmation_status='CONFIRMED',
 final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),official_verified_lock=true,locked=true,
 result_under_review=false,match_clock_running=false,match_clock_anchor_at=null,
 went_to_pens=false,home_score_pens=null,away_score_pens=null,home_penalty_score=null,away_penalty_score=null,penalty_kicks=null,
 updated_at=now() where id=m.id;
 return d||jsonb_build_object('home_score',h,'away_score',aw);
end $$;
revoke all on function public.award_played_match(text,text,text,text,uuid,integer,integer) from public,anon;
grant execute on function public.award_played_match(text,text,text,text,uuid,integer,integer) to authenticated;

create function private.guard_post_match_award() returns trigger language plpgsql security definer set search_path='' as $$
declare a private.post_match_awards%rowtype;
begin
 select * into a from private.post_match_awards where match_id=case when tg_op='DELETE' then old.id else new.id end;
 if tg_op='DELETE' then
  if found then raise exception 'An awarded match must retain its decision history';end if;
  return old;
 end if;
 if found then
  if (new.home_score,new.away_score,new.home_team_id,new.away_team_id,new.tournament_id,new.result_type,new.status,new.publication_status)
   is distinct from (a.home_score,a.away_score,a.before_match->>'home_team_id',a.before_match->>'away_team_id',a.before_match->>'tournament_id','awarded','Completed','PUBLISHED')
   or new.awarded_decision is distinct from jsonb_build_object('id',a.id,'reason',a.reason,'original_home_score',(a.before_match->>'home_score')::integer,'original_away_score',(a.before_match->>'away_score')::integer,'decided_at',a.created_at)
   or coalesce(new.went_to_pens,false) then raise exception 'This result has a recorded disciplinary decision and cannot be overwritten';end if;
 elsif new.awarded_decision is not null or lower(coalesce(new.result_type,''))='awarded' then
  raise exception 'Use Award match to record a disciplinary decision';
 end if;
 return new;
end $$;
create trigger zzzz_guard_post_match_award before insert or update or delete on public.matches for each row execute function private.guard_post_match_award();
revoke all on function private.guard_post_match_award() from public,anon,authenticated;
-- Player clean sheets use the score played, not the administrative score.
do $$
declare d text;
begin
 select pg_get_functiondef('public.recalculate_tournament_player_advanced_stats(text)'::regprocedure) into d;
 d:=replace(d,'coalesce(m.away_score,0)=0','coalesce((m.awarded_decision->>''original_away_score'')::integer,m.away_score,0)=0');
 d:=replace(d,'coalesce(m.home_score,0)=0','coalesce((m.awarded_decision->>''original_home_score'')::integer,m.home_score,0)=0');
 execute d;
end $$;
notify pgrst,'reload schema';
