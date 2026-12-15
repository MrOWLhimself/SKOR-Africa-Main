// A free-kick goal is stored as a normal goal (event_type "goal") with metadata.goal_type = "free_kick",
// so the score, table, top scorers, player stats, fantasy and awards count it with no special handling.
export const FREE_KICK_GOAL_META = { goal_type: 'free_kick', set_piece: 'direct_free_kick' };
export const isFreeKickGoal = (event) => String(event?.event_type || '').toLowerCase() === 'goal'
  && ['free_kick', 'direct_free_kick'].includes(String(event?.metadata?.goal_type || event?.metadata?.set_piece || '').toLowerCase());
export const eventTypeLabel = (event) => (isFreeKickGoal(event) ? 'free kick goal' : event?.event_type === 'substitutions_summary' ? 'rolling subs' : String(event?.event_type || 'update').replace(/_/g, ' '));
