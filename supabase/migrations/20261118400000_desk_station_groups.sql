-- v290: own goals are on the Attack part of the Match Desk (same as the buttons), so an attack station can record them.
create or replace function private.skor_event_group(p text) returns text language sql immutable set search_path to '' as $$
  select case
    when lower(p) in ('pass_completed', 'pass_failed', 'progressive_pass', 'through_ball', 'long_pass_completed', 'dribble_completed', 'dribble_failed', 'carry', 'progressive_carry', 'ball_loss',
                      'pass', 'dribble', 'possession_loss') then 'Possession'
    when lower(p) in ('goal', 'penalty_goal', 'penalty_miss', 'own_goal', 'assist', 'shot', 'shot_on_target', 'shot_off_target', 'shot_blocked', 'big_chance_created', 'big_chance_missed', 'key_pass', 'cross_completed',
                      'touch_in_box', 'foul_won', 'offside', 'corner', 'penalty_won', 'hit_woodwork', 'chance_created', 'cross') then 'Attack'
    when lower(p) in ('tackle_won', 'tackle_lost', 'interception', 'clearance', 'block', 'duel_won', 'duel_lost', 'aerial_duel_won', 'aerial_duel_lost', 'recovery', 'penalty_conceded',
                      'goal_line_clearance', 'error_lead_to_shot', 'error_lead_to_goal', 'tackle', 'pressure', 'aerial_duel', 'ground_duel', 'last_man_action') then 'Defence'
    when lower(p) in ('goalkeeper_save', 'penalty_saved', 'goalkeeper_change', 'catch', 'punch', 'high_claim') then 'Goalkeeping'
    when lower(p) in ('foul', 'yellow_card', 'red_card', 'second_yellow_red', 'substitution', 'sub_on', 'sub_off', 'injury', 'incident') then 'Discipline'
    else 'Other' end;
$$;
