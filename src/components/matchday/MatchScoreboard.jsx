import React, { useMemo } from "react";
import { SponsorSeen } from "@/lib/sponsorTracking";
import { loadTeamLogo } from "@/components/team/TeamCrest";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Link2, LockKeyhole, MapPin } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { isWalkover, isAwardedResult } from "@/lib/footballResults";
import { isFreeKickGoal } from "@/lib/goalTypes";
import { renderScoreboardCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import SponsorLiveBadge from "@/components/sponsors/SponsorLiveBadge";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";

// Match Centre scoreboard: score, live clock, scorers and red cards, and one-tap sharing (WhatsApp, image, link).
// Reads the same cached event list as the timeline ("match-events"), so it adds no extra realtime channel.
const PUBLISHED = new Set(["approved", "confirmed", "verified", "published"]);
const GOALS = new Set(["goal", "penalty_goal", "penalty", "own_goal"]);
const initials = (name) => { const w = String(name || '?').split(/\s+/).filter(Boolean); return ((w.length > 1 ? w.map((x) => x[0]).join('') : w[0] || '?').slice(0, 2)).toUpperCase(); };

function Crest({ name, logo, color }) {
  return (
    <div className="mx-auto grid h-16 w-16 place-items-center overflow-hidden rounded-[1.25rem] font-heading text-2xl text-[#071008] shadow-xl sm:h-24 sm:w-24 sm:text-4xl" style={{ background: logo ? "rgba(255,255,255,.06)" : color }}>
      {logo ? <img src={logo} alt="" className="h-full w-full object-contain p-2" /> : initials(name)}
    </div>
  );
}

function phase(match, clock) {
  const status = String(match.status || "").toLowerCase();
  const period = String(match.match_period || match.period || "").toUpperCase().replace(/\s+/g, "_");
  if (["completed", "finished", "full-time", "ft"].includes(status)) return { key: "ft", label: isWalkover(match) ? "Awarded walkover" : isAwardedResult(match) ? "Awarded result" : "Full time", share: isAwardedResult(match) ? "AWARDED" : "FULL TIME" };
  if (status === "live" || status.includes("half")) {
    if (period.includes("HALF_TIME") || status.includes("half")) return { key: "ht", label: "Half time", share: "HALF TIME" };
    if (period.includes("PENALT")) return { key: "live", label: "Penalties", share: "PENALTIES" };
    const extra = period.includes("EXTRA") ? " · ET" : period.includes("SECOND") ? " · 2nd half" : period.includes("FIRST") ? " · 1st half" : "";
    return { key: "live", label: `Live${extra}`, share: "LIVE", minute: clock.minute, time: `${clock.minute}:${String(clock.second).padStart(2, "0")}` };
  }
  if (status === "postponed" || status === "cancelled") return { key: "off", label: match.status, share: String(match.status).toUpperCase() };
  return { key: "pre", label: "Upcoming", share: "MATCHDAY" };
}

export default function MatchScoreboard({ match, tournament, titleSponsor }) {
  const clock = usePersistentMatchClock(match);
  const p = phase(match, clock);
  const showScore = ["live", "ht", "ft"].includes(p.key);
  const { data: events = [] } = useQuery({
    queryKey: ["match-events", match.id],
    queryFn: async () => (await skor.entities.MatchEvent.filter({ match_id: match.id }, "minute", 200)) ?? [],
    enabled: !!match.id && showScore,
    staleTime: 30000,
    refetchInterval: p.key === "live" ? 30000 : false,
  });
  const { goals, reds } = useMemo(() => {
    const ok = events.filter((e) => !e.status || PUBLISHED.has(String(e.status).toLowerCase()));
    const sideOf = (e, flip) => { const home = String(e.team_id) === String(match.home_team_id); return (flip ? !home : home) ? "home" : "away"; };
    return {
      goals: ok.filter((e) => GOALS.has(e.event_type)).map((e) => ({
        side: sideOf(e, e.event_type === "own_goal"), player: e.player_name, minute: e.minute,
        note: e.event_type === "own_goal" ? "OG" : /penalty/.test(e.event_type) ? "P" : isFreeKickGoal(e) ? "FK" : "",
      })),
      reds: ok.filter((e) => e.event_type === "red_card").map((e) => ({ side: sideOf(e), player: e.player_name, minute: e.minute })),
    };
  }, [events, match.home_team_id]);

  const homePens = match.home_penalty_score ?? match.home_score_pens;
  const awayPens = match.away_penalty_score ?? match.away_score_pens;
  const hasPens = homePens != null && awayPens != null && !(Number(homePens) === 0 && Number(awayPens) === 0);
  const date = match.match_date ? new Date(`${match.match_date}T${match.match_time || "00:00"}`) : null;
  const dateText = date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : null;
  const round = match.round_name || match.stage || match.group_name || null;
  const competition = tournament?.name || "";
  const url = `${window.location.origin}/matches/${encodeURIComponent(match.id)}?view=result`;
  const scoreText = showScore ? `${match.home_team_name} ${match.home_score ?? 0}-${match.away_score ?? 0} ${match.away_team_name}` : `${match.home_team_name} vs ${match.away_team_name}`;
  const shareLine = `${p.key === "live" ? `LIVE ${p.minute}' · ` : p.key === "ht" ? "HT · " : p.key === "ft" ? "FT · " : ""}${scoreText}${hasPens ? ` (${homePens}-${awayPens} pens)` : ""}${competition ? ` · ${competition}` : ""}`;

  const image = async () => renderScoreboardCard({
    homeLogo: (await loadTeamLogo(match.home_team_id))?.logo, awayLogo: (await loadTeamLogo(match.away_team_id))?.logo,
    competition, round, home: match.home_team_name, away: match.away_team_name,
    homeScore: showScore ? match.home_score ?? 0 : "-", awayScore: showScore ? match.away_score ?? 0 : "-",
    status: p.share, minute: p.minute,
    info: [round, dateText, match.venue].filter(Boolean).join(" · "),
    goals, reds, pens: hasPens ? { home: homePens, away: awayPens } : null,
    motm: p.key === "ft" && match.man_of_match_name ? { name: match.man_of_match_name } : null,
    sponsor: titleSponsor?.name ? { name: titleSponsor.name } : null,
  });
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${shareLine}\n${url}`)}`;
  const copy = async () => { try { await navigator.clipboard.writeText(`${shareLine}\n${url}`); toast.success("Match link copied"); } catch { toast.error("Could not copy the link"); } };

  const pill = p.key === "live" ? "border-red-400/50 bg-red-500/15 text-red-200" : p.key === "ht" ? "border-amber-300/40 bg-amber-300/10 text-amber-200" : p.key === "ft" ? "border-[#BFFE00]/40 bg-[#BFFE00]/10 text-[#D9FF74]" : "border-white/15 bg-white/5 text-white/70";
  const Scorers = ({ s }) => {
    const rows = [...goals.filter((g) => g.side === s).map((g) => ({ ...g, icon: "⚽" })), ...reds.filter((r) => r.side === s).map((r) => ({ ...r, icon: "🟥" }))]
      .sort((a, b) => (Number(a.minute) || 0) - (Number(b.minute) || 0));
    return <div className={`space-y-1 ${s === "away" ? "text-right" : ""}`}>{rows.map((r, i) => <p key={i} className="truncate">{s === "home" && `${r.icon} `}{r.player || (r.icon === "⚽" ? "Goal" : "Red card")} {r.minute != null ? `${r.minute}'` : ""}{r.note ? ` (${r.note})` : ""}{s === "away" && ` ${r.icon}`}</p>)}</div>;
  };

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-[#BFFE00]/20 bg-[radial-gradient(circle_at_50%_-10%,rgba(191,254,0,.2),transparent_55%),linear-gradient(180deg,#121C15,#0A100C)] px-4 pb-4 pt-5 shadow-2xl shadow-black/40 sm:px-8 sm:pb-6 sm:pt-7">
      <div className="mb-5 flex items-center justify-center">
        <span className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[10px] font-black uppercase tracking-[.18em] ${pill}`}>
          {p.key === "live" && <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />}
          {p.key === "ft" && match.locked && <LockKeyhole className="h-3 w-3" />}
          {p.label}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-8">
        <div className="min-w-0 text-center"><Crest name={match.home_team_name} logo={match.home_team_logo_url || match.home_logo_url} color="#BFFE00" /><p className="mt-2 line-clamp-2 text-sm font-black leading-tight sm:text-xl">{match.home_team_name}</p></div>
        <div className="min-w-[7.5rem] text-center sm:min-w-[13rem]">
          {showScore ? (
            <p className="font-heading text-7xl leading-[.85] tracking-wide sm:text-9xl">{match.home_score ?? 0}<span className="mx-1 text-white/25">:</span>{match.away_score ?? 0}</p>
          ) : (
            <p className="font-heading text-5xl text-white/35 sm:text-7xl">VS</p>
          )}
          {p.key === "live" && p.time && <p className="mt-1 font-heading text-2xl tracking-widest text-[#BFFE00]">{p.time}</p>}
          {!showScore && dateText && <p className="mt-1 text-xs font-bold text-[#D9FF74]">{dateText}{match.match_time ? ` · ${match.match_time}` : ""}</p>}
          {hasPens && <p className="mt-2 inline-block rounded-full bg-black/30 px-3 py-1 text-[11px] font-black text-[#D9FF74]">{homePens}-{awayPens} on penalties</p>}
          {titleSponsor && p.key === "live" && <div className="mt-2 flex justify-center"><SponsorSeen sponsor={titleSponsor} placement="match_scoreboard"><SponsorLiveBadge sponsor={titleSponsor} /></SponsorSeen></div>}
        </div>
        <div className="min-w-0 text-center"><Crest name={match.away_team_name} logo={match.away_team_logo_url || match.away_logo_url} color="#5BC0FF" /><p className="mt-2 line-clamp-2 text-sm font-black leading-tight sm:text-xl">{match.away_team_name}</p></div>
      </div>

      {(goals.length > 0 || reds.length > 0) && (
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-dashed border-white/10 pt-3 text-[11px] text-white/75 sm:text-sm"><Scorers s="home" /><Scorers s="away" /></div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-white/50 sm:text-xs">
        {round && <span className="font-bold uppercase tracking-wider">{round}</span>}
        {dateText && showScore && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />{dateText}</span>}
        {match.venue && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{match.venue}</span>}
      </div>

      <div className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-2">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-sm font-black text-[#04210F]">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.6a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.2-.2-.5-.3Z" /></svg>
          WhatsApp
        </a>
        <ShareImageButton render={image} title={shareLine} url={url} filename={`skor-${String(match.home_team_name || "home").replace(/\W+/g, "-")}-${String(match.away_team_name || "away").replace(/\W+/g, "-")}.png`} label="Share scoreboard" className="!min-h-11 !rounded-2xl !border-0 !bg-[#BFFE00] !text-sm !font-black !text-[#071008]" />
        <button type="button" onClick={copy} aria-label="Copy match link" title="Copy match link" className="grid min-h-11 w-11 place-items-center rounded-2xl bg-white/[.08] text-white"><Link2 className="h-4 w-4" /></button>
      </div>
    </section>
  );
}
