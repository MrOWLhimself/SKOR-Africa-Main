import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, Download, BarChart3, BellRing, CircleDot, Image as ImageIcon, Megaphone, Send, ShieldCheck, Trophy } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getPublicHomepageSnapshot } from "@/lib/publicHomepageService";
import { supabase } from "@/lib/supabase";
import { prepareHomepageMatches, matchIsFinished } from "@/lib/homepagePresentation";
import Footer from "@/components/layout/Footer";
import NewsletterSignup from "@/components/marketing/NewsletterSignup";
import { isStandaloneApp } from "@/lib/installPrompt";
import { FeaturedMatch, InFormPlayers, JustInGoals, LIVE_HOME_CSS, LiveTicker } from "@/components/home/LiveHome";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

// SKOR Africa landing page: one idea per section, lots of air, the lime accent used sparingly.
// Data comes from the public homepage snapshot; every section hides itself when it has nothing real to show.

const AC = "#BFFE00";
const TG = "#1A7BB0"; // Telegram blue, darkened for 4.5:1 contrast with white text
const TG_CHANNEL = "https://t.me/+-NRSxv1iywQ4Mzhk";

const isWaug = (row) => /waug/i.test(`${row?.slug || ""} ${row?.name || ""} ${row?.tournament_name || ""} ${row?.source || ""}`);
const short = (name = "", max = 18) => (String(name).length > max ? `${String(name).slice(0, max - 1).trim()}…` : String(name));
const compact = (n) => { const v = Number(n || 0); if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M`; if (v >= 1e4) return `${Math.round(v / 1e3)}K`; if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, "")}K`; return v.toLocaleString(); };
const dayLabel = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); };

function Eyebrow({ children }) { return <p className="lp-eyebrow">{children}</p>; }

function MatchTile({ match }) {
  const live = String(match.status || "").toLowerCase() === "live";
  const done = matchIsFinished(match);
  return (
    <Link to={`/matches/${encodeURIComponent(match.id)}`} className="lp-match">
      <div className="lp-match-top">
        <span>{short(match.tournament_name || match.competition_name || match.round_name || "Match", 26)}</span>
        {live ? <b className="lp-live"><CircleDot size={10} /> LIVE</b> : <b>{done ? "FT" : dayLabel(match.match_date)}</b>}
      </div>
      {[["home", match.home_team_name, match.home_score], ["away", match.away_team_name, match.away_score]].map(([k, name, score]) => (
        <div key={k} className="lp-match-row"><span>{short(name || (k === "home" ? "Home" : "Away"), 22)}</span><strong>{live || done ? (score ?? 0) : ""}</strong></div>
      ))}
      {!live && !done && <p className="lp-match-time">{match.match_time ? String(match.match_time).slice(0, 5) : "Time to be confirmed"}</p>}
    </Link>
  );
}

function SafeImg({ src, className = "", fallback = null }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return fallback;
  return <img src={src} alt="" loading="lazy" decoding="async" className={className} onError={() => setBad(true)} />;
}

function CompetitionTile({ c }) {
  return (
    <Link to={`/competition/${encodeURIComponent(c.slug || c.id)}`} className="lp-comp">
      <div className="lp-comp-art">
        <SafeImg src={c.banner_url || c.logo_url} className={c.banner_url ? "" : "logo"} fallback={<Trophy size={34} color={AC} />} />
      </div>
      <div className="lp-comp-body"><div><h3>{c.name}</h3><p>{[c.sport || "Football", c.location_city || c.location].filter(Boolean).join(" · ")}</p></div><ArrowUpRight size={18} /></div>
    </Link>
  );
}

export default function Landing() {
  const [standalone, setStandalone] = useState(true);
  useEffect(() => { setStandalone(isStandaloneApp()); }, []);
  usePageMeta({
    title: "SKOR Africa | African Sport Lives Here",
    description: "Live scores, tables, player statistics and verified records from competitions across Africa. Run your competition on SKOR, follow it on Telegram, and reach the fans with your brand.",
    url: "https://skor.africa/",
  });

  const [botUrl, setBotUrl] = useState("https://t.me/skorafrica_bot");
  useEffect(() => {
    let active = true;
    supabase.functions.invoke("telegram-public-info", { body: {} }).then(({ data }) => {
      if (active && data?.success && /^https:\/\/t\.me\/[A-Za-z0-9_]+$/.test(data.deep_link || "")) setBotUrl(data.deep_link);
    }).catch(() => null);
    return () => { active = false; };
  }, []);

  const { data: home = {} } = useQuery({ queryKey: ["public-homepage-snapshot-v67-1"], queryFn: getPublicHomepageSnapshot, staleTime: 15_000, refetchInterval: (q) => ((q.state.data?.live_matches || []).length ? 15_000 : 45_000), refetchIntervalInBackground: false });

  const competitions = useMemo(() => {
    const list = (home.competitions || []).filter((r) => !isWaug(r));
    return (list.length ? list : (home.tournaments || []).filter((r) => !isWaug(r))).slice(0, 6);
  }, [home]);
  const { live, completed, upcoming } = prepareHomepageMatches({
    ...home,
    matches: (home.matches || []).filter((r) => !isWaug(r)),
    live_matches: (home.live_matches || []).filter((r) => !isWaug(r)),
    completed_matches: (home.completed_matches || []).filter((r) => !isWaug(r)),
    upcoming_matches: (home.upcoming_matches || []).filter((r) => !isWaug(r)),
  });
  const matchday = useMemo(() => [...live, ...upcoming.slice(0, 4), ...completed].slice(0, 8), [live, upcoming, completed]);
  const news = (home.news || []).filter((r) => !isWaug(r)).slice(0, 3);
  const counts = home.counts || {};
  const proof = [["Competitions", counts.tournaments], ["Teams", counts.teams], ["Players", counts.players], ["Matches", counts.matches]].filter(([, v]) => Number(v) > 0);

  return (
    <div className={`lp ${standalone ? "lp-standalone" : ""}`}>
      <style>{`
        .lp{--ac:${AC};--tg:${TG};--bg:#07090B;--panel:#0E1216;--line:rgba(255,255,255,.08);--muted:rgba(255,255,255,.6);--muted2:rgba(255,255,255,.4);background:var(--bg);color:#fff;overflow-x:clip}
        .lp *{box-sizing:border-box}.lp a{color:inherit;text-decoration:none}
        .lp a:focus-visible,.lp button:focus-visible{outline:2px solid var(--ac);outline-offset:3px;border-radius:6px}
        .lp-wrap{width:min(1200px,calc(100% - 32px));margin:0 auto}
        .lp-eyebrow{margin:0 0 14px;font-size:11px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:var(--ac)}
        .lp-h2{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:clamp(40px,5.4vw,72px);line-height:.92;letter-spacing:.01em;margin:0}
        .lp-lead{color:var(--muted);font-size:17px;line-height:1.65;max-width:560px;margin:18px 0 0}
        .lp-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 26px;border-radius:999px;font-size:14px;font-weight:800;letter-spacing:.02em;transition:transform .15s,background .15s,border-color .15s}
        .lp-btn:hover{transform:translateY(-1px)}
        .lp-btn.primary{background:var(--ac);color:#07100A}.lp-btn.ghost{border:1px solid rgba(255,255,255,.18);color:#fff}.lp-btn.ghost:hover{border-color:rgba(255,255,255,.4)}
        .lp-btn.tg{background:var(--tg);color:#fff}.lp-btn.tg-ghost{border:1px solid rgba(255,255,255,.28);color:#fff}
        .lp-section{padding:112px 0;border-top:1px solid var(--line)}
        .lp-head{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;margin-bottom:44px;flex-wrap:wrap}
        .lp-more{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:700;color:var(--muted)}.lp-more:hover{color:#fff}

        /* Hero */
        .lp-hero{position:relative;min-height:min(900px,100svh);display:flex;align-items:flex-end;padding:140px 0 84px;isolation:isolate}
        .lp-hero:before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(1100px 620px at 85% 0%,rgba(191,254,0,.10),transparent 60%),radial-gradient(800px 500px at 0% 100%,rgba(26,123,176,.10),transparent 60%)}
        .lp-hero:after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:linear-gradient(90deg,transparent,rgba(191,254,0,.35),transparent)}
        .lp-h1{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:clamp(76px,14.5vw,212px);line-height:.82;letter-spacing:.005em;margin:0}
        .lp-h1 span{display:block}.lp-h1 .accent{color:var(--ac)}
        .lp-hero-foot{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:40px;align-items:end;margin-top:40px}
        .lp-hero-copy{color:var(--muted);font-size:19px;line-height:1.6;max-width:560px;margin:0}
        .lp-actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:30px}
        .lp-live-chip{display:inline-flex;align-items:center;gap:8px;margin-bottom:26px;padding:8px 14px;border-radius:999px;background:rgba(255,61,61,.1);border:1px solid rgba(255,61,61,.3);font-size:12px;font-weight:800;letter-spacing:.08em}
        .lp-live-chip i{width:7px;height:7px;border-radius:50%;background:#ff4d4d;animation:lpPulse 1.4s infinite}
        @keyframes lpPulse{50%{opacity:.3}}

        /* Proof */
        .lp-proof{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
        .lp-proof div{padding:34px 24px;border-left:1px solid var(--line)}.lp-proof div:first-child{border-left:0;padding-left:0}
        .lp-proof strong{display:block;font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:clamp(44px,5vw,68px);line-height:1}
        .lp-proof span{display:block;margin-top:8px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted2)}

        /* Matches */
        .lp-matches{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:22px;overflow:hidden}
        .lp-match{background:var(--bg);padding:22px;display:block;transition:background .15s}.lp-match:hover{background:var(--panel)}
        .lp-match-top{display:flex;justify-content:space-between;gap:10px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted2);margin-bottom:18px}
        .lp-match-top b{color:var(--muted);white-space:nowrap}.lp-match-top .lp-live{color:#ff6b6b;display:inline-flex;align-items:center;gap:5px}
        .lp-match-row{display:flex;justify-content:space-between;gap:12px;font-size:16px;font-weight:700;padding:5px 0}.lp-match-row strong{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;font-size:26px;line-height:1}
        .lp-match-time{margin:10px 0 0;font-size:13px;color:var(--muted2)}

        /* Competitions */
        .lp-comps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
        .lp-comp{display:block;border-radius:20px;overflow:hidden;border:1px solid var(--line);background:var(--panel);transition:border-color .15s,transform .15s}.lp-comp:hover{border-color:rgba(191,254,0,.35);transform:translateY(-2px)}
        .lp-comp-art{aspect-ratio:16/9;display:grid;place-items:center;background:linear-gradient(135deg,#10161B,#0A0E11);overflow:hidden}
        .lp-comp-art img{width:100%;height:100%;object-fit:cover}.lp-comp-art img.logo{width:42%;height:auto;max-height:70%;object-fit:contain}
        .lp-comp-body{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;padding:20px 22px 22px}
        .lp-comp-body h3{margin:0;font-size:18px;font-weight:800;line-height:1.3}.lp-comp-body p{margin:6px 0 0;font-size:13px;color:var(--muted2)}.lp-comp-body svg{color:var(--ac);flex-shrink:0;margin-top:2px}

        /* Brands */
        .lp-brand{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:72px;align-items:start}
        .lp-pillars{display:grid;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:22px;overflow:hidden}
        .lp-pillar{background:var(--bg);padding:28px 28px 30px;display:grid;grid-template-columns:44px 1fr;gap:18px}
        .lp-pillar svg{color:var(--ac)}.lp-pillar h3{margin:0;font-size:18px;font-weight:800}.lp-pillar p{margin:8px 0 0;color:var(--muted);font-size:15px;line-height:1.6}

        /* Organisers */
        .lp-org{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin-top:8px}
        .lp-org div{border-top:2px solid var(--ac);padding-top:22px}.lp-org h3{margin:0;font-size:18px;font-weight:800}.lp-org p{margin:10px 0 0;color:var(--muted);font-size:15px;line-height:1.6}

        /* Telegram */
        .lp-tg{border-radius:28px;padding:64px;background:radial-gradient(700px 360px at 100% 0%,rgba(255,255,255,.12),transparent 60%),linear-gradient(135deg,#1A7BB0,#0F4F75);display:grid;grid-template-columns:minmax(0,1.2fr) auto;gap:40px;align-items:center}
        .lp-tg .lp-eyebrow{color:#DFF3FF}.lp-tg .lp-lead{color:rgba(255,255,255,.82)}
        .lp-tg-list{display:flex;flex-wrap:wrap;gap:8px 18px;margin:22px 0 0;padding:0;list-style:none;font-size:14px;font-weight:700;color:rgba(255,255,255,.9)}
        .lp-tg-list li:before{content:"✓ ";color:#DFF3FF}
        .lp-tg-actions{display:grid;gap:12px;min-width:260px}
        .lp-tg-actions .lp-btn.tg{background:#fff;color:#0F4F75}

        /* News */
        .lp-news{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px}
        .lp-story{display:block}.lp-story-art{aspect-ratio:16/10;background-image:linear-gradient(135deg,rgba(191,254,0,.08),transparent 60%)!important;border-radius:18px;overflow:hidden;background:var(--panel);border:1px solid var(--line)}
        .lp-story-art img{width:100%;height:100%;object-fit:cover;transition:transform .4s}.lp-story:hover .lp-story-art img{transform:scale(1.03)}
        .lp-story p{margin:18px 0 8px;font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--ac)}
        .lp-story h3{margin:0;font-size:20px;font-weight:800;line-height:1.35}

        @media(max-width:1024px){.lp-matches{grid-template-columns:repeat(2,minmax(0,1fr))}.lp-brand{grid-template-columns:1fr;gap:40px}.lp-tg{grid-template-columns:1fr;padding:44px}}
        @media(max-width:760px){
          .lp-section{padding:80px 0}.lp-hero{padding:120px 0 64px;min-height:auto}
          .lp-hero-foot{grid-template-columns:1fr;gap:0}.lp-hero-copy{font-size:17px}
          .lp-actions .lp-btn{flex:1 1 100%}
          .lp-proof{grid-template-columns:repeat(2,minmax(0,1fr))}.lp-proof div{padding:26px 16px}.lp-proof div:nth-child(odd){border-left:0;padding-left:0}.lp-proof div:nth-child(n+3){border-top:1px solid var(--line)}
          .lp-matches{grid-template-columns:1fr}.lp-match:nth-child(n+5){display:none}.lp-comps,.lp-news,.lp-org{grid-template-columns:1fr}
          .lp-tg{padding:32px 22px;border-radius:22px}.lp-tg-actions{min-width:0}
          .lp-pillar{grid-template-columns:1fr;gap:12px;padding:24px}
        }
        .lh-hero-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:56px;align-items:center}
        .lp-hero.lh-has-feature{min-height:auto;padding:72px 0 88px;align-items:center}
        .lh-has-feature .lp-h1{font-size:clamp(68px,10.5vw,168px)}
        @media(max-width:1024px){.lh-hero-grid{grid-template-columns:1fr;gap:0}}
        @media(max-width:760px){.lh-has-feature .lp-hero-copy{display:none}.lp-hero.lh-has-feature{padding:40px 0 56px}}
        .lp-standalone .lp-hero{min-height:auto;padding:28px 0 40px}.lp-standalone .lp-h1{font-size:clamp(56px,16vw,120px)}
        .lp-standalone .lp-hero-copy{display:none}
        ${LIVE_HOME_CSS}
        @media(prefers-reduced-motion:reduce){.lp *{animation:none!important;transition:none!important}}
      `}</style>

      <LiveTicker live={live} completed={completed} upcoming={upcoming} />

      {/* HERO */}
      <section className={`lp-hero ${live.length || upcoming.length || completed.length ? "lh-has-feature" : ""}`} aria-labelledby="lp-title">
        <div className="lp-wrap lh-hero-grid">
          <div>
            {live.length > 0 && <Link to="/match-centre" className="lp-live-chip"><i />{live.length} {live.length === 1 ? "MATCH" : "MATCHES"} LIVE NOW</Link>}
            <h1 id="lp-title" className="lp-h1"><span>African sport</span><span className="accent">lives here.</span></h1>
            <p className="lp-hero-copy" style={{ marginTop: 32 }}>Live scores, tables and verified records from campus courts to national leagues. One home for the fans, the organisers and the brands behind African sport.</p>
            <div className="lp-actions">
              <Link to="/competitions" className="lp-btn primary">Explore competitions <ArrowRight size={17} /></Link>
              <Link to="/partnerships" className="lp-btn ghost">Partner with SKOR</Link>
            </div>
            <a href={botUrl} target="_blank" rel="noopener noreferrer" className="lp-more" style={{ marginTop: 22 }}><Send size={16} color={TG} fill={TG} /> Live alerts on Telegram</a>
          </div>
          <FeaturedMatch live={live} upcoming={upcoming} completed={completed} />
        </div>
      </section>

      {/* PROOF */}
      {proof.length > 0 && (
        <div className="lp-wrap"><div className="lp-proof">{proof.map(([label, v]) => <div key={label}><strong>{compact(v)}+</strong><span>{label}</span></div>)}</div></div>
      )}

      {/* MATCHDAY */}
      {matchday.length > 0 && (
        <section className="lp-section" style={{ borderTop: 0 }} aria-labelledby="lp-matchday">
          <div className="lp-wrap">
            <div className="lp-head"><div><Eyebrow>Matchday</Eyebrow><h2 id="lp-matchday" className="lp-h2">Every match, as it happens.</h2></div><Link to="/match-centre" className="lp-more">Match centre <ArrowRight size={16} /></Link></div>
            <div className="lp-matches">{matchday.map((m) => <MatchTile key={m.id} match={m} />)}</div>
          </div>
        </section>
      )}

      {/* LIVE PULSE: latest goals and in-form players */}
      <section className="lp-section" aria-labelledby="lp-pulse">
        <div className="lp-wrap">
          <div className="lp-head"><div><Eyebrow>Right now</Eyebrow><h2 id="lp-pulse" className="lp-h2">The pulse of the game.</h2></div><Link to="/live" className="lp-more">Live centre <ArrowRight size={16} /></Link></div>
          <div className="lh-grid">
            <JustInGoals hide={(g) => isWaug({ name: g.competition })} />
            <InFormPlayers players={home.top_players || []} />
          </div>
        </div>
      </section>

      <div className="lp-wrap" style={{ paddingBlock: 12 }}><CommercialSponsorSlot placementKey="home_feed_inline" /></div>

      {/* COMPETITIONS */}
      {competitions.length > 0 && (
        <section className="lp-section" aria-labelledby="lp-comps">
          <div className="lp-wrap">
            <div className="lp-head"><div><Eyebrow>Competitions</Eyebrow><h2 id="lp-comps" className="lp-h2">The competitions<br />that matter here.</h2></div><Link to="/competitions" className="lp-more">All competitions <ArrowRight size={16} /></Link></div>
            <div className="lp-comps">{competitions.map((c) => <CompetitionTile key={c.id} c={c} />)}</div>
          </div>
        </section>
      )}

      {/* BRANDS */}
      <section className="lp-section" aria-labelledby="lp-brands">
        <div className="lp-wrap lp-brand">
          <div>
            <Eyebrow>For brands</Eyebrow>
            <h2 id="lp-brands" className="lp-h2">Put your brand where African sport lives.</h2>
            <p className="lp-lead">Fans come to SKOR every matchday for scores, tables, predictions and awards. Partners sit inside those moments, on the pages and on the images fans share, with reporting you can take to your board.</p>
            <div className="lp-actions"><Link to="/partnerships" className="lp-btn primary">Become a partner <ArrowRight size={17} /></Link><Link to="/contact" className="lp-btn ghost">Talk to our team</Link></div>
          </div>
          <div className="lp-pillars">
            {[
              [Megaphone, "Presented-by moments", "Own Team of the Week, Fan Man of the Match, Predict or the awards for a competition, with your name on every page and vote."],
              [ImageIcon, "Shared on every Status", "Results, tables and fan predictions become images fans post to WhatsApp, Instagram and X, carrying your brand with them."],
              [BarChart3, "Reporting you can trust", "Impressions, clicks and reach per placement, from verified match data, not estimates."],
              [ShieldCheck, "A safe, verified context", "Organiser-approved squads and officially confirmed results. Your brand sits next to real sport, not rumours."],
            ].map(([Icon, title, text]) => <div key={title} className="lp-pillar"><Icon size={26} /><div><h3>{title}</h3><p>{text}</p></div></div>)}
          </div>
        </div>
      </section>

      {/* ORGANISERS */}
      <section className="lp-section" aria-labelledby="lp-org">
        <div className="lp-wrap">
          <div className="lp-head"><div><Eyebrow>For organisers</Eyebrow><h2 id="lp-org" className="lp-h2">Run your competition<br />like a professional league.</h2></div><Link to="/organizers" className="lp-btn ghost">See how it works <ArrowRight size={16} /></Link></div>
          <div className="lp-org">
            <div><h3>Registration to final whistle</h3><p>Club and player registration, ID passes, fixtures, lineups and a live Match Desk in one place.</p></div>
            <div><h3>Results that update everything</h3><p>Full time updates the table, player stats, awards and fan games automatically.</p></div>
            <div><h3>A season your fans follow</h3><p>A public competition site, fan predictions, polls and Telegram alerts, plus documents ready to print.</p></div>
          </div>
        </div>
      </section>

      {/* TELEGRAM */}
      {!standalone && (
      <section className="lp-section" aria-labelledby="lp-app">
        <div className="lp-wrap">
          <div className="lp-tg">
            <div>
              <p className="lp-eyebrow">The SKOR app</p>
              <h2 id="lp-app" className="lp-h2">SKOR on your Home Screen.</h2>
              <p className="lp-lead">Install SKOR free, straight from the browser. No app store, under 2 MB, and it keeps working when the network is weak.</p>
              <ul className="lp-tg-list"><li>Android</li><li>iPhone</li><li>Computer</li><li>Goal alerts</li></ul>
            </div>
            <div className="lp-tg-actions">
              <Link to="/app" className="lp-btn primary"><Download size={17} /> Get the app</Link>
            </div>
          </div>
        </div>
      </section>
      )}

      <section className="lp-section" aria-labelledby="lp-tg">
        <div className="lp-wrap">
          <div className="lp-tg">
            <div>
              <p className="lp-eyebrow">SKOR on Telegram</p>
              <h2 id="lp-tg" className="lp-h2">Never miss a goal.</h2>
              <p className="lp-lead">Follow your competitions, clubs and players and get kick-off, goal and full-time alerts straight to Telegram. Join the channel for the day's biggest results and stories.</p>
              <ul className="lp-tg-list"><li>Kick-off reminders</li><li>Goals and full time</li><li>Table changes</li><li>Free</li></ul>
            </div>
            <div className="lp-tg-actions">
              <a href={botUrl} target="_blank" rel="noopener noreferrer" className="lp-btn tg"><BellRing size={17} /> Get personal alerts</a>
              <a href={TG_CHANNEL} target="_blank" rel="noopener noreferrer" className="lp-btn tg-ghost"><Send size={17} /> Join the channel</a>
            </div>
          </div>
        </div>
      </section>

      {/* NEWS */}
      {news.length > 0 && (
        <section className="lp-section" aria-labelledby="lp-news">
          <div className="lp-wrap">
            <div className="lp-head"><div><Eyebrow>Stories</Eyebrow><h2 id="lp-news" className="lp-h2">From the pitch.</h2></div><Link to="/news" className="lp-more">All stories <ArrowRight size={16} /></Link></div>
            <div className="lp-news">{news.map((p) => (
              <Link key={p.id} to={`/news/${encodeURIComponent(p.slug || p.id)}`} className="lp-story">
                <div className="lp-story-art"><SafeImg src={p.cover_image || p.cover_image_url} /></div>
                <p>{p.category || "News"}</p><h3>{p.title}</h3>
              </Link>
            ))}</div>
          </div>
        </section>
      )}

      <div className="lp-wrap" style={{ padding: "24px 0 72px" }}><NewsletterSignup /></div>
      <Footer hideWaug />
    </div>
  );
}
