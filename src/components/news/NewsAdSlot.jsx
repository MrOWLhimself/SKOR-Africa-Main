import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import AdSlot from "@/components/ads/AdSlot";
import { useMyPlans } from "@/hooks/useMyPlans";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";

// Every SKOR News slot: manual campaign -> AdSense unit -> SKOR house promo -> collapse.
// The box keeps its height from the first paint so the page never jumps (CLS), and loads only near the viewport.
export const NEWS_SLOTS = {
  header_leaderboard: { desktop: 90, mobile: 100, format: "leaderboard", house: true },
  rail_top: { desktop: 250, mobile: 0, format: "rectangle", house: true },
  rail_sticky: { desktop: 600, mobile: 0, format: "skyscraper", house: true },
  left_rail: { desktop: 250, mobile: 0, format: "rectangle", house: true },
  article_after_lead: { desktop: 250, mobile: 250, format: "rectangle", house: true },
  article_mid_1: { desktop: 250, mobile: 250, format: "inline", house: true },
  article_mid_2: { desktop: 250, mobile: 250, format: "inline", house: false },
  article_end: { desktop: 90, mobile: 250, format: "leaderboard", house: true },
  hub_between_blocks: { desktop: 250, mobile: 250, format: "leaderboard", house: true },
  feed_native: { desktop: 0, mobile: 0, format: "inline", house: false },
  mobile_anchor: { desktop: 0, mobile: 50, format: "banner", house: false },
};

const HOUSE = [
  { title: "Run your competition on SKOR", text: "Fixtures, live scores, tables and match reports in one place.", cta: "Start free", to: "/how-it-works" },
  { title: "Every score from the ground up", text: "Follow live campus and grassroots matches in the Match Centre.", cta: "Open Match Centre", to: "/match-centre" },
  { title: "Advertise on SKOR News", text: "Reach fans of African campus and grassroots sport.", cta: "Talk to us", to: "/partnerships" },
  { title: "Write for SKOR", text: "Campus reps and reporters cover the games nobody else does.", cta: "Join the newsroom", to: "/write-for-skor" },
];

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches);
  useEffect(() => {
    const q = window.matchMedia?.("(max-width: 767px)"); if (!q) return;
    const on = () => setM(q.matches); q.addEventListener?.("change", on); return () => q.removeEventListener?.("change", on);
  }, []);
  return m;
}

export default function NewsAdSlot({ slot, competitionId = null, tournamentId = null, matchId = null, disabled = false, className = "" }) {
  const cfg = NEWS_SLOTS[slot] || NEWS_SLOTS.article_mid_1;
  const mobile = useIsMobile();
  const height = mobile ? cfg.mobile : cfg.desktop;
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  const [stage, setStage] = useState("manual"); // manual -> adsense -> house | collapsed (a filled source simply stays)
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "400px 0px" });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  const onManual = useCallback((ok) => setStage((s) => (s !== "manual" || ok ? s : "adsense")), []);
  const onAdsense = useCallback((ok) => setStage((s) => (s !== "adsense" || ok ? s : cfg.house ? "house" : "collapsed")), [cfg.house]);

  const adFree = useMyPlans().has("ad_free");
  if (adFree || disabled || (!height && slot !== "feed_native") || stage === "collapsed") return null;
  const key = `news_${slot}`;
  const promo = HOUSE[(slot.length + new Date().getDate()) % HOUSE.length];
  const body = !near ? null
    : stage === "manual" ? <CommercialSponsorSlot placementKey={key} competitionId={competitionId} tournamentId={tournamentId} matchId={matchId} onResolved={onManual} />
    : stage === "adsense" ? <AdSlot placement={key} format={cfg.format} showLabel={false} height={height || undefined} onResolved={onAdsense} />
    : stage === "house" ? <Link to={promo.to} className="sn-house" onClick={() => trackCustomEvent("house_promo_click", { slot, to: promo.to })}><strong>{promo.title}</strong><span>{promo.text}</span><em>{promo.cta}</em></Link>
    : null;
  return <aside ref={ref} className={`sn-ad ${slot === "mobile_anchor" ? "sn-anchor" : ""} ${className}`} aria-label="Advertisement" data-news-slot={slot}>
    <span className="sn-ad-label">Advertisement</span>
    <div className="sn-ad-box" style={{ minHeight: height || undefined, maxWidth: cfg.format === "skyscraper" || cfg.format === "rectangle" ? 300 : 970, margin: "0 auto" }}>
      {body}
    </div>
  </aside>;
}
