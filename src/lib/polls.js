// Shareable polls: public poll page, voting (signed in or guest per device), share tracking, organiser analytics.
import { supabase } from '@/lib/supabase';

const DEVICE_KEY = 'skor-device-id';
export function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return null; }
}
const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export const pollUrl = (code) => `${window.location.origin}/poll/${encodeURIComponent(code)}`;
export const sourceChannel = () => {
  try { return new URLSearchParams(window.location.search).get('via') || null; } catch { return null; }
};

export const getPublicPoll = (code) => rpc('skor_public_poll', { p_code: code, p_session: deviceId() });
export const votePoll = (pollId, optionIds) => rpc('skor_vote_poll', { p_poll_id: pollId, p_option_ids: optionIds, p_session: deviceId(), p_channel: sourceChannel() });
export const trackPoll = (pollId, event, channel = null) =>
  supabase.rpc('skor_track_poll_event', { p_poll_id: pollId, p_event: event, p_session: deviceId(), p_channel: channel || sourceChannel(), p_referrer: document.referrer || null }).then(() => {}, () => {});
export const getPollAnalytics = (tournamentId) => rpc('skor_poll_analytics', { p_tournament_id: tournamentId });

/** Share links per channel; ?via= lets analytics show which channel brought each vote. */
export function shareTargets(code, question) {
  const url = (via) => `${pollUrl(code)}?via=${via}`;
  const text = `${question} – vote on SKOR Africa`;
  return [
    { key: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text}\n${url('whatsapp')}`)}` },
    { key: 'x', label: 'X', href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url('x'))}` },
    { key: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url('facebook'))}` },
    { key: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${encodeURIComponent(url('telegram'))}&text=${encodeURIComponent(text)}` },
  ];
}

export async function copyPollLink(pollId, code) {
  await navigator.clipboard.writeText(`${pollUrl(code)}?via=link`);
  trackPoll(pollId, 'share', 'link');
}
export async function nativeSharePoll(pollId, code, question) {
  if (!navigator.share) return false;
  try { await navigator.share({ title: question, text: `${question} – vote on SKOR Africa`, url: `${pollUrl(code)}?via=share` }); trackPoll(pollId, 'share', 'native'); return true; }
  catch { return false; }
}

export const pct = (n, total) => (total ? Math.round((100 * n) / total) : 0);
