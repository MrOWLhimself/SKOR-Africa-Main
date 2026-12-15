import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Facebook, Link2, MessageCircle, Search, Share2, Twitter } from "lucide-react";
import { supabase } from "@/lib/supabase";
import SocialLinks, { useExtraSocials } from "@/components/brand/SocialLinks";
import { trackedWhatsAppUrl } from "@/lib/growthMeasurement";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import { socialMetadata } from "@/lib/socialMetadata";
import { authorName, fmtDate, imageOf, altOf, publishedAt, readingTime, timeAgo } from "@/lib/newsroom";
import { NEWS, NEWS_SECTIONS, newsHref, sectionLabelFor, isMagazine, matchHref, fetchMatchSlugs, matchStatusText, isLiveMatch, isDoneMatch, responsiveImage, displayName, rpc } from "@/lib/news";
import NewsAdSlot from "@/components/news/NewsAdSlot";
import "@/components/news/news.css";

const lagosDay = (offset = 0) => new Date(Date.now() + 3600000 + offset * 86400000).toISOString().slice(0, 10);
const LIVE_STATUSES = ["Live", "live", "In Progress", "in_progress", "First Half", "Second Half", "Half Time", "half_time", "HT", "Extra Time", "Penalties"];

// Live ticker: live first, then today's fixtures, then the last three days of results. Every chip opens its match.
export function NewsTicker() {
  const { data: matches = [], isLoading } = useQuery({
    queryKey: ["news-ticker"], refetchInterval: 30000, staleTime: 20000,
    queryFn: async () => {
      const f = "id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,match_minute";
      const [live, today, recent] = await Promise.all([
        supabase.from("matches").select(f).in("status", LIVE_STATUSES).limit(20),
        supabase.from("matches").select(f).eq("match_date", lagosDay(0)).order("match_time").limit(30),
        supabase.from("matches").select(f).in("status", ["Completed", "completed", "Finished", "finished"]).lte("match_date", lagosDay(0)).gte("match_date", lagosDay(-3)).order("match_date", { ascending: false }).order("match_time", { ascending: false }).limit(16),
      ]);
      const seen = new Set(); const out = [];
      for (const m of [...(live.data || []), ...(today.data || []), ...(recent.data || [])]) if (!seen.has(m.id) && m.home_team_name && m.away_team_name) { seen.add(m.id); out.push(m); }
      const list = out.slice(0, 24);
      const slugs = await fetchMatchSlugs(list.map((m) => m.id)).catch(() => ({}));
      return list.map((m) => ({ ...m, slug: slugs[m.id] }));
    },
  });
  const anyLive = matches.some(isLiveMatch);
  return <div className="sn-ticker"><div className="sn-ticker-row">
    <Link to="/match-centre" className="sn-ticker-label">{anyLive ? <span className="sn-live-dot" /> : null}{anyLive ? "Live" : "Scores"}</Link>
    <div className="sn-chips">
      {!matches.length ? <span className="sn-chip-status" style={{ alignSelf: "center" }}>{isLoading ? "Loading scores" : <Link to="/match-centre">Fixtures and results in the Match Centre</Link>}</span>
        : matches.map((m) => { const live = isLiveMatch(m), show = live || isDoneMatch(m); return <Link key={m.id} to={matchHref(m)} className="sn-chip">
          <span className={`sn-chip-status ${live ? "is-live" : ""}`}>{matchStatusText(m)}{isDoneMatch(m) && m.match_date !== lagosDay(0) ? ` · ${fmtDate(m.match_date, { day: "numeric", month: "short" })}` : ""}</span>
          <span className="sn-chip-team">{m.home_team_name}</span><span className="sn-chip-score">{show ? m.home_score ?? 0 : ""}</span>
          <span className="sn-chip-team">{m.away_team_name}</span><span className="sn-chip-score">{show ? m.away_score ?? 0 : ""}</span>
        </Link>; })}
    </div>
  </div></div>;
}

export const PILLS = [["Latest", NEWS], ...NEWS_SECTIONS.filter((s) => !s.hidden).map((s) => [s.label, `${NEWS}/${s.slug}`]), ["Magazine", `${NEWS}/magazine`], ["Reports", `${NEWS}/reports`]];

export function NewsHeader({ active = NEWS }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  return <>
    <NewsTicker />
    <header className="sn-head"><div className="sn-wrap">
      <div className="sn-head-row">
        <Link to={NEWS} className="sn-wordmark" aria-label="SKOR News home">SKOR <b>NEWS</b></Link>
        <Link to="/match-centre" className="sn-head-link">Scores &amp; fixtures <ArrowRight size={13} /></Link>
        <form className="sn-head-search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`${NEWS}/search?q=${encodeURIComponent(q.trim())}`); }}>
          <Search size={15} aria-hidden="true" /><label className="sn-sr" htmlFor="sn-q">Search SKOR News</label>
          <input id="sn-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search SKOR News" />
        </form>
      </div>
      <nav className="sn-pills" aria-label="SKOR News sections">{PILLS.map(([label, to]) => <Link key={to} to={to} className="sn-pill" aria-current={active === to ? "page" : undefined}>{label}</Link>)}</nav>
    </div></header>
  </>;
}

export function NewsFooter() {
  const extra = useExtraSocials();
  const wa = extra.find((s) => s.id === "whatsapp");
  const cols = [
    ["Sections", PILLS.slice(1, 9)],
    ["SKOR News", [["About SKOR Africa", "/about"], ["Editorial standards", "/editorial-policy"], ["Corrections", "/editorial-policy#corrections"], ["How SKOR Ratings work", `${NEWS}/how-skor-ratings-work`], ["Report an error", "/report-error"], ["Write for SKOR", "/write-for-skor"], ["Campus reps", "/campus-reps"]]],
    ["Explore", [["Scores and fixtures", "/match-centre"], ["Competitions", "/competitions"], ["Official reports", `${NEWS}/reports`], ["Story archive", `${NEWS}/archive`], ["RSS feed", `${NEWS}/rss.xml`], ["Advertise", "/partnerships"], ["Privacy", "/privacy"]]],
  ];
  return <footer className="sn-foot"><div className="sn-wrap">
    <div className="sn-foot-grid">
      <div><Link to={NEWS} className="sn-wordmark">SKOR <b style={{ color: "var(--lime)" }}>NEWS</b></Link><p style={{ marginTop: 10, maxWidth: 360 }}>African sport, reported from the ground up. Match reports are built from the official match record; stories by our reporters carry their name.</p>
        {wa && <a href={wa.url} target="_blank" rel="noopener noreferrer" className="sn-more" style={{ margin: "14px 0 0", background: "#25D366" }} onClick={() => trackCustomEvent("whatsapp_channel_click", { from: "footer" })}><MessageCircle size={16} /> Follow on WhatsApp</a>}
      </div>
      {cols.map(([h, links]) => <nav key={h} aria-label={h}><h2>{h}</h2>{links.map(([label, to]) => to.endsWith(".xml") ? <a key={to} href={to}>{label}</a> : <Link key={to} to={to}>{label}</Link>)}</nav>)}
    </div>
    <div className="sn-foot-base"><span>© {new Date().getFullYear()} SKOR Africa. All rights reserved.</span><SocialLinks className="sn-social" size={16} /></div>
  </div></footer>;
}

export function NewsShell({ active, children, anchorAd = true, noAds = false }) {
  return <div className="sn">
    <NewsHeader active={active} />
    {!noAds && <div className="sn-wrap"><NewsAdSlot slot="header_leaderboard" /></div>}
    {children}
    <NewsFooter />
    {anchorAd && !noAds && <NewsAdSlot slot="mobile_anchor" />}
  </div>;
}

// Match data for report cards, batched: every card that mounts in the same tick shares one request.
let pendingIds = new Set(), pendingWaiters = [], batchTimer = null;
const miniCache = new Map();
function loadMatchMini(id) {
  if (miniCache.has(id)) return Promise.resolve(miniCache.get(id));
  return new Promise((resolve) => {
    pendingIds.add(id); pendingWaiters.push([id, resolve]);
    if (batchTimer) return;
    batchTimer = setTimeout(async () => {
      const ids = [...pendingIds], waiters = pendingWaiters; pendingIds = new Set(); pendingWaiters = []; batchTimer = null;
      let data = {};
      for (let i = 0; i < ids.length; i += 60) { try { Object.assign(data, (await rpc("news_match_minis", { p_ids: ids.slice(i, i + 60) })) || {}); } catch { /* card falls back */ } }
      for (const x of ids) miniCache.set(x, data[x] || null);
      for (const [x, done] of waiters) done(miniCache.get(x));
    }, 0);
  });
}
export const useMatchMini = (id) => useQuery({ queryKey: ["news-match-mini", id], enabled: !!id, staleTime: 300000, queryFn: () => loadMatchMini(id) });

const Badge = ({ src, name }) => src ? <span className="sn-mv-crest"><img src={src} alt="" loading="lazy" /></span> : <span className="sn-mv-crest is-blank">{String(name || "?").trim().slice(0, 2).toUpperCase()}</span>;
// The visual for a match report: both crests, the score, the round and the best-rated player when a photo exists.
export function MatchVisual({ m, size = "card" }) {
  if (!m?.home || !m?.away) return null;
  const finished = isDoneMatch(m);
  const score = finished && m.home_score != null && m.away_score != null ? `${m.home_score}–${m.away_score}` : "vs";
  return <div className={`sn-mv ${size === "hero" ? "is-hero" : ""}`} role="img" aria-label={`${m.home} ${score} ${m.away}`}>
    <div className="sn-mv-top">{[displayName(m.competition), m.round].filter(Boolean).join(" · ")}</div>
    <div className="sn-mv-row">
      <div className="sn-mv-team"><Badge src={m.home_logo} name={m.home} /><span>{displayName(m.home)}</span></div>
      <div className="sn-mv-mid"><strong>{score}</strong><em>{finished ? "Full time" : matchStatusText({ ...m, match_date: m.date, match_time: m.time })}</em></div>
      <div className="sn-mv-team"><Badge src={m.away_logo} name={m.away} /><span>{displayName(m.away)}</span></div>
    </div>
    {m.star?.photo && <div className="sn-mv-star"><img src={m.star.photo} alt="" loading="lazy" /><span>{m.star.name}</span><b>{Number(m.star.rating).toFixed(1)}</b></div>}
  </div>;
}

const isReportPost = (post) => post.source_type === "verified_match_news" || /match report/i.test(`${post.newsroom_section || ""} ${post.category || ""}`);
export const coverIsLogo = (post, url = imageOf(post)) => !url || /logo|crest|badge/i.test(url) || (isReportPost(post) && !/cover|photo|match|news/i.test(url));

function CardImage({ post, eager = false, sizes }) {
  const [failed, setFailed] = useState(false);
  const url = imageOf(post);
  const wantsMatch = !!post.match_id && isReportPost(post) && coverIsLogo(post, url);
  const { data: mini } = useMatchMini(wantsMatch ? post.match_id : null);
  if (wantsMatch && mini) return <div className="sn-card-media is-match"><MatchVisual m={mini} /></div>;
  if (!url || failed) return <div className="sn-card-media"><div className="sn-card-fallback"><strong>SKOR NEWS</strong><span className="sn-kicker" style={{ color: "var(--soft)" }}>{sectionLabelFor(post)}</span></div></div>;
  const logoish = coverIsLogo(post, url);
  const img = responsiveImage(url, sizes);
  return <div className={`sn-card-media ${logoish ? "is-logo" : ""}`} style={logoish ? undefined : { "--sn-bg": `url("${String(img.src).replace(/"/g, "%22")}")` }}><img {...img} alt={altOf(post)} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" width="768" height="432" onError={() => setFailed(true)} /></div>;
}

// The one story card used across SKOR News. variant: default | hero | row
export function NewsCard({ post, variant = "default", eager = false, standfirst = false, headingLevel }) {
  if (!post) return null;
  const H = headingLevel || (variant === "hero" ? "h2" : "h3");
  const kicker = isMagazine(post) && !/match/i.test(post.source_type || "") ? "Magazine" : sectionLabelFor(post);
  return <article className={`sn-card ${variant === "hero" ? "is-hero" : variant === "row" ? "is-row" : ""}`}>
    <Link to={newsHref(post)} aria-label={post.title} style={{ position: "absolute", inset: 0, zIndex: 1 }} onClick={() => trackCustomEvent("news_card_click", { post: post.id, variant })} />
    <CardImage post={post} eager={eager} sizes={variant === "hero" ? "(max-width: 900px) 100vw, 760px" : variant === "row" ? "108px" : undefined} />
    <div className="sn-card-body">
      <span className="sn-kicker">{post.is_breaking ? "Breaking · " : ""}{kicker}</span>
      <H>{post.title}</H>
      {(standfirst || variant === "hero") && (post.subtitle || post.excerpt) && <p className="sn-card-stand">{post.subtitle || post.excerpt}</p>}
      {variant !== "row" && <div className="sn-card-meta"><time dateTime={publishedAt(post)}>{timeAgo(publishedAt(post))}</time>{variant === "hero" && <span>{authorName(post)}</span>}<span>{readingTime(post)} min read</span></div>}
    </div>
  </article>;
}

export function NewsGrid({ posts, cols = 4, nativeEvery = 0, competitionId = null }) {
  const out = [];
  posts.forEach((p, i) => {
    out.push(<NewsCard key={p.id} post={p} />);
    if (nativeEvery && (i + 1) % nativeEvery === 0 && i < posts.length - 1) out.push(<NewsAdSlot key={`ad-${i}`} slot="feed_native" competitionId={competitionId} className="sn-card" />);
  });
  return <div className={`sn-grid is-${cols}`}>{out}</div>;
}

export function ShareBar({ post, url, path }) {
  const track = (platform, event_type) => { void socialMetadata.track({ entity_type: "article", entity_id: post.id, platform, event_type, canonical_path: path }); trackCustomEvent("share", { method: platform, content_type: "article", item_id: post.id }); };
  const [native, setNative] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setNative(typeof navigator !== "undefined" && !!navigator.share); }, []);
  return <div className="sn-share" aria-label="Share this story">
    <a className="is-wa" href={trackedWhatsAppUrl({ url, text: post.title, campaign: `news_${post.slug || post.id}` })} target="_blank" rel="noreferrer" aria-label="Share on WhatsApp" title="WhatsApp" onClick={() => track("whatsapp", "share")}><MessageCircle size={17} /></a>
    <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(post.title)}`} target="_blank" rel="noreferrer" aria-label="Share on X" title="X" onClick={() => track("x", "share")}><Twitter size={16} /></a>
    <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer" aria-label="Share on Facebook" title="Facebook" onClick={() => track("facebook", "share")}><Facebook size={16} /></a>
    <button type="button" aria-label={copied ? "Link copied" : "Copy link"} title={copied ? "Copied" : "Copy link"} onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600); track("copy", "copy"); } catch { /* clipboard blocked */ } }}><Link2 size={16} /></button>
    {native && <button type="button" aria-label="More share options" title="More" onClick={async () => { try { await navigator.share({ title: post.title, url }); track("native", "share"); } catch { /* cancelled */ } }}><Share2 size={16} /></button>}
  </div>;
}

export function WhatsAppJoin({ from = "article" }) {
  const wa = useExtraSocials().find((s) => s.id === "whatsapp");
  if (!wa) return null;
  return <div className="sn-join"><p>Get SKOR results and stories on WhatsApp.</p><a href={wa.url} target="_blank" rel="noopener noreferrer" onClick={() => trackCustomEvent("whatsapp_channel_click", { from })}>Join the channel</a></div>;
}

export const NewsLoading = () => <div className="sn-wrap sn-empty" role="status" style={{ minHeight: "80vh" }}>Loading SKOR News…</div>;
export const NewsNotFound = ({ what = "page" }) => <div className="sn-wrap sn-empty"><h1 className="sn-h1">This {what} isn't here</h1><p>It may have moved or the link is wrong.</p><Link to={NEWS} className="sn-more">Back to SKOR News</Link></div>;
