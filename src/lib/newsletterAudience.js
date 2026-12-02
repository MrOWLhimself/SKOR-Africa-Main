export const normalizeAudienceEmail = value => String(value || '').trim().toLowerCase();
export const validAudienceEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeAudienceEmail(value));
export function unclaimedPlayerAudience(players = [], profiles = [], users = []) {
  const profileIds = new Set(profiles.map(profile => profile.id).filter(Boolean));
  const usersById = new Map(users.map(user => [String(user.id), user]));
  const records = players.filter(player => !player.profile_id || !profileIds.has(player.profile_id));
  const recipients = [], missingEmail = [], seen = new Set();
  for (const player of records) {
    const owner = usersById.get(String(player.claimed_by_user_id || player.user_id || ''));
    const email = [player.player_email, owner?.email].map(normalizeAudienceEmail).find(validAudienceEmail);
    if (!email) { missingEmail.push(player); continue; }
    if (seen.has(email)) continue;
    seen.add(email);
    recipients.push({ ...player, player_email: email, email, name: player.display_name || email });
  }
  return { records, recipients, missingEmail };
}

// Resolve only explicit identity links. Never use names or an agent's email.
export function playerContact(profile = {}, records = [], users = []) {
  const linked = records.filter(record => profile.id && String(record.profile_id) === String(profile.id));
  const ids = new Set([profile.user_id, ...linked.flatMap(record => [record.claimed_by_user_id, record.user_id])].filter(Boolean).map(String));
  const accounts = users.filter(user => ids.has(String(user.id)));
  const email = [profile.email, ...linked.map(record => record.player_email), ...accounts.map(user => user.email)].map(normalizeAudienceEmail).find(validAudienceEmail) || '';
  return { email, team_id: linked.find(record => record.team_id)?.team_id || null };
}
export function claimedPlayerAudience(profiles = [], players = [], users = []) {
  const seen = new Set();
  return profiles.flatMap(profile => {
    const { email } = playerContact(profile, players, users);
    if (!email || seen.has(email)) return [];
    seen.add(email);
    return [{ email, name: profile.full_name || email }];
  });
}
export function subscribedAudience(recipients = [], subscribers = [], preferences = []) {
  const active = new Set(subscribers.filter(s => String(s.status).toLowerCase() === 'active').map(s => normalizeAudienceEmail(s.email)));
  const blocked = new Set([
    ...subscribers.filter(s => String(s.status).toLowerCase() !== 'active').map(s => normalizeAudienceEmail(s.email)),
    ...preferences.filter(p => p.email_enabled === false || p.newsletters === false || p.marketing_unsubscribed_at).map(p => normalizeAudienceEmail(p.email)),
  ]);
  const seen = new Set();
  return recipients.flatMap(r => {
    const email = normalizeAudienceEmail(r.email);
    if (!validAudienceEmail(email) || !active.has(email) || blocked.has(email) || seen.has(email)) return [];
    seen.add(email);
    return [{ ...r, email }];
  });
}
