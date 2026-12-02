-- Edition-specific duplicate protection. No uniqueness changes to existing competitions.
do $$declare g uuid;begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 execute format('create unique index waug_institution_name_uq on public.game_institutions(lower(trim(name))) where game_id=%L::uuid',g);
 execute format('create unique index waug_athlete_identity_uq on public.game_athletes(sport_person_id) where sport_person_id is not null and game_id=%L::uuid',g);
 execute format('create unique index waug_athlete_name_institution_uq on public.game_athletes(institution_id,lower(trim(full_name))) where game_id=%L::uuid',g);
 execute format('create unique index waug_sport_slug_uq on public.game_sports(lower(trim(slug))) where game_id=%L::uuid',g);
 execute format('create unique index waug_event_identity_uq on public.game_events(sport_id,lower(trim(title)),event_date,start_time,coalesce(stage,''''),coalesce(category,''''),coalesce(gender,'''')) nulls not distinct where game_id=%L::uuid',g);
 execute format('create unique index waug_medal_recipient_uq on public.game_medals(event_id,institution_id,coalesce(athlete_id,''00000000-0000-0000-0000-000000000000''::uuid),medal) where game_id=%L::uuid',g);
end$$;
create function private.waug_result_quality_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare expected uuid;begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 if new.winner_institution_id is not null and not exists(select 1 from public.game_event_participants where event_id=new.id and institution_id=new.winner_institution_id) then raise exception 'Winner must be an entered participant';end if;
 if new.winner_athlete_id is not null and not exists(select 1 from public.game_event_participants where event_id=new.id and athlete_id=new.winner_athlete_id) then raise exception 'Winner must be an entered athlete';end if;
 if new.event_type='team' and new.home_score is not null and new.away_score is not null then
 expected:=case when new.home_score>new.away_score then new.home_institution_id when new.away_score>new.home_score then new.away_institution_id else null end;
 if new.winner_institution_id is distinct from expected and coalesce(new.result_method,'') not in ('walkover','disqualification') then raise exception 'Winner does not match the entered score';end if;
 end if;
 if new.verification_status='official' and new.published_at is not null then
  if new.status<>'completed' then raise exception 'Only completed events can be published';end if;
  if new.event_type='team' and (new.home_score is null or new.away_score is null or new.home_institution_id is null or new.away_institution_id is null) then raise exception 'Team results require both institutions and scores';end if;
  if exists(select 1 from public.game_event_participants ep join public.game_athletes a on a.id=ep.athlete_id where ep.event_id=new.id and a.registration_status<>'approved') then raise exception 'Confirm athlete registration before publishing a result';end if;
  if new.is_medal_event and not exists(select 1 from jsonb_array_elements(coalesce(new.score_detail->'performances','[]')) p where nullif(p->>'medal','') is not null) then raise exception 'Medal event requires its approved podium before publication';end if;
 end if;
 return new;
end$$;
create trigger zzz_waug_result_quality before update on public.game_events for each row execute function private.waug_result_quality_guard();
revoke all on function private.waug_result_quality_guard() from public;
