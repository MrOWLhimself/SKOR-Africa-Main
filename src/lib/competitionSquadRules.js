// Pure squad-size rules (tested).
/** Squad size limits from the tournament (null when the organiser set none). */
export function squadLimits(tournament) {
  const max = Number(tournament?.max_players_per_team) || null;
  const min = Number(tournament?.min_players_per_team) || null;
  return { max: max && max > 0 ? max : null, min: min && min > 0 ? min : null };
}

export function squadSizeMessage(count, { max, min } = {}) {
  if (max && count > max) return { tone: 'bad', text: `${count} registered, the limit is ${max}. Remove ${count - max} player${count - max === 1 ? '' : 's'} before submitting.` };
  if (min && count < min) return { tone: 'warn', text: `${count} registered, at least ${min} needed.` };
  return { tone: 'ok', text: max ? `${count} of ${max} allowed` : `${count} registered` };
}

/** One review state per registered player, from its status columns (matches the lineup eligibility rule). */
export function playerReviewState(p) {
  const st = String(p?.status || '').toLowerCase(), rs = String(p?.registration_status || '').toLowerCase();
  const all = [st, rs];
  if (all.some((s) => ['withdrawn', 'released', 'transferred_out'].includes(s))) return 'withdrawn';
  if (all.some((s) => ['rejected', 'declined', 'suspended', 'inactive'].includes(s))) return 'rejected';
  if (all.some((s) => ['pending', 'pending_approval', 'submitted'].includes(s))) return 'pending';
  return 'approved'; // active / approved / confirmed / registered / legacy blank = eligible for lineups
}
