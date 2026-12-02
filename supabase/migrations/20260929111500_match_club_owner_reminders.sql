create or replace function private.enqueue_match_manager_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare m record; v_kickoff timestamptz; v_zone text; v_uid uuid; v_email text; v_count integer:=0; v_key text;
begin
  for m in select x.*,coalesce(t.timezone,c.timezone,'Africa/Lagos') timezone
    from public.matches x left join public.tournaments t on t.id=x.tournament_id
    left join public.competitions c on c.id=coalesce(x.competition_id,t.competition_id)
    where x.match_date between current_date and current_date+2
      and lower(coalesce(x.status,'')) not in ('completed','finished','full_time','ft','cancelled','canceled','postponed')
      and coalesce(x.match_time,'') ~* '^(([01]?[0-9]|2[0-3]):[0-5][0-9]|(0?[1-9]|1[0-2]):[0-5][0-9] ?[AP]M)$'
      and x.match_time not in ('00:00','0:00')
  loop
    begin
      v_zone:=case when exists(select 1 from pg_catalog.pg_timezone_names z where z.name=m.timezone) then m.timezone else 'Africa/Lagos' end;
      v_kickoff:=(m.match_date+m.match_time::time) at time zone v_zone;
    exception when others then continue; end;
    if v_kickoff<=now()+interval '1 hour' or v_kickoff>now()+interval '24 hours' then continue; end if;
    for v_uid in
      select distinct raw.uid::uuid from (
        select tm.manager_user_id uid from public.teams tm where tm.id in (m.home_team_id,m.away_team_id)
        union all select tr.manager_user_id from public.team_registrations tr where tr.team_id in (m.home_team_id,m.away_team_id)
        union all select cr.user_id from public.club_roles cr where cr.club_id in (m.home_club_id,m.away_club_id)
          and lower(coalesce(cr.status,''))='active' and lower(coalesce(cr.role,'')) in ('owner','manager','admin','coach')
        union all select cl.owner_user_id from public.clubs cl where cl.id in (m.home_club_id,m.away_club_id)
      ) raw where raw.uid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    loop
      select email into v_email from auth.users where id=v_uid and deleted_at is null;
      if v_email is null then continue; end if;
      v_key:='match-reminder:'||m.id||':'||v_uid::text||':'||to_char(v_kickoff at time zone 'UTC','YYYYMMDDHH24MI');
      insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
        values(v_key,'match_reminder',v_uid,v_email,
          'Match tomorrow: '||coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away'),
          'Your match is scheduled for '||to_char(v_kickoff at time zone v_zone,'FMDay, FMDD FMMonth at HH12:MI AM')||' ('||v_zone||'). Open Match Center: https://skor.africa/match-day?match='||m.id,
          '/match-day?match='||m.id)
        on conflict(event_key) do nothing;
      if found then
        insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id)
          values(v_uid,'match_reminder','Match coming up',coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away')||' starts within 24 hours.',
            '/match-day?match='||m.id,'match',m.id);
        v_count:=v_count+1;
      end if;
    end loop;
  end loop;
  return v_count;
end $$;
