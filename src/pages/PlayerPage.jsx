import PlayerSportsStats, { hasSportStats } from '@/components/player/PlayerSportsStats';
import PlayerCertificatesList from "@/components/certificates/PlayerCertificatesList";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ChevronLeft, FileText, Loader2, Pencil, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import PublicFollowButton from "@/components/fans/PublicFollowButton";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderPlayerCard } from "@/lib/shareCards";
import MediaGallery from "@/components/media/MediaGallery";
import PlayerCompetitionAwards from "@/components/player/PlayerCompetitionAwards";
import AthleteGamesHistory from "@/components/player/AthleteGamesHistory";
import PlayerQRCode from "@/components/player/PlayerQRCode";
import PhotoGate from "@/components/player/PhotoGate";
import { PlayerAnalysisCard } from "@/components/analysis/AnalysisStats";

// One player page for everyone (fans, teams, scouts): cinematic hero, stats, form, scout snapshot, career.
const card = "rounded-3xl border border-white/10 bg-[#0D1310] p-4";
const ratingBg = (r) => (r == null ? "#2A332D" : r >= 8 ? "#BFFE00" : r >= 7 ? "#9BD94A" : r >= 6 ? "#F5C518" : "#FF8A5C");
const resBg = { W: "#BFFE00", D: "#F5C518", L: "#FF6B6B" };
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const n = (v) => Number(v || 0);

function scoutSnapshot(t, position) {
  const apps = n(t.apps); if (!apps) return { bars: [], tags: [] };
  const gpg = n(t.g) / apps, gapg = (n(t.g) + n(t.a)) / apps, apg = n(t.a) / apps, win = (100 * n(t.w)) / apps;
  const mpg = n(t.g) > 0 && n(t.mins) > 0 ? Math.round(n(t.mins) / n(t.g)) : null;
  const cardsPg = (n(t.y) + 2 * n(t.rc)) / apps;
  const keeper = /gk|goal/i.test(position || "") || n(t.saves) > 0;
  const bars = [
    ["Goals / game", gpg.toFixed(2), Math.min(100, gpg * 100)],
    ["G+A / game", gapg.toFixed(2), Math.min(100, (gapg / 1.5) * 100)],
    ...(mpg ? [["Mins / goal", String(mpg), Math.max(5, Math.min(100, ((400 - mpg) / 360) * 100))]] : []),
    ["Win rate", `${Math.round(win)}%`, win],
    ...(keeper ? [["Clean sheets", String(n(t.cs)), Math.min(100, (n(t.cs) / apps) * 100)]] : []),
    ["Discipline", `${n(t.y)} 🟨${n(t.rc) ? ` ${n(t.rc)} 🟥` : ""}`, Math.max(5, 100 - cardsPg * 120)],
  ];
  const tags = [];
  if (apps >= 3 && gpg >= 0.6) tags.push("Clinical finisher");
  if (apps >= 3 && gapg >= 1) tags.push("Goal machine");
  if (apps >= 3 && apg >= 0.35) tags.push("Creator");
  if (keeper && apps >= 3 && n(t.cs) / apps >= 0.4) tags.push("Safe hands");
  if (apps >= 4 && win >= 60) tags.push("Winner");
  if (n(t.motm) >= 2) tags.push("Big-game player");
  if (apps >= 5 && n(t.starts) / apps >= 0.8) tags.push("Reliable starter");
  if (apps >= 5 && cardsPg <= 0.1) tags.push("Disciplined");
  return { bars, tags };
}

export default function PlayerPage({ profileRef }) {
  const params = useParams();
  const [search] = useSearchParams();
  const ref = profileRef || params.slug || search.get("id");
  const [tab, setTab] = useState("overview");
  const { data, isLoading, error } = useQuery({
    queryKey: ["player-page", ref], enabled: !!ref, retry: false, staleTime: 60000,
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_player_page", { p_ref: ref }); if (e) throw new Error(e.message); return d; },
  });
  const p = data?.profile || {}, t = data?.totals || {};
  const { data: sportStats } = useQuery({ queryKey: ["player-sport-stats", p.id], enabled: !!p.id, staleTime: 300000, queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_player_sport_stats", { p_profile_id: p.id }); return e ? null : d; } });
  const navigate = useNavigate();
  // One address per player: /athlete/<name>. Number links (/player?id=…), /players/<name> and old name links move there.
  useEffect(() => {
    if (!p.slug || profileRef === undefined && params.slug === p.slug && window.location.pathname.startsWith("/athlete/")) return;
    const keep = new URLSearchParams(window.location.search); keep.delete("id");
    const qs = keep.toString();
    navigate(`/athlete/${encodeURIComponent(p.slug)}${qs ? `?${qs}` : ""}${window.location.hash}`, { replace: true });
  }, [p.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const snap = useMemo(() => scoutSnapshot(t, p.position), [t, p.position]);
  usePageMeta(data ? {
    title: `${p.name} | ${p.position || "Player"} | SKOR Africa`,
    description: `${p.name}${p.team ? ` (${p.team})` : ""}: ${n(t.apps)} apps, ${n(t.g)} goals, ${n(t.a)} assists. Verified match record and scout snapshot on SKOR Africa.`,
    url: `https://skor.africa/athlete/${p.slug}`, image: p.photo || undefined, type: "profile",
    structuredData: { "@context": "https://schema.org", "@type": "Person", name: p.name, image: p.photo || undefined, url: `https://skor.africa/athlete/${p.slug}` },
  } : { title: "Player | SKOR Africa" });

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-7 w-7 animate-spin text-[#BFFE00]" /></div>;
  if (error || !data) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><div><p className="text-lg font-black">{error?.message === "This profile is private" ? "This profile is private" : "Player not found"}</p><Link to="/players" className="mt-3 inline-block text-sm font-black text-[#BFFE00]">Browse players</Link></div></div>;

  const names = String(p.name || "").trim().split(/\s+/);
  const first = names.slice(0, -1).join(" ") || names[0], last = names.length > 1 ? names[names.length - 1] : "";
  const initials = names.map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const shareCard = (photo) => renderPlayerCard({
    name: p.name, position: p.position, number: p.number, team: p.team, competition: p.competition, rating: t.rating, photo: photo || p.photo,
    stats: [{ label: "Apps", value: n(t.apps) }, { label: "Goals", value: n(t.g) }, { label: "Assists", value: n(t.a) }, n(t.cs) > 0 && /gk|goal/i.test(p.position || "") ? { label: "Clean sheets", value: n(t.cs) } : { label: "MOTM", value: n(t.motm) }],
  });
  const stats = [["Apps", n(t.apps)], ["Goals", n(t.g), true], ["Assists", n(t.a)], ["Avg rating", t.rating != null ? Number(t.rating).toFixed(1) : "–"], [n(t.mins) ? "Minutes" : "Wins", n(t.mins) ? n(t.mins).toLocaleString() : n(t.w)], ["MOTM", n(t.motm)]];
  const tabs = [["overview", "Overview"], ["matches", "Matches"], ...(hasSportStats(sportStats) ? [["sports", "Sports"]] : []), ["career", "Career"], ["media", "Media"]];

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <div className="mx-auto max-w-2xl">
        {/* Hero */}
        <section className="relative h-[340px] overflow-hidden sm:h-[380px]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(191,254,0,.32),transparent_55%),linear-gradient(160deg,#1C3A25,#0A140E)]" />
          {p.cover && <img src={p.cover} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
          <span className="absolute right-4 top-3 font-heading text-[130px] leading-none text-white/[.07]">{p.number || ""}</span>
          <div className="absolute bottom-0 right-0 h-[310px] w-[58%] overflow-hidden [clip-path:polygon(18%_0,100%_0,100%_100%,0_100%)] sm:h-[350px]">
            {p.photo ? <img src={p.photo} alt={p.name} className="h-full w-full object-cover object-top" /> : <div className="grid h-full w-full place-items-center bg-[linear-gradient(180deg,#3A5A43,#1A2C20)] font-heading text-8xl text-[#BFFE00]/60">{initials}</div>}
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,11,8,0)_35%,#070B08_97%)]" />
          <button type="button" onClick={() => window.history.back()} aria-label="Back" className="absolute left-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-black/40 backdrop-blur"><ChevronLeft className="h-5 w-5" /></button>
          <div className="absolute bottom-4 left-4 right-[38%]">
            {p.verified ? <span className="inline-flex items-center gap-1 rounded-lg bg-[#BFFE00] px-2 py-0.5 text-[10px] font-black tracking-wider text-black"><BadgeCheck className="h-3.5 w-3.5" />VERIFIED</span>
              : <span className="inline-flex rounded-lg bg-white/10 px-2 py-0.5 text-[10px] font-black tracking-wider text-white/70">SKOR RECORD</span>}
            <h1 className="mt-2 font-heading text-5xl leading-[.88] sm:text-6xl">{first}<br />{last}</h1>
            <p className="mt-2 text-sm"><b className="text-[#BFFE00]">{p.position || "Player"}</b>{p.number ? ` · #${p.number}` : ""}{p.age ? ` · ${p.age} yrs` : ""}{p.flag ? ` · ${p.flag}` : ""}</p>
            <p className="mt-0.5 truncate text-xs text-white/55">{[p.team, p.competition].filter(Boolean).join(" · ")}</p>
          </div>
        </section>

        <div className="space-y-3 px-4">
          <div className="grid grid-cols-3 gap-2">
            <PublicFollowButton targetType="player" targetId={p.id} targetName={p.name} />
            <PhotoGate hasPhoto={!!p.photo} canUpload={!!p.is_owner} label="Share card" className="!min-h-11 bg-white/[.08]">{(photo) => <ShareImageButton render={() => shareCard(photo)} title={`${p.name} on SKOR Africa`} url={`${window.location.origin}/players/${p.slug}`} filename={`skor-${String(p.name).replace(/\W+/g, "-")}.png`} label="Share card" className={photo ? "!min-h-12 !rounded-xl !border-0 !bg-[#BFFE00] !text-sm !font-black !text-black" : "!min-h-11 !rounded-xl !border-0 !bg-white/[.08] !text-xs !font-black"} />}</PhotoGate>
            {p.is_owner
              ? <Link to={`/player?id=${encodeURIComponent(p.id)}&manage=1`} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white/[.08] text-xs font-black"><Pencil className="h-4 w-4" />Manage</Link>
              : <a href="#scout" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white/[.08] text-xs font-black"><Search className="h-4 w-4" />Scout</a>}
          </div>

          <Link to={`/player/cv/${encodeURIComponent(p.slug)}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#BFFE00]/40 bg-[#BFFE00]/10 text-sm font-black text-[#BFFE00]"><FileText className="h-4 w-4" />Player CV · download or share</Link>
          {p.is_owner && <PlayerQRCode profile={{ id: p.id }} />}
          <PlayerCertificatesList playerRef={p.slug || p.id} />

          <div className="grid grid-cols-3 gap-2">
            {stats.map(([l, v, hi]) => <div key={l} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3 text-center"><p className={`font-heading text-3xl leading-none ${hi ? "text-[#BFFE00]" : ""}`}>{v}</p><p className="mt-1 text-[9px] font-black uppercase tracking-[.12em] text-white/50">{l}</p></div>)}
          </div>

          {(data.form || []).length > 0 && (
            <section className={card}>
              <div className="flex items-center justify-between"><h2 className="text-sm font-black">Form · last {data.form.length}</h2><span className="text-[11px] text-white/45">Newest on the right</span></div>
              <div className="mt-2 flex gap-1.5">
                {data.form.map((f, i) => (
                  <div key={i} className="flex-1 text-center">
                    <span className="grid h-10 place-items-center rounded-xl font-heading text-lg text-black" style={{ background: f.rating != null ? ratingBg(Number(f.rating)) : resBg[f.res] }}>{f.rating != null ? Number(f.rating).toFixed(1) : f.res}</span>
                    <span className="mt-1 block truncate text-[9px] text-white/45">{(f.opponent || "").split(" ")[0]}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section id="scout" className={`${card} scroll-mt-20 border-[#BFFE00]/30`}>
            <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Scout snapshot</p>
            {snap.bars.length === 0 ? <p className="mt-2 text-sm text-white/55">No verified matches yet.</p> : (
              <>
                <div className="mt-3 space-y-2.5">
                  {snap.bars.map(([l, v, pct]) => (
                    <div key={l} className="grid grid-cols-[100px_1fr_56px] items-center gap-2 text-xs">
                      <span className="text-white/75">{l}</span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-[#BFFE00]" style={{ width: `${Math.max(3, pct)}%` }} /></span>
                      <b className="text-right">{v}</b>
                    </div>
                  ))}
                </div>
                {snap.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{snap.tags.map((x) => <span key={x} className="rounded-full bg-[#BFFE00]/15 px-2.5 py-1 text-[11px] font-black text-[#BFFE00]">{x}</span>)}</div>}
                <p className="mt-3 text-[11px] leading-snug text-white/45">From {n(t.apps)} verified match{n(t.apps) === 1 ? "" : "es"} ({n(t.w)}W {n(t.d)}D {n(t.l)}L). {data.coverage?.note}</p>
                {(p.open_to_trials || p.open_to_transfer) && <p className="mt-2 inline-flex rounded-full bg-sky-400/15 px-3 py-1 text-[11px] font-black text-sky-300">Open to {[p.open_to_trials && "trials", p.open_to_transfer && "transfer"].filter(Boolean).join(" and ")}</p>}
              </>
            )}
          </section>

          <PlayerAnalysisCard profileId={p.id} className={card} />

          <nav className="sticky top-16 z-10 -mx-4 bg-[#070B08]/95 px-4 py-2 backdrop-blur">
            <div className="flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1">{tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 rounded-xl text-xs font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}>{l}</button>)}</div>
          </nav>

          {tab === "overview" && (
            <>
              {hasSportStats(sportStats) && !Number(t.apps) && <PlayerSportsStats data={sportStats} />}
              {(data.honours || []).length > 0 && (
                <section className={card}>
                  <h2 className="text-sm font-black">Honours</h2>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    {data.honours.slice(0, 6).map((h, i) => <div key={i} className="rounded-2xl bg-white/[.04] p-2.5"><p className="text-2xl">{h.type === "top_scorer" || /golden boot/i.test(h.label) ? "⚽" : /goalkeeper|glove/i.test(h.label) ? "🧤" : /motm|man of|player of the tournament/i.test(h.label) ? "⭐" : h.type === "official_award" ? "🏆" : "🏅"}</p><p className="mt-1 text-[11px] font-black leading-tight">{h.type === "top_scorer" ? `Top scorer · ${h.count}` : `${h.count > 1 ? `${h.count}× ` : ""}${h.label}`}</p><p className="mt-0.5 truncate text-[9px] text-white/45">{h.tournament}</p></div>)}
                  </div>
                </section>
              )}
              {(data.seasons || []).length > 0 && (
                <section className={`${card} p-0`}>
                  <div className="grid grid-cols-[1fr_36px_36px_36px_42px] gap-1 border-b border-white/[.06] px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-white/45"><span>Competition</span><span className="text-center">App</span><span className="text-center">G</span><span className="text-center">A</span><span className="text-center">Rtg</span></div>
                  {data.seasons.map((s) => (
                    <div key={s.tournament_id} className="grid grid-cols-[1fr_36px_36px_36px_42px] items-center gap-1 border-b border-white/[.04] px-4 py-2.5 text-sm last:border-0">
                      <span className="min-w-0"><b className="block truncate">{s.tournament}</b><span className="block truncate text-[11px] text-white/45">{s.team}</span></span>
                      <span className="text-center">{s.apps}</span><span className="text-center font-black text-[#BFFE00]">{s.g}</span><span className="text-center">{s.a}</span><span className="text-center">{s.rating ?? "–"}</span>
                    </div>
                  ))}
                </section>
              )}
              <RecentMatches rows={(data.recent || []).slice(0, 5)} onMore={() => setTab("matches")} />
              {p.bio && <section className={card}><h2 className="text-sm font-black">About</h2><p className="mt-2 whitespace-pre-line text-sm text-white/70">{p.bio}</p></section>}
              {!p.claimed && <section className={`${card} text-center`}><p className="text-xs text-white/55">Is this you?</p><Link to={`/player-hub?claim=${encodeURIComponent(p.id)}`} className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black">Claim this profile</Link></section>}
            </>
          )}
          {tab === "matches" && <RecentMatches rows={data.recent || []} />}
          {tab === "sports" && <PlayerSportsStats data={sportStats} />}
          {tab === "career" && <div className="space-y-3"><PlayerCompetitionAwards profileId={p.id} />{p.sport_person_id && <AthleteGamesHistory sportPersonId={p.sport_person_id} />}</div>}
          {tab === "media" && <MediaGallery playerId={p.id} title={`${p.name} media`} />}
        </div>
      </div>
    </div>
  );
}

function RecentMatches({ rows, onMore }) {
  if (!rows.length) return <section className={`${card} text-sm text-white/55`}>No finished matches yet.</section>;
  return (
    <section className={card}>
      <div className="flex items-center justify-between"><h2 className="text-sm font-black">Recent matches</h2>{onMore && <button type="button" onClick={onMore} className="text-xs font-black text-[#BFFE00]">All →</button>}</div>
      <div className="mt-1 divide-y divide-white/[.05]">
        {rows.map((m) => (
          <Link key={m.match_id} to={`/matches/${encodeURIComponent(m.match_id)}?view=result`} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="grid h-9 w-11 shrink-0 place-items-center rounded-xl text-xs font-black text-black" style={{ background: m.rating != null ? ratingBg(Number(m.rating)) : resBg[m.res] }}>{m.rating != null ? Number(m.rating).toFixed(1) : m.res}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">v {m.opponent} <b>{m.gf ?? 0}-{m.ga ?? 0} {m.res}</b></span>
              <span className="block truncate text-[11px] text-white/45">{[`${"⚽".repeat(Math.min(n(m.g), 5))}${"🅰️".repeat(Math.min(n(m.a), 3))}${n(m.y) ? "🟨" : ""}${n(m.r) ? "🟥" : ""}${m.motm ? "⭐" : ""}`, m.round, fmtDate(m.date)].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
