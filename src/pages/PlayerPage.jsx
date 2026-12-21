import CoverageBadge from "@/components/ratings/CoverageBadge";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import PublicFollowButton from "@/components/fans/PublicFollowButton";
import PhotoGate from "@/components/player/PhotoGate";
import PlayerQRCode from "@/components/player/PlayerQRCode";
import PlayerCertificatesList from "@/components/certificates/PlayerCertificatesList";
import PlayerCompetitionAwards from "@/components/player/PlayerCompetitionAwards";
import AthleteGamesHistory from "@/components/player/AthleteGamesHistory";
import PlayerSportsStats, { hasSportStats } from "@/components/player/PlayerSportsStats";
import MediaGallery from "@/components/media/MediaGallery";
import NewsAdSlot from "@/components/news/NewsAdSlot";
import { ANALYSIS_ROWS } from "@/components/analysis/AnalysisStats";
import { shareImage } from "@/lib/shareCards";
import { renderAthleteCard } from "@/lib/athleteCard";
import { scoutSnapshot } from "@/lib/athleteTraits";
import {
  ratingColor, fmtRating, displayName, initials, shortCompetition, contribution, totalsOf, seasonOf, statTiles,
  imgUrl, imgSrcSet, fmtDate, athleteTitle, topHonour, isKeeper, isDefender, n,
} from "@/lib/athlete";
import "@/styles/athlete.css";
import { formatLine, formatName, rateFor } from "@/lib/statsByFormat";

// The player page for everyone (fans, teams, scouts): /athlete/<slug>[/<tab>]. One RPC (athlete_profile) feeds every tab.

const TABS = [["overview", "Overview"], ["matches", "Matches"], ["career", "Career"], ["stats", "Stats"], ["honours", "Honours"], ["media", "Media"], ["news", "News"]];
const SITE = "https://skor.africa";

/* ---------- Inline icons (no emoji) ---------- */
const I = {
  share: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></svg>,
  cv: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>,
  edit: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>,
  check: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>,
  trophy: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>,
  star: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" /></svg>,
  back: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>,
  link: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>,
  square: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" /></svg>,
  story: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="3" /></svg>,
  wa: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.5-.2z" /></svg>,
};

/* ---------- Data ---------- */
export default function PlayerPage({ profileRef }) {
  const params = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const ref = profileRef || params.slug || search.get("id");
  const tab = TABS.some(([k]) => k === params.tab) ? params.tab : "overview";
  const [season, setSeason] = useState("all");

  const { data, isLoading, error } = useQuery({
    queryKey: ["athlete-profile", ref], enabled: !!ref, retry: false, staleTime: 60000,
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("athlete_profile", { p_ref: ref }); if (e) throw new Error(e.message); return d; },
  });
  const p = data?.profile || {};
  const name = data?.display_name || displayName(p.name);
  const base = p.slug ? `/athlete/${encodeURIComponent(p.slug)}` : "";

  // One address per player: /athlete/<slug>[/<tab>]. Number links (/player?id=…), /players/<slug> and old slugs move there.
  useEffect(() => {
    if (!p.slug) return;
    const want = `${base}${tab !== "overview" ? `/${tab}` : ""}`;
    if (decodeURI(location.pathname) === decodeURI(want) && !search.get("id")) return;
    const keep = new URLSearchParams(location.search); keep.delete("id");
    const qs = keep.toString();
    navigate(`${want}${qs ? `?${qs}` : ""}${location.hash}`, { replace: true });
  }, [p.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const matches = useMemo(() => data?.matches || [], [data]);
  const seasons = useMemo(() => [...new Set(matches.map(seasonOf).filter(Boolean))].sort().reverse(), [matches]);
  const scoped = useMemo(() => (season === "all" ? matches : matches.filter((m) => seasonOf(m) === season)), [matches, season]);
  const t = useMemo(() => totalsOf(scoped), [scoped]);
  const all = useMemo(() => totalsOf(matches), [matches]);
  const kind = isKeeper(p.position) ? "gk" : isDefender(p.position) ? "def" : "att";
  const honour = topHonour(data?.awards || []);
  const verifiedRecord = !!p.verified || all.apps > 0;
  // Profile tier: ID-checked by SKOR, claimed by the player, or not yet claimed. Verified profiles get the premium look.
  const tier = p.verified ? "verified" : p.claimed ? "claimed" : "open";
  const settings = data?.settings || {};
  const tabTitle = tab === "overview" ? "" : ` ${TABS.find(([k]) => k === tab)[1]} ·`;

  usePageMeta(data ? {
    title: tab === "overview" ? athleteTitle({ name, position: p.position, team: p.team }) : `${name} ·${tabTitle.replace(/ ·$/, "")} | SKOR Africa`,
    description: `${name}${p.position ? `, ${p.position.toLowerCase()}` : ""}${p.team ? ` for ${p.team}` : ""}: ${all.apps} apps, ${all.g} goals, ${all.a} assists${all.rating != null ? `, ${fmtRating(all.rating)} average SKOR rating` : ""}. Match-by-match record on SKOR Africa.`,
    url: `${SITE}${base}${tab !== "overview" ? `/${tab}` : ""}`,
    image: `${SITE}/social-card.php?path=${encodeURIComponent(`/athlete/${p.slug}`)}&v=${encodeURIComponent(`${all.apps}-${all.g}-${all.a}`)}`,
    imageAlt: `${name} player card`, type: "profile",
    robots: settings.search_hidden ? "noindex,follow" : undefined,
    structuredData: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "ProfilePage", "@id": `${SITE}${base}#page`, url: `${SITE}${base}`, name: athleteTitle({ name, position: p.position, team: p.team }),
          mainEntity: {
            "@type": "Person", "@id": `${SITE}${base}#person`, name, url: `${SITE}${base}`, image: p.photo || undefined,
            jobTitle: p.position ? `${p.position}` : undefined, nationality: p.nationality || undefined,
            memberOf: p.team ? { "@type": "SportsTeam", name: p.team, sport: "Football" } : undefined,
            affiliation: data.institution ? { "@type": "EducationalOrganization", name: data.institution } : undefined,
          },
        },
        {
          "@type": "BreadcrumbList", itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
            { "@type": "ListItem", position: 2, name: "Players", item: `${SITE}/players` },
            { "@type": "ListItem", position: 3, name, item: `${SITE}${base}` },
          ],
        },
      ],
    },
  } : { title: "Player | SKOR Africa" });

  if (isLoading) return <div className="ap"><div className="ap-wrap" style={{ paddingTop: 120 }} aria-busy="true"><div className="ap-card" style={{ height: 380 }} /></div></div>;
  if (error || !data) {
    return (
      <div className="ap"><div className="ap-wrap" style={{ paddingTop: 120, textAlign: "center" }}>
        <p style={{ fontSize: 20, fontWeight: 800 }}>{error?.message === "This profile is private" ? "This profile is private" : "Player not found"}</p>
        <Link to="/players" className="ap-link">Browse players</Link>
      </div></div>
    );
  }

  const ctx = { data, p, name, base, t, all, kind, scoped, matches, seasons, season, setSeason, honour, verifiedRecord, settings, tier };
  return (
    <div className="ap">
      <Hero {...ctx} />
      <nav className="ap-tabs" aria-label="Player sections">
        <div className="ap-wrap">
          <ul>
            {TABS.map(([k, l]) => (
              <li key={k}><Link to={`${base}${k === "overview" ? "" : `/${k}`}`} aria-current={tab === k ? "page" : undefined} replace preventScrollReset>{l}</Link></li>
            ))}
          </ul>
        </div>
      </nav>
      <div className="ap-wrap ap-body">
        <main className="ap-main" id="player-main">
          {tab === "overview" && <Overview {...ctx} />}
          {tab === "matches" && <MatchesTab {...ctx} />}
          {tab === "career" && <CareerTab {...ctx} />}
          {tab === "stats" && <StatsTab {...ctx} />}
          {tab === "honours" && <HonoursTab {...ctx} />}
          {tab === "media" && <section className="ap-card"><MediaGallery playerId={p.id} title={`${name} media`} /></section>}
          {tab === "news" && <NewsTab {...ctx} />}
        </main>
        <Rail {...ctx} />
      </div>
    </div>
  );
}

/* ---------- Hero ---------- */
function Hero({ data, p, name, base, all, honour, verifiedRecord, settings, tier }) {
  // Athlete Pro badge: only asked for claimed profiles; a failed check simply shows no badge.
  const { data: isPro = false } = useQuery({
    queryKey: ["athlete-pro", p.id], enabled: !!p.id && !!p.claimed, staleTime: 10 * 60 * 1000, retry: false,
    queryFn: async () => { const { data: d, error } = await supabase.rpc("skor_profile_is_pro", { p_profile_id: String(p.id) }); if (error) return false; return !!d; },
  });
  const photo = data.cutout || p.photo;
  const best = data.best;
  const facts = [
    ["Position", p.position], ["Shirt", p.number ? `#${p.number}` : null], ["Team", p.team],
    ["Competition", p.competition ? shortCompetition(p.competition) : null], ["Record", all.apps ? `${all.w}W · ${all.d}D · ${all.l}L` : null],
    ...(p.age ? [["Age", String(p.age)]] : []),
  ].filter(([, v]) => v);
  return (
    <header className={`ap-hero ap-hero--${tier}`}>
      {p.number && <span className="ap-watermark" aria-hidden="true">{p.number}</span>}
      <button type="button" className="ap-back" onClick={() => window.history.back()} aria-label="Back">{I.back}</button>
      <div className="ap-wrap ap-hero-in">
        <div className={`ap-photo ${data.cutout ? "ap-photo--cutout" : ""}`}>
          {tier === "verified" && <span className="ap-seal" title="Identity verified by SKOR">{I.check}</span>}
          {photo ? (
            <img src={imgUrl(photo, 680)} srcSet={imgSrcSet(photo)} sizes="(max-width: 767px) 150px, (max-width: 1100px) 260px, 340px"
              alt={`${name}`} width="340" height="425" fetchPriority="high" decoding="async" />
          ) : (
            <div className="ap-initials" role="img" aria-label={`${name} (no photo yet)`}>
              <svg viewBox="0 0 200 200" fill="currentColor" aria-hidden="true"><circle cx="100" cy="70" r="42" /><path d="M20 200c4-52 38-80 80-80s76 28 80 80z" /></svg>
              <span aria-hidden="true">{initials(name)}</span>
            </div>
          )}
        </div>
        <div className="ap-hero-text">
          <div className="ap-hero-head">
            <div className="ap-badges">
              {tier === "verified" && <span className="ap-badge ap-badge--verified">{I.check}Verified athlete</span>}
              {tier === "claimed" && <span className="ap-badge ap-badge--line">Claimed profile</span>}
              {isPro && <span className="ap-badge ap-badge--pro" title="Athlete Pro member">PRO</span>}
              {verifiedRecord && <span className={`ap-badge ${tier === "verified" ? "ap-badge--line" : "ap-badge--lime"}`}>{tier === "verified" ? null : I.check}SKOR match record</span>}
              {honour && <span className="ap-badge ap-badge--honour">{honour}</span>}
            </div>
            <h1 className="ap-name">{name}{tier === "verified" && <span className="ap-name-seal" role="img" aria-label="Verified athlete" title="Identity verified by SKOR">{I.check}</span>}</h1>
            {tier === "verified" && <p className="ap-verified-line">Identity and age checked by SKOR</p>}
            {tier === "claimed" && p.is_owner && <Link to={`/player/cv/${encodeURIComponent(p.slug)}#verify`} className="ap-verify-cta">Get verified: upload your ID</Link>}
            {p.is_owner && !isPro && <Link to="/plans?for=players" className="ap-pro-cta">Go Athlete Pro: PRO badge, faster ID review, no adverts</Link>}
            {p.nickname && <p className="ap-nick">“{p.nickname}”</p>}
          </div>
          {facts.length > 0 && <dl className="ap-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd title={k === "Competition" ? p.competition : undefined}>{v}</dd></div>)}</dl>}
          <div className="ap-actions">
            <PublicFollowButton targetType="player" targetId={p.id} targetName={name} initialCount={data.followers || 0} variant="athlete" />
            <ShareMenu data={data} p={p} name={name} base={base} all={all} honour={honour} verified={verifiedRecord} />
            {settings.cv_enabled !== false && <Link to={`/player/cv/${encodeURIComponent(p.slug)}`} className="ap-btn">{I.cv}Player CV</Link>}
            {p.is_owner && <Link to={`/player?id=${encodeURIComponent(p.id)}&manage=1`} className="ap-btn ap-btn--icon" aria-label="Manage profile" title="Manage profile">{I.edit}</Link>}
          </div>
        </div>
        <Ring rating={all.rating} best={best} />
      </div>
    </header>
  );
}

function Ring({ rating, best }) {
  const r = 70, c = 2 * Math.PI * r;
  const v = rating == null ? 0 : Math.max(0, Math.min(10, Number(rating)));
  const col = ratingColor(rating);
  return (
    <div className="ap-ring">
      <div className="ap-ring-svg" role="img" aria-label={rating == null ? "No average SKOR rating yet" : `Average SKOR rating ${fmtRating(rating)} out of 10`}>
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r={r} fill="none" stroke="#1A1F22" strokeWidth="10" />
          <circle cx="80" cy="80" r={r} fill="none" stroke={col} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * v) / 10} ${c}`} />
        </svg>
        <span className="ap-ring-val ap-num" style={{ color: rating == null ? "#9AA3A8" : col }} aria-hidden="true">{fmtRating(rating)}</span>
      </div>
      <div>
        <div className="ap-ring-label">AVG SKOR RATING</div>
        {best?.rating != null && <div className="ap-ring-best">Best: {fmtRating(best.rating)} {best.slug ? <Link to={`/matches/${best.slug}`}>v {best.opponent}</Link> : `v ${best.opponent}`}</div>}
      </div>
    </div>
  );
}

function ShareMenu({ data, p, name, base, all, honour, verified }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const url = `${SITE}${base}`;
  const keeper = isKeeper(p.position);
  const stats = keeper
    ? [{ label: "Apps", value: all.apps }, { label: "Clean sheets", value: all.cs, hi: true }, { label: "Saves", value: all.saves }, { label: "MOTM", value: all.motm }]
    : [{ label: "Apps", value: all.apps }, { label: "Goals", value: all.g, hi: true }, { label: "Assists", value: all.a }, { label: "MOTM", value: all.motm }];
  const make = async (format, photo) => {
    setBusy(true);
    try {
      const b = await renderAthleteCard({ format, name, position: p.position, number: p.number, team: p.team, competition: p.competition, rating: all.rating, stats, honour, photo: imgUrl(photo || data.cutout || p.photo, 1080, 85), verified });
      const how = await shareImage(b, { title: `${name} on SKOR Africa`, url, filename: `skor-${String(p.slug || "player")}-${format}.png` });
      if (how === "downloaded") toast.success("Card saved. Post it on your Status!");
    } catch (e) { toast.error(e.message || "Could not create the card"); } finally { setBusy(false); setOpen(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { toast.error("Could not copy the link"); } setOpen(false); };
  return (
    <PhotoGate hasPhoto={!!(p.photo || data.cutout)} canUpload={!!p.is_owner} label="Share card" className="ap-btn">
      {(photo) => (
        <div className="ap-share" ref={box}>
          <button type="button" className="ap-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={busy}>{I.share}{busy ? "Making card…" : "Share card"}</button>
          {open && (
            <div className="ap-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => make("square", photo)}>{I.square}Square post<small>1080×1080</small></button>
              <button type="button" role="menuitem" onClick={() => make("story", photo)}>{I.story}Story<small>1080×1920</small></button>
              <button type="button" role="menuitem" onClick={copy}>{I.link}Copy link</button>
            </div>
          )}
        </div>
      )}
    </PhotoGate>
  );
}

/* ---------- Shared bits ---------- */
function SeasonFilter({ seasons, season, setSeason }) {
  if (!seasons.length) return null;
  return (
    <div className="ap-filter" role="group" aria-label="Season">
      {["all", ...seasons].map((s) => <button key={s} type="button" className="ap-pill" aria-pressed={season === s} onClick={() => setSeason(s)}>{s === "all" ? "All time" : s}</button>)}
    </div>
  );
}

const Res = ({ r }) => (r ? <span className={`ap-res ap-res--${r}`} aria-label={{ W: "Win", D: "Draw", L: "Loss" }[r]}>{r}</span> : null);
const Rt = ({ v }) => <span className={`ap-rt ${v == null ? "ap-rt--none" : ""}`} style={v == null ? undefined : { background: ratingColor(v) }} aria-label={v == null ? "No rating" : `Rating ${fmtRating(v)}`}>{fmtRating(v)}</span>;

function MatchRow({ m }) {
  const c = contribution(m);
  const body = (
    <>
      <Res r={m.res} />
      <span className="ap-row-m">
        <span className="ap-row-t">v {m.opponent} <span className="ap-num">{m.gf ?? 0}–{m.ga ?? 0}</span></span>
        <span className="ap-row-s">{c ? <b>{c}</b> : null}{c ? " · " : ""}{[shortCompetition(m.tournament), m.round].filter(Boolean).join(" · ")}<span className="ap-row-pd">{` · ${fmtDate(m.date)}`}</span></span>
      </span>
      <span className="ap-row-d">{fmtDate(m.date, true)}</span>
      {(m.cov === "BASIC" || m.est) && m.rating != null && <CoverageBadge coverage={m.cov} estimated={m.est} compact interactive={false} className="ap-row-cov" />}
      <Rt v={m.rating} />
    </>
  );
  return m.slug ? <Link className="ap-row" to={`/matches/${m.slug}`}>{body}</Link> : <div className="ap-row">{body}</div>;
}

/* ---------- Overview ---------- */
function Overview(ctx) {
  const { data, p, t, scoped, seasons, season, setSeason } = ctx;
  const tiles = statTiles(t, p.position);
  const form = scoped.filter((m) => m.rating != null).slice(0, 5).reverse();
  return (
    <>
      <section className="ap-card" aria-labelledby="ap-stats-h">
        <div className="ap-card-h"><h2 id="ap-stats-h">{season === "all" ? "Career numbers" : `${season} numbers`}</h2><SeasonFilter seasons={seasons} season={season} setSeason={setSeason} /></div>
        {t.apps ? (
          <div className="ap-strip">{tiles.map((x) => <div key={x.label} className={`ap-tile ${x.hi ? "ap-tile--hi" : ""}`}><b className="ap-num">{x.value}</b><span>{x.label}</span></div>)}</div>
        ) : <p className="ap-empty">No official matches recorded{season === "all" ? " yet" : ` in ${season}`}.</p>}
        {t.mixedFormats && <p className="ap-note">These numbers cover more than one format, so per-game rates are shown per format below.</p>}
      </section>

      <ByFormat rows={data.by_format} />

      {form.length > 0 && (
        <section className="ap-card" aria-labelledby="ap-form-h">
          <div className="ap-card-h"><h2 id="ap-form-h">Form <span className="ap-count">last {form.length} rated</span></h2><span className="ap-kicker">Oldest → newest</span></div>
          <ol className="ap-form" aria-describedby="ap-form-desc">
            {form.map((m) => (
              <li key={m.match_id}>
                <Link to={m.slug ? `/matches/${m.slug}` : "#"} aria-label={`${fmtRating(m.rating)} v ${m.opponent}, ${{ W: "won", D: "drew", L: "lost" }[m.res] || ""} ${m.gf}–${m.ga}, ${fmtDate(m.date, true)}`}>
                  <span className="bar ap-num" style={{ height: `${Math.max(18, (Number(m.rating) / 10) * 100)}%`, background: ratingColor(m.rating) }}>{fmtRating(m.rating)}</span>
                  <span className="lbl"><em>{m.res}</em>{m.opponent}</span>
                </Link>
              </li>
            ))}
          </ol>
          <p id="ap-form-desc" className="ap-sr">Ratings, oldest first: {form.map((m) => `${fmtRating(m.rating)} v ${m.opponent}`).join("; ")}.</p>
        </section>
      )}

      <section className="ap-card" aria-labelledby="ap-recent-h">
        <div className="ap-card-h"><h2 id="ap-recent-h">Recent matches</h2>{scoped.length > 5 && <Link className="ap-link" to={`${ctx.base}/matches`}>All {scoped.length} matches</Link>}</div>
        {scoped.length ? <ul className="ap-rows">{scoped.slice(0, 5).map((m) => <li key={m.match_id}><MatchRow m={m} /></li>)}</ul> : <p className="ap-empty">No finished matches yet.</p>}
      </section>

      <CareerTable career={data.career || []} compact />

      <Analysis analysis={data.analysis} />

      {p.bio && <section className="ap-card"><div className="ap-card-h"><h2>About</h2></div><p className="ap-about">{p.bio}</p></section>}
      {!p.claimed && (
        <section className="ap-card" style={{ textAlign: "center" }}>
          <p className="ap-empty" style={{ margin: 0 }}>Is this you?</p>
          <Link to={`/player-hub?claim=${encodeURIComponent(p.id)}`} className="ap-btn ap-btn--lime" style={{ marginTop: 12 }}>Claim this profile</Link>
        </section>
      )}
    </>
  );
}

/* Career split by football format: "4-a-side · 6 apps · 9 goals". Rates stay inside one format. */
function ByFormat({ rows }) {
  const list = (rows || []).filter((r) => n(r.apps) > 0);
  if (!list.length || (list.length === 1 && (list[0].code === "11s" || !list[0].code))) return null;
  return (
    <section className="ap-card" aria-labelledby="ap-fmt-h">
      <div className="ap-card-h"><h2 id="ap-fmt-h">By format</h2></div>
      <ul className="ap-rows">
        {list.map((r) => {
          const rate = rateFor(r);
          return (
            <li key={r.code || "other"} style={{ padding: "10px 0", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <span><b>{formatLine(r)}</b>{n(r.a) > 0 && <span style={{ color: "var(--muted)" }}> · {n(r.a)} assist{n(r.a) === 1 ? "" : "s"}</span>}</span>
              {rate && <span className="ap-num" style={{ color: "var(--muted)" }}>{rate.value.toFixed(2)} goals {rate.label}</span>}
            </li>
          );
        })}
      </ul>
      {list.some((r) => r.rolling) && <p className="ap-note">Rolling-substitution formats use goals per 20 minutes played, because players come on and off many times.</p>}
    </section>
  );
}

function Analysis({ analysis }) {
  const s = analysis?.stats || {};
  const items = ANALYSIS_ROWS.filter(([k]) => n(s[k]) > 0);
  if (!n(analysis?.matches) || !items.length) return null;
  return (
    <section className="ap-card" aria-labelledby="ap-an-h">
      <div className="ap-card-h"><h2 id="ap-an-h">Match analysis</h2></div>
      <div className="ap-an">{items.map(([k, l]) => <div key={k}><b className="ap-num">{n(s[k])}</b><span>{l}</span></div>)}</div>
      <p className="ap-note">{n(analysis.matches)} analysed match{n(analysis.matches) === 1 ? "" : "es"} · separate from the official record</p>
    </section>
  );
}

function careerRows(career) {
  return career.map((c) => ({ ...c, rating: n(c.rated) ? n(c.rating_sum) / n(c.rated) : null }));
}
function CareerTable({ career, compact = false }) {
  const rows = careerRows(career);
  if (!rows.length) return null;
  const tot = rows.reduce((a, c) => ({ apps: a.apps + n(c.apps), g: a.g + n(c.g), a: a.a + n(c.a), mins: a.mins + n(c.mins), y: a.y + n(c.y), r: a.r + n(c.r), w: a.w + n(c.w), d: a.d + n(c.d), l: a.l + n(c.l), starts: a.starts + n(c.starts), cs: a.cs + n(c.cs), rs: a.rs + n(c.rating_sum), rated: a.rated + n(c.rated) }), { apps: 0, g: 0, a: 0, mins: 0, y: 0, r: 0, w: 0, d: 0, l: 0, starts: 0, cs: 0, rs: 0, rated: 0 });
  const totRating = tot.rated ? tot.rs / tot.rated : null;
  const cols = compact
    ? [["Apps", "apps"], ["G", "g", true], ["A", "a"], ["Mins", "mins"], ["Rtg", "rating"]]
    : [["Apps", "apps"], ["Starts", "starts"], ["G", "g", true], ["A", "a"], ["Mins", "mins"], ["CS", "cs"], ["Y", "y"], ["R", "r"], ["W-D-L", "wdl"], ["Rtg", "rating"]];
  const val = (row, k) => (k === "rating" ? fmtRating(row.rating) : k === "wdl" ? `${n(row.w)}-${n(row.d)}-${n(row.l)}` : k === "mins" ? n(row.mins).toLocaleString() : n(row[k]));
  const totalRow = { ...tot, rating: totRating };
  return (
    <section className="ap-card" aria-labelledby="ap-career-h">
      <div className="ap-card-h"><h2 id="ap-career-h">Career by competition</h2></div>
      <div className="ap-table-wrap ap-table--cards">
        <table className="ap-table">
          <caption className="ap-sr">Appearances, goals, assists, minutes and average rating for each competition, with a total row</caption>
          <thead><tr><th scope="col">Competition</th>{cols.map(([l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={`${c.tournament_id}-${c.team_id}`}>
                <td>{c.tournament_slug ? <Link to={`/tournament/${c.tournament_slug}`}>{c.tournament}</Link> : <b>{c.tournament}</b>}<small>{[c.team, c.format && c.format !== "11s" ? formatName(c.format) : null, c.year].filter(Boolean).join(" · ")}</small></td>
                {cols.map(([l, k, hi]) => <td key={l} className={`ap-num ${hi ? "hi" : ""}`}>{k === "rating" ? <span style={{ color: ratingColor(c.rating) === "#2A3135" ? "#9AA3A8" : ratingColor(c.rating), fontWeight: 800 }}>{val(c, k)}</span> : val(c, k)}</td>)}
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && <tfoot><tr><td>Total</td>{cols.map(([l, k, hi]) => <td key={l} className={`ap-num ${hi ? "hi" : ""}`}>{val(totalRow, k)}</td>)}</tr></tfoot>}
        </table>
      </div>
      <ul className="ap-cards">
        {[...rows, ...(rows.length > 1 ? [{ ...totalRow, total: true, tournament: "Total" }] : [])].map((c) => (
          <li key={c.total ? "total" : `${c.tournament_id}-${c.team_id}`} className={c.total ? "total" : ""}>
            {c.tournament_slug ? <Link className="t" to={`/tournament/${c.tournament_slug}`}>{c.tournament}</Link> : <span className="t">{c.tournament}</span>}
            {!c.total && <span className="s">{[c.team, c.year].filter(Boolean).join(" · ")}</span>}
            <dl>{[["Apps", "apps"], ["G", "g"], ["A", "a"], ["Mins", "mins"], ["Rtg", "rating"]].map(([l, k]) => <div key={l}><dt>{l}</dt><dd className="ap-num" style={k === "rating" && c.rating != null ? { color: ratingColor(c.rating) } : undefined}>{val(c, k)}</dd></div>)}</dl>
          </li>
        ))}
      </ul>
      {rows.length > 1 && <p className="ap-note">Total rating is weighted by rated matches.</p>}
    </section>
  );
}

/* ---------- Rail ---------- */
function Rail({ data, p, name, base, t, kind, season, settings }) {
  const snap = scoutSnapshot(t, kind);
  const awards = data.awards || [];
  const waText = `${name} on SKOR Africa: ${SITE}${base}`;
  return (
    <aside className="ap-rail" aria-label="Player summary">
      <section className="ap-card" aria-labelledby="ap-scout-h">
        <div className="ap-card-h"><h2 id="ap-scout-h">Scout snapshot</h2><span className="ap-kicker">{season === "all" ? "All time" : season}</span></div>
        {snap.bars.length === 0 ? <p className="ap-empty">No official matches yet.</p> : (
          <>
            <div className="ap-bars">
              {snap.bars.map((b) => <div key={b.label} className="ap-bar"><span>{b.label}</span><i aria-hidden="true"><s style={{ width: `${b.pct}%` }} /></i><b className="ap-num">{b.value}</b></div>)}
            </div>
            {(snap.traits.length > 0 || p.open_to_trials || p.open_to_transfer) && (
              <div className="ap-chips">
                {snap.traits.map((x) => <span key={x} className="ap-chip">{x}</span>)}
                {(p.open_to_trials || p.open_to_transfer) && <span className="ap-chip ap-chip--blue">Open to {[p.open_to_trials && "trials", p.open_to_transfer && "transfer"].filter(Boolean).join(" and ")}</span>}
              </div>
            )}
            <p className="ap-note">From {t.apps} official match{t.apps === 1 ? "" : "es"} ({t.w}W {t.d}D {t.l}L).</p>
          </>
        )}
      </section>

      {awards.length > 0 && (
        <section className="ap-card" aria-labelledby="ap-hon-h">
          <div className="ap-card-h"><h2 id="ap-hon-h">Honours<span className="ap-count">{awards.length}</span></h2><Link className="ap-link" to={`${base}/honours`}>See all</Link></div>
          <ul className="ap-honours ap-honours--scroll">{awards.slice(0, 6).map((a, i) => <HonourItem key={i} a={a} />)}</ul>
        </section>
      )}

      {settings.cv_enabled !== false && (
        <section className="ap-cv" aria-labelledby="ap-cv-h">
          <h2 id="ap-cv-h">Player CV</h2>
          <p>A one-page record for coaches and scouts: matches, ratings and honours from official SKOR data.</p>
          <Link to={`/player/cv/${encodeURIComponent(p.slug)}`}>{I.cv}Open the CV</Link>
        </section>
      )}

      <div className="ap-ad"><NewsAdSlot slot="rail_top" /></div>

      <div className="ap-phone">
        <a className="ap-btn ap-btn--wa" href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">{I.wa}Share on WhatsApp</a>
      </div>

      {p.is_owner && <section className="ap-card"><PlayerQRCode profile={{ id: p.id }} /></section>}
      <PlayerCertificatesList playerRef={p.slug || p.id} />
    </aside>
  );
}

function HonourItem({ a }) {
  const motm = a.kind === "motm";
  const sub = [a.value, shortCompetition(a.tournament), a.year].filter(Boolean).join(" · ");
  const inner = (
    <>
      <span className={`ap-honour-i ${motm ? "ap-honour-i--motm" : ""}`}>{motm ? I.star : I.trophy}</span>
      <span style={{ minWidth: 0 }}><b>{a.label}</b><small title={a.tournament}>{sub}</small></span>
    </>
  );
  return <li className="ap-honour">{a.match_slug ? <Link to={`/matches/${a.match_slug}`} style={{ display: "contents" }}>{inner}</Link> : inner}</li>;
}

/* ---------- Other tabs ---------- */
function MatchesTab({ matches, seasons }) {
  const [comp, setComp] = useState("all");
  const [yr, setYr] = useState("all");
  const comps = useMemo(() => [...new Map(matches.map((m) => [m.tournament_id, m.tournament])).entries()], [matches]);
  const rows = matches.filter((m) => (comp === "all" || m.tournament_id === comp) && (yr === "all" || seasonOf(m) === yr));
  const tt = totalsOf(rows);
  return (
    <section className="ap-card" aria-labelledby="ap-m-h">
      <div className="ap-card-h" style={{ flexWrap: "wrap" }}>
        <h2 id="ap-m-h">Matches <span className="ap-count">{rows.length}</span></h2>
        <div className="ap-filter">
          <label className="ap-sr" htmlFor="ap-comp">Competition</label>
          <select id="ap-comp" className="ap-select" value={comp} onChange={(e) => setComp(e.target.value)}>
            <option value="all">All competitions</option>
            {comps.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
          {seasons.length > 0 && <>
            <label className="ap-sr" htmlFor="ap-season">Season</label>
            <select id="ap-season" className="ap-select" value={yr} onChange={(e) => setYr(e.target.value)}>
              <option value="all">All seasons</option>
              {seasons.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </>}
        </div>
      </div>
      {rows.length ? <>
        <p className="ap-note" style={{ marginTop: 0, marginBottom: 8 }}>{tt.w}W {tt.d}D {tt.l}L · {tt.g} goals · {tt.a} assists · avg rating {fmtRating(tt.rating)}</p>
        <ul className="ap-rows">{rows.map((m) => <li key={m.match_id}><MatchRow m={m} /></li>)}</ul>
      </> : <p className="ap-empty">No matches for this filter.</p>}
    </section>
  );
}

function CareerTab({ data, p }) {
  const teams = data.teams || [];
  return (
    <>
      <CareerTable career={data.career || []} />
      {teams.length > 0 && (
        <section className="ap-card" aria-labelledby="ap-tl-h">
          <div className="ap-card-h"><h2 id="ap-tl-h">Teams</h2></div>
          <ol className="ap-timeline">
            {teams.map((tm) => (
              <li key={`${tm.team_id}-${tm.first}`}>
                <b>{tm.club_slug ? <Link to={`/club/${tm.club_slug}`}>{tm.team}</Link> : <Link to={`/teams/${tm.team_id}`}>{tm.team}</Link>}</b>
                <small>{fmtDate(tm.first, true)}{tm.last && tm.last !== tm.first ? ` – ${fmtDate(tm.last, true)}` : ""} · {tm.apps} app{n(tm.apps) === 1 ? "" : "s"}</small>
              </li>
            ))}
          </ol>
        </section>
      )}
      <PlayerCompetitionAwards profileId={p.id} />
      {p.sport_person_id && <AthleteGamesHistory sportPersonId={p.sport_person_id} />}
    </>
  );
}

function StatsTab({ p, matches: allMatches, kind, data }) {
  const [per90, setPer90] = useState(false);
  // Rates only within one format; the picker appears when the player has played in more than one.
  const formats = useMemo(() => (data?.by_format || []).filter((r) => n(r.apps) > 0), [data]);
  const [fmtPick, setFmtPick] = useState(null);
  const fmt = formats.length > 1 ? (formats.find((f) => f.code === fmtPick) || formats[0]) : formats[0] || null;
  const matches = useMemo(() => (formats.length > 1 && fmt ? allMatches.filter((m) => (m.format || null) === (fmt.code || null)) : allMatches), [allMatches, formats.length, fmt]);
  const rateMins = fmt?.rolling ? 20 : 90;
  const { data: sport } = useQuery({ queryKey: ["player-sport-stats", p.id], enabled: !!p.id, staleTime: 300000, queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_player_sport_stats", { p_profile_id: p.id }); return e ? null : d; } });
  const bySeason = useMemo(() => {
    const m = new Map();
    for (const r of matches) { const k = seasonOf(r) || "—"; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([s, rows]) => ({ season: s, ...totalsOf(rows) }));
  }, [matches]);
  const all = { season: "Total", ...totalsOf(matches) };
  const p90 = (v, mins) => (mins ? ((v * rateMins) / mins).toFixed(2) : "–");
  const cols = kind === "gk"
    ? [["Apps", "apps"], ["Mins", "mins"], ["CS", "cs"], ["Saves", "saves", true], ["Conc.", "conceded", true], ["Pens saved", "pens_saved"], ["MOTM", "motm"], ["Rtg", "rating"]]
    : [["Apps", "apps"], ["Starts", "starts"], ["Mins", "mins"], ["Goals", "g", true], ["Assists", "a", true], ...(kind === "def" ? [["CS", "cs"], ["Tackles", "tackles", true]] : []), ["Y", "y"], ["R", "r"], ["MOTM", "motm"], ["Rtg", "rating"]];
  const cell = (r, k, rate) => (k === "rating" ? fmtRating(r.rating) : per90 && rate ? p90(n(r[k]), r.mins) : k === "mins" ? n(r.mins).toLocaleString() : n(r[k]));
  return (
    <>
      <section className="ap-card" aria-labelledby="ap-st-h">
        <div className="ap-card-h" style={{ flexWrap: "wrap" }}>
          <h2 id="ap-st-h">{kind === "gk" ? "Goalkeeping by season" : "Stats by season"}</h2>
          <div className="ap-toggle" role="group" aria-label={`Show totals or per ${rateMins} minutes`}>
            <button type="button" aria-pressed={!per90} onClick={() => setPer90(false)}>Totals</button>
            <button type="button" aria-pressed={per90} onClick={() => setPer90(true)}>Per {rateMins}</button>
          </div>
        </div>
        {formats.length > 1 && <div className="ap-pills" role="group" aria-label="Format" style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "0 0 12px" }}>
          {formats.map((f) => <button key={f.code || "other"} type="button" className="ap-pill" aria-pressed={f.code === fmt?.code} onClick={() => setFmtPick(f.code)}>{f.name || formatName(f.code)}</button>)}
        </div>}
        {bySeason.length ? (
          <div className="ap-table-wrap">
            <table className="ap-table">
              <caption className="ap-sr">Official match stats per season{fmt && formats.length > 1 ? `, ${fmt.name || formatName(fmt.code)}` : ""}{per90 ? `, rates per ${rateMins} minutes` : ""}</caption>
              <thead><tr><th scope="col">Season</th>{cols.map(([l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
              <tbody>{bySeason.map((r) => <tr key={r.season}><td><b>{r.season}</b></td>{cols.map(([l, k, rate]) => <td key={l} className="ap-num">{cell(r, k, rate)}</td>)}</tr>)}</tbody>
              {bySeason.length > 1 && <tfoot><tr><td>Total</td>{cols.map(([l, k, rate]) => <td key={l} className="ap-num">{cell(all, k, rate)}</td>)}</tr></tfoot>}
            </table>
          </div>
        ) : <p className="ap-empty">No official matches yet.</p>}
        {per90 && <p className="ap-note">Per-{rateMins} rates use minutes recorded on the match sheet{fmt?.rolling ? " (exact time on the pitch for rolling substitutions)" : ""}; matches without minutes are left out of the rate.{formats.length > 1 ? " Rates are worked out within one format at a time." : ""}</p>}
      </section>
      {hasSportStats(sport) && <section className="ap-card"><PlayerSportsStats data={sport} /></section>}
    </>
  );
}

function HonoursTab({ data }) {
  const awards = data.awards || [];
  const groups = useMemo(() => {
    const m = new Map();
    for (const a of awards) { const k = String(a.year || "Other"); if (!m.has(k)) m.set(k, []); m.get(k).push(a); }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [awards]);
  if (!awards.length) return <section className="ap-card"><p className="ap-empty">No honours yet.</p></section>;
  return groups.map(([yr, list]) => (
    <section key={yr} className="ap-card" aria-labelledby={`ap-h-${yr}`}>
      <div className="ap-card-h"><h2 id={`ap-h-${yr}`}>{yr}<span className="ap-count">{list.length}</span></h2></div>
      <ul className="ap-honours">{list.map((a, i) => <HonourItem key={i} a={a} />)}</ul>
    </section>
  ));
}

function NewsTab({ data, name }) {
  const news = data.news || [];
  if (!news.length) return <section className="ap-card"><p className="ap-empty">No stories about {name} yet.</p></section>;
  return (
    <section className="ap-card" aria-labelledby="ap-news-h">
      <div className="ap-card-h"><h2 id="ap-news-h">In the news<span className="ap-count">{news.length}</span></h2></div>
      <div className="ap-grid">
        {news.map((x) => (
          <Link key={x.slug} to={`/news/${x.slug}`} className="ap-news">
            {x.cover ? <img src={imgUrl(x.cover, 480)} alt="" loading="lazy" decoding="async" width="480" height="270" /> : <img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="480" height="270" />}
            <div><small>{x.section || "SKOR News"} · {fmtDate(x.date, true)}</small><b>{x.title}</b></div>
          </Link>
        ))}
      </div>
    </section>
  );
}
