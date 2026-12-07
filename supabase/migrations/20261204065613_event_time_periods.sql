-- Normalise football event periods without changing the match clock.
create or replace function private.event_period_from_time(p_minute integer, p_half integer, p_extra integer, p_period text, p_added integer default 0)
returns text language plpgsql immutable set search_path='' as $$
declare h integer:=coalesce(nullif(p_half,0),45); x integer:=coalesce(nullif(p_extra,0),15); pr text:=upper(regexp_replace(coalesce(p_period,''),'[ -]+','_','g'));
begin
 if p_minute is null or p_minute<0 then return p_period; end if;
 if p_minute<h then return 'FIRST_HALF'; end if;
 if p_minute=h then
  if pr in ('HALF_TIME','HALFTIME') then return 'HALF_TIME'; end if;
  if pr in ('SECOND_HALF','2ND_HALF') and p_added=0 then return 'SECOND_HALF'; end if;
  return 'FIRST_HALF';
 end if;
 if pr in ('FIRST_HALF','1ST_HALF') and p_added>0 then return 'FIRST_HALF'; end if;
 if p_minute<=2*h then return 'SECOND_HALF'; end if;
 if pr in ('SECOND_HALF','2ND_HALF','FULL_TIME') then return 'SECOND_HALF'; end if;
 if pr in ('PENALTY_SHOOTOUT','PENALTIES') then return 'PENALTY_SHOOTOUT'; end if;
 if pr='EXTRA_TIME_FIRST_HALF' and p_added>0 then return pr; end if;
 if p_minute<=2*h+x then return 'EXTRA_TIME_FIRST_HALF'; end if;
 return 'EXTRA_TIME_SECOND_HALF';
end $$;
revoke all on function private.event_period_from_time(integer,integer,integer,text,integer) from public,anon,authenticated;

create or replace function private.normalise_football_event_period()
returns trigger language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; h integer; x integer:=15; pr text; added integer:=0; sport_name text; changed_time boolean:=false;
begin
 select * into m from public.matches where id=new.match_id;
 if not found or m.waug_event_id is not null then return new; end if;
 select coalesce(nullif(m.sport,''),nullif(t.sport,''),'football'), coalesce(nullif(m.period_duration_minutes,0),nullif(t.period_duration_minutes,0),45), coalesce(nullif(t.extra_time_period_minutes,0),15)
 into sport_name,h,x from public.tournaments t where t.id=m.tournament_id;
 if not found then sport_name:=coalesce(nullif(m.sport,''),'football'); h:=coalesce(nullif(m.period_duration_minutes,0),45); x:=15; end if;
 if lower(sport_name) not in ('football','soccer','futsal') or new.minute is null then return new; end if;
 -- Clock markers describe transitions, not actions in play.
 if lower(coalesce(new.event_type,'')) in ('kickoff','kick_off','half_time','second_half_start','full_time','period_change','extra_time_start','extra_time_break','extra_time_second_half_start','penalty_shootout_start','suspended','resumed') then return new; end if;
 pr:=new.period;
 if coalesce(new.metadata->>'stoppage_time',new.metadata->>'added_time','') ~ '^\d{1,3}$' then added:=coalesce(new.metadata->>'stoppage_time',new.metadata->>'added_time')::integer; end if;
 if tg_op='UPDATE' then
  changed_time:=new.minute is distinct from old.minute;
  if changed_time and new.period is not distinct from old.period and added=0 then pr:=null; end if;
 end if;
 -- A live first-half event beyond the normal boundary is added time.
 -- Retain that information when it is later re-saved without a time edit.
 if not changed_time and upper(replace(coalesce(pr,''),' ','_')) in ('FIRST_HALF','1ST_HALF') and new.minute>h and
    (tg_op='UPDATE' or upper(replace(coalesce(m.match_period,''),' ','_')) in ('FIRST_HALF','1ST_HALF')) then added:=greatest(added,1); end if;
 -- Likewise, a late correction during the second half beyond regulation is added time, not extra time.
 if pr is null and new.minute>2*h and upper(replace(coalesce(m.match_period,''),' ','_')) in ('SECOND_HALF','2ND_HALF') then pr:='SECOND_HALF'; end if;
 new.period:=private.event_period_from_time(new.minute,h,x,pr,added);
 return new;
end $$;
revoke all on function private.normalise_football_event_period() from public,anon,authenticated;
create trigger a_01_event_time_period before insert or update of minute,period,metadata,match_id on public.match_events
for each row execute function private.normalise_football_event_period();
