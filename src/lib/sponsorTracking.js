import React, { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

// Real sponsor measurement for tournament sponsors (public.skor_track_sponsor):
//   impression = the sponsor was at least half on screen for one second; counted once per sponsor, placement and page
//                per browser session. "reach" = first time this browser saw the sponsor today.
//   click      = website or WhatsApp button tapped (every tap counts).
// Bots and headless browsers are not counted.

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp\/|telegrambot/i;
const isBot = () => typeof navigator === 'undefined' || BOT.test(navigator.userAgent || '') || navigator.webdriver;
const store = (kind) => { try { return kind === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; } };
const today = () => new Date().toISOString().slice(0, 10);
const page = () => (typeof window === 'undefined' ? '' : window.location.pathname);

function send(sponsorId, event, placement, newReach = false) {
  if (!sponsorId || isBot()) return;
  supabase.rpc('skor_track_sponsor', { p_sponsor_id: String(sponsorId), p_event: event, p_placement: placement, p_page: page(), p_new_reach: newReach })
    .then(() => {}, () => {});
}

export function trackSponsorImpression(sponsor, placement) {
  const id = sponsor?.id;
  if (!id) return;
  const key = `skor-sp-imp:${id}:${placement}:${page()}`;
  const ss = store('session');
  if (ss?.getItem(key)) return;
  ss?.setItem(key, '1');
  const ls = store('local');
  const reachKey = `skor-sp-reach:${id}`;
  const newReach = ls ? ls.getItem(reachKey) !== today() : false;
  if (newReach) ls?.setItem(reachKey, today());
  send(id, 'impression', placement, newReach);
}

/** channel: 'website' | 'whatsapp' */
export function trackSponsorClick(sponsor, placement, channel) {
  if (!sponsor?.id) return;
  send(sponsor.id, channel === 'whatsapp' ? 'click_whatsapp' : 'click_website', placement);
}

/** Counts an impression when the element is at least half visible for one second. */
export function useSponsorImpression(ref, sponsor, placement) {
  const id = sponsor?.id;
  useEffect(() => {
    const el = ref.current;
    if (!el || !id || typeof IntersectionObserver === 'undefined') return undefined;
    let timer = null;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (!timer) timer = setTimeout(() => { trackSponsorImpression({ id }, placement); io.disconnect(); }, 1000);
      } else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => { if (timer) clearTimeout(timer); io.disconnect(); };
  }, [ref, id, placement]);
}

/** Wrapper that counts an impression for whatever sponsor branding it contains. */
export function SponsorSeen({ sponsor, placement, as = 'span', className, style, children }) {
  const ref = useRef(null);
  useSponsorImpression(ref, sponsor, placement);
  return React.createElement(as, { ref, className, style }, children);
}
