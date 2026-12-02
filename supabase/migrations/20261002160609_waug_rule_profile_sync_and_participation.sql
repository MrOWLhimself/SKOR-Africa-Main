create function private.waug_rule_profile_boundary() returns trigger language plpgsql security definer set search_path='' as $$begin
 if (tg_op<>'DELETE' and new.profile_type='waug_programme') or (tg_op<>'INSERT' and old.profile_type='waug_programme') then
 if coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Manage WAUG rules from Games operations' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;
create trigger waug_rule_profile_boundary before insert or update or delete on public.sport_rule_profiles for each row execute function private.waug_rule_profile_boundary();
create function private.waug_programme_rules_sync() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;v numeric;begin
 if not private.is_waug_game(new.game_id) or old.rule_profile_id is null then return new;end if;
 if new.platform_sport_id is distinct from old.platform_sport_id or new.sport_engine_id is distinct from old.sport_engine_id or new.rule_profile_id is distinct from old.rule_profile_id or new.engine_binding_id is distinct from old.engine_binding_id then raise exception 'A linked programme cannot change its sport identity. Create a separate programme';end if;
 if new.rules is distinct from old.rules or new.scoring_mode is distinct from old.scoring_mode or new.participant_mode is distinct from old.participant_mode or new.best_of_default is distinct from old.best_of_default then
 if exists(select 1 from public.game_events where sport_id=new.id and verification_status in('submitted','verified','official')) then raise exception 'Retract and resolve submitted results before changing the programme rules';end if;
 for k in select unnest(array['points_win','points_draw','points_loss','points_win_3_2','points_loss_2_3','points_win_3_0_or_3_1','points_loss_0_3_or_1_3']) loop
 if new.rules?k then v:=(new.rules->>k)::numeric;if v::text in('NaN','Infinity','-Infinity') or v<0 or v>100 then raise exception 'Invalid table points';end if;end if;
 end loop;
 update public.sport_rule_profiles set rules=new.rules,scoring_mode=new.scoring_mode,participant_mode=new.participant_mode,best_of_default=new.best_of_default,version=version+1,revision_notes='Audited WAUG programme rule update from Games operations' where id=new.rule_profile_id and profile_type='waug_programme';
 if not found then raise exception 'WAUG programme rule profile required';end if;
 end if;
 return new;
end$$;
create trigger waug_programme_rules_sync before update on public.game_sports for each row execute function private.waug_programme_rules_sync();
revoke all on function private.waug_rule_profile_boundary(),private.waug_programme_rules_sync() from public,anon,authenticated;

create or replace view private.waug_athlete_event_statistics with(security_invoker=true) as  SELECT e.game_id,
    e.sport_id,
    e.id AS event_id,
    l.waug_athlete_id AS athlete_id,
    a.sport_person_id,
    l.team_id,
    a.institution_id,
    (EXISTS ( SELECT 1
           FROM match_events outgoing
          WHERE outgoing.match_id = m.id AND outgoing.waug_related_athlete_id = a.id AND outgoing.event_type = 'substitution'::text AND outgoing.status = 'approved'::text)) OR count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['appearance'::text, 'own_goal'::text, 'substitution'::text, 'goal'::text, 'penalty_goal'::text, 'one_point'::text, 'two_point'::text, 'three_point'::text, 'free_throw'::text, 'point'::text, 'kill'::text, 'ace'::text, 'block'::text, 'assist'::text, 'rebound'::text, 'steal'::text, 'dig'::text, 'goalkeeper_save'::text])) > 0 OR coalesce(max(t.event_value) FILTER(WHERE t.event_type='minutes_played'),0)>0 AS appearance_confirmed,
    max(t.event_value) FILTER (WHERE t.event_type = 'minutes_played'::text) AS minutes_played,
    count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['goal'::text, 'penalty_goal'::text])) AS goals,
    count(t.id) FILTER (WHERE t.event_type = 'assist'::text) AS assists,
    count(t.id) FILTER (WHERE t.event_type = 'yellow_card'::text) AS yellow_cards,
    count(t.id) FILTER (WHERE t.event_type = ANY (ARRAY['red_card'::text, 'second_yellow'::text])) AS red_cards,
    COALESCE(sum(t.event_value) FILTER (WHERE t.event_type = ANY (ARRAY['one_point'::text, 'two_point'::text, 'three_point'::text, 'free_throw'::text, 'point'::text])), 0::numeric) AS points,
    count(t.id) FILTER (WHERE t.event_type = 'rebound'::text) AS rebounds,
    count(t.id) FILTER (WHERE t.event_type = 'kill'::text) AS kills,
    count(t.id) FILTER (WHERE t.event_type = 'ace'::text) AS aces,
    count(t.id) FILTER (WHERE t.event_type = 'block'::text) AS blocks
   FROM game_events e
     JOIN matches m ON m.waug_event_id = e.id
     JOIN match_lineups l ON l.match_id = m.id
     JOIN game_athletes a ON a.id = l.waug_athlete_id
     LEFT JOIN match_events t ON t.match_id = m.id AND t.waug_athlete_id = a.id AND t.status = 'approved'::text
  WHERE private.is_waug_game(e.game_id) AND e.verification_status = 'official'::text AND e.published_at IS NOT NULL AND e.status = 'completed'::text
  GROUP BY e.game_id, e.sport_id, e.id, m.id, a.id, l.waug_athlete_id, a.sport_person_id, l.team_id, a.institution_id;
