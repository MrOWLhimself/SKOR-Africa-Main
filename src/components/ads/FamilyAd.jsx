import React, { useEffect, useMemo, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { pickFamilyAd, familyHref } from "@/lib/familyAds";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import "@/styles/family-ads.css";

// The art on the right of each ad: drawn with CSS and the brands' own small marks, so nothing heavy loads.
function Art({ id, message }) {
  if (id === "ticketpass") return <span className="fa-art fa-art--ticket" aria-hidden="true">
    <span className="fa-ticket"><img src="/family/ticketpass-mark.svg" alt="" width="28" height="28" /><span className="fa-ticket-txt"><b>ADMIT ONE</b><i>Gate opens 6PM</i></span><span className="fa-qr" /></span>
  </span>;
  if (id === "blankroom") return <span className="fa-art fa-art--mask" aria-hidden="true"><img src="/family/blankroom-mask.svg" alt="" width="120" height="146" /><span className="fa-bubble">?</span></span>;
  if (id === "sellaris") return <span className="fa-art fa-art--receipt" aria-hidden="true">
    <span className="fa-receipt"><b>Sale #2041</b><span><i>Jollof x2</i><i>₦6,400</i></span><span><i>Malt x3</i><i>₦2,100</i></span><span className="fa-total"><i>Total</i><i>₦8,500</i></span><em>Saved offline ✓</em></span>
  </span>;
  return <span className="fa-art fa-art--pitch" aria-hidden="true">
    <span className="fa-pitch" /><span className="fa-score"><span className="fa-live">LIVE</span><b>2 – 1</b><i>78'</i></span>
  </span>;
}

function Logo({ id, name }) {
  if (id === "skor") return <span className="fa-logo"><img src="/skor-mark.png" alt="" width="20" height="20" />SKÔR</span>;
  if (id === "ticketpass") return <span className="fa-logo"><img src="/family/ticketpass-mark.svg" alt="" width="20" height="20" />TicketPass</span>;
  if (id === "blankroom") return <span className="fa-logo"><img src="/family/blankroom-mask.svg" alt="" width="16" height="20" />BlankRoom</span>;
  if (id === "sellaris") return <span className="fa-logo"><span className="fa-s">S</span>Sellaris</span>;
  return <span className="fa-logo">{name}</span>;
}

/**
 * A SKOR-family house advert in one of seven shapes: billboard (970×250, 320×100 on phones), leaderboard
 * (728×90, 320×100), inline (600×300, 300×250), rectangle (300×250), halfpage (300×600), native (16:9 card)
 * and anchor (320×50). Its height is fixed from the first paint so the page does not jump.
 */
export default function FamilyAd({ format = "inline", slot = "", brand = null, className = "" }) {
  const { pathname } = useLocation();
  const pick = useMemo(() => pickFamilyAd({ slot, brand, page: pathname }), [slot, brand, pathname]);
  const { id, brand: b, message } = pick;
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    let timer = null;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && e.intersectionRatio >= 0.5) { timer = timer || setTimeout(() => { trackCustomEvent("family_ad_view", { brand: id, slot, format }); io.disconnect(); }, 1000); }
      else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: [0, 0.5] });
    io.observe(node);
    return () => { io.disconnect(); if (timer) clearTimeout(timer); };
  }, [id, slot, format]);

  const href = familyHref(message, id, slot);
  const click = () => trackCustomEvent("family_ad_click", { brand: id, slot, format, to: message.url });
  const inner = <>
    <span className="fa-tag">{id === "skor" ? "SKOR" : "Ad · SKOR family"}</span>
    <Art id={id} message={message} />
    <span className="fa-copy">
      <Logo id={id} name={b.name} />
      <em className="fa-eyebrow">{message.eyebrow}</em>
      <strong className="fa-head"><span className="fa-l">{message.headline}</span><span className="fa-s-only">{message.headShort || message.headline}</span></strong>
      <span className="fa-line">{message.line}</span>
    </span>
    <span className="fa-cta"><span className="fa-l">{message.cta}</span><span className="fa-s-only">{message.ctaShort || message.cta}</span><span aria-hidden="true">&nbsp;→</span></span>
  </>;
  const cls = `fa fa--${format} fa--${id}`;
  const label = `${b.name}: ${message.headline} ${message.cta}`;
  return <div className={`fa-wrap fa-wrap--${format} ${className}`} data-family-ad={id} data-ad-format={format} ref={ref}>
    {b.internal
      ? <Link to={href} className={cls} aria-label={label} onClick={click}>{inner}</Link>
      : <a href={href} target="_blank" rel="noopener sponsored" className={cls} aria-label={label} onClick={click}>{inner}</a>}
  </div>;
}
