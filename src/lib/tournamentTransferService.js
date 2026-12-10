import { supabase } from '@/lib/supabase';

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

export async function getTransferSettings(tournamentId) {
  return unwrap(await supabase.from('tournament_transfer_settings').select('*').eq('tournament_id', tournamentId).maybeSingle());
}

export async function getTransferWindows(tournamentId) {
  return unwrap(await supabase.from('tournament_transfer_windows').select('*').eq('tournament_id', tournamentId).order('opens_at', { ascending: false }));
}

export async function getTransferWallets(tournamentId) {
  return unwrap(await supabase.from('tournament_club_wallets').select('*').eq('tournament_id', tournamentId).order('balance', { ascending: false }));
}

export async function getClubTransferWallet(tournamentId, clubId) {
  return unwrap(await supabase.from('tournament_club_wallets').select('*').eq('tournament_id', tournamentId).eq('club_id', clubId).maybeSingle());
}

export async function getTransferLedger(tournamentId, clubId, limit = 50) {
  let q = supabase.from('tournament_credit_ledger').select('*').eq('tournament_id', tournamentId).order('created_at', { ascending: false }).limit(limit);
  if (clubId) q = q.eq('club_id', clubId);
  return unwrap(await q);
}

export async function getTransferOffers(tournamentId) {
  return unwrap(await supabase.from('tournament_transfer_offers').select('*').eq('tournament_id', tournamentId).order('created_at', { ascending: false }).limit(200));
}

export async function getClubTransferOffers(tournamentId, clubId) {
  const [incoming, outgoing] = await Promise.all([
    unwrap(await supabase.from('tournament_transfer_offers').select('*').eq('tournament_id', tournamentId).eq('from_club_id', clubId).order('created_at', { ascending: false }).limit(100)),
    unwrap(await supabase.from('tournament_transfer_offers').select('*').eq('tournament_id', tournamentId).eq('to_club_id', clubId).order('created_at', { ascending: false }).limit(100)),
  ]);
  return { incoming, outgoing };
}

export async function getTransferHistory(tournamentId, limit = 100) {
  return unwrap(await supabase.from('tournament_player_transfer_history').select('*').eq('tournament_id', tournamentId).order('effective_at', { ascending: false }).limit(limit));
}

export async function getTransferMarketPlayers(tournamentId) {
  const { data, error } = await supabase
    .from('tournament_transfer_market_v1')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('market_value', { ascending: false })
    .limit(500);
  if (error) throw error;
  return data || [];
}

export async function initializeTransferEconomy(tournamentId) {
  return unwrap(await supabase.rpc('initialize_tournament_transfer_economy_v1', { p_tournament_id: tournamentId }));
}

export async function updateTransferSettings(tournamentId, settings) {
  return unwrap(await supabase.rpc('update_tournament_transfer_settings_v1', {
    p_tournament_id: tournamentId,
    p_starting_balance: Number(settings.starting_balance || 0),
    p_win_reward: Number(settings.win_reward || 0),
    p_draw_reward: Number(settings.draw_reward || 0),
    p_goal_reward: Number(settings.goal_reward || 0),
    p_clean_sheet_reward: Number(settings.clean_sheet_reward || 0),
    p_max_incoming: Number(settings.max_incoming_per_window || 0),
    p_max_outgoing: Number(settings.max_outgoing_per_window || 0),
    p_minimum_reserve: Number(settings.minimum_reserve || 0),
    p_max_spend_percent: Number(settings.max_spend_percent || 100),
    p_player_consent_required: settings.player_consent_required !== false,
    p_selling_club_approval_required: settings.selling_club_approval_required !== false,
  }));
}

export async function createTransferWindow(tournamentId, { name, opensAt, closesAt }) {
  return unwrap(await supabase.rpc('create_tournament_transfer_window_v1', {
    p_tournament_id: tournamentId,
    p_name: name || 'Transfer Window',
    p_opens_at: new Date(opensAt).toISOString(),
    p_closes_at: new Date(closesAt).toISOString(),
  }));
}

export async function syncTransferRewards(tournamentId) {
  return unwrap(await supabase.rpc('sync_tournament_transfer_rewards_v1', { p_tournament_id: tournamentId }));
}

export async function placeTransferBid({ tournamentId, windowId, tournamentPlayerId, toClubId, amount, note }) {
  return unwrap(await supabase.rpc('place_tournament_transfer_bid_v1', {
    p_tournament_id: tournamentId,
    p_window_id: windowId,
    p_tournament_player_id: tournamentPlayerId,
    p_to_club_id: toClubId,
    p_amount: Number(amount),
    p_note: note || null,
  }));
}


export async function cancelTransferBid(offerId) {
  return unwrap(await supabase.rpc('cancel_tournament_transfer_bid_v1', { p_offer_id: offerId }));
}

export async function reviewTransferBid(offerId, decision, note = '') {
  return unwrap(await supabase.rpc('review_tournament_transfer_bid_v1', {
    p_offer_id: offerId,
    p_decision: decision,
    p_note: note || null,
  }));
}

export async function respondPlayerTransfer(offerId, decision) {
  return unwrap(await supabase.rpc('respond_tournament_transfer_player_v1', {
    p_offer_id: offerId,
    p_decision: decision,
  }));
}

export async function organizerReviewTransfer(offerId, decision, note = '') {
  return unwrap(await supabase.rpc('organizer_approve_tournament_transfer_v1', {
    p_offer_id: offerId,
    p_decision: decision,
    p_note: note || null,
  }));
}

export async function getClubTournamentPlayers(tournamentId, clubId) {
  return unwrap(await supabase.from('tournament_transfer_market_v1').select('*').eq('tournament_id', tournamentId).eq('club_id', clubId).order('market_value', { ascending: false }).limit(150));
}

export async function listTournamentPlayer({ tournamentId, tournamentPlayerId, listingType = 'transfer', askingPrice = 0, negotiable = true, note = '', windowId = null }) {
  return unwrap(await supabase.rpc('list_tournament_player_for_transfer_v1', {
    p_tournament_id: tournamentId,
    p_tournament_player_id: tournamentPlayerId,
    p_listing_type: listingType,
    p_asking_price: Number(askingPrice || 0),
    p_negotiable: negotiable !== false,
    p_note: note || null,
    p_window_id: windowId || null,
  }));
}

export async function withdrawTournamentPlayerListing(listingId) {
  return unwrap(await supabase.rpc('withdraw_tournament_transfer_listing_v1', { p_listing_id: listingId }));
}

export async function counterTransferBid(offerId, amount, note = '') {
  return unwrap(await supabase.rpc('counter_tournament_transfer_bid_v1', {
    p_offer_id: offerId, p_amount: Number(amount), p_note: note || null,
  }));
}

export async function respondTransferCounter(offerId, decision) {
  return unwrap(await supabase.rpc('respond_tournament_transfer_counter_v1', { p_offer_id: offerId, p_decision: decision }));
}

export async function updateTransferWindow(windowId, { name = null, opensAt = null, closesAt = null, status = null } = {}) {
  return unwrap(await supabase.rpc('update_tournament_transfer_window_v1', {
    p_window_id: windowId,
    p_name: name || null,
    p_opens_at: opensAt ? new Date(opensAt).toISOString() : null,
    p_closes_at: closesAt ? new Date(closesAt).toISOString() : null,
    p_status: status || null,
  }));
}

export async function getPlayerTransferHistory(profileId, userId = null, limit = 100) {
  let q = supabase.from('tournament_player_transfer_history').select('*').order('effective_at', { ascending: false }).limit(limit);
  if (profileId) q = q.eq('player_profile_id', profileId);
  else if (userId) q = q.eq('player_user_id', userId);
  else return [];
  return unwrap(await q);
}

export async function getClubTransferHistory(clubId, limit = 100) {
  const [incoming, outgoing] = await Promise.all([
    unwrap(await supabase.from('tournament_player_transfer_history').select('*').eq('to_club_id', clubId).order('effective_at', { ascending: false }).limit(limit)),
    unwrap(await supabase.from('tournament_player_transfer_history').select('*').eq('from_club_id', clubId).order('effective_at', { ascending: false }).limit(limit)),
  ]);
  return { incoming, outgoing };
}

export function resolveWindowState(windowRow) {
  if (!windowRow) return 'closed';
  if (windowRow.status === 'cancelled') return 'cancelled';
  if (windowRow.status === 'closed') return 'closed';
  const now = Date.now();
  const opens = new Date(windowRow.opens_at).getTime();
  const closes = new Date(windowRow.closes_at).getTime();
  if (now < opens) return 'scheduled';
  if (now > closes) return 'closed';
  return 'open';
}

/** Club names for a list of club ids (the transfer tables store ids only). */
export async function getClubNames(ids = []) {
  const list = [...new Set((ids || []).filter(Boolean))];
  if (!list.length) return {};
  const { data, error } = await supabase.from('clubs').select('id,name').in('id', list);
  if (error) throw error;
  return Object.fromEntries((data || []).map((c) => [c.id, c.name]));
}

export async function saveTransferCurrency(tournamentId, { currencyName, currencyCode }) {
  return unwrap(await supabase.rpc('skor_transfer_currency_save', {
    p_tournament_id: tournamentId, p_currency_name: currencyName || null, p_currency_code: currencyCode || null,
  }));
}

/** Plain words for every offer status. */
export const OFFER_STATUS = {
  submitted: 'Waiting for the selling club',
  seller_countered: 'Counter-offer sent, waiting for the buying club',
  seller_accepted: 'Clubs agreed, waiting for the player',
  player_accepted: 'Agreed, waiting for the organiser',
  seller_rejected: 'Rejected by the selling club',
  buyer_declined_counter: 'Counter-offer declined',
  player_declined: 'Declined by the player',
  organizer_rejected: 'Rejected by the organiser',
  cancelled: 'Withdrawn or closed',
  completed: 'Transfer complete',
};
export const offerStatusLabel = (s) => OFFER_STATUS[s] || String(s || '').replaceAll('_', ' ');

// Players who joined from a team or department outside this competition (no team is created for the old side).
export async function getIncomingTransfers(tournamentId) {
  const { data, error } = await supabase.rpc('skor_incoming_transfers', { p_tournament_id: tournamentId });
  if (error) { if (error.code === 'PGRST202') return []; throw error; }
  return Array.isArray(data) ? data : [];
}
