import {isWalkover,isAwardedResult} from '@/lib/footballResults';
import React from "react";
import SponsorLiveBadge from "@/components/sponsors/SponsorLiveBadge";
import { CalendarDays, Clock3, LockKeyhole, MapPin, Radio } from "lucide-react";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";
import { useTeamLogo } from "@/components/team/TeamCrest";

function TeamCrest({ id, name, logo: given, size = 82 }) {
  const logo = useTeamLogo(id, given)?.logo || null;
  const initials = name ? name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() : "?";
  return (
    <div className="rounded-[1.4rem] flex items-center justify-center overflow-hidden font-heading font-bold shadow-2xl"
      style={{ width: size, height: size, background: "rgba(5,10,8,.72)", border: "1px solid rgba(255,255,255,0.14)", fontSize: size * 0.25, color: "#BFFE00" }}>
      {logo ? <img src={logo} alt={`${name || "Team"} crest`} className="h-full w-full object-contain p-2" /> : initials}
    </div>
  );
}

// Live running clock — counts up from match_minute every second while Live
function LiveClock({ match }) {
  const { minute: displayMin,second } = usePersistentMatchClock(match);
  const period=match.match_period||match.period;
  const {status}=match;

  if (!["live","half time","halftime"].includes(String(status).toLowerCase())) return null;

  const PERIOD_COLORS = {
    "Half Time": "rgba(251,191,36,0.15)",
    "Extra Time": "rgba(168,85,247,0.15)",
    "Penalties": "rgba(239,68,68,0.15)",
  };
  const bgColor = PERIOD_COLORS[period] || "rgba(229,57,53,0.12)";
  const textColor = ["Half Time","HALF_TIME"].includes(period) ? "#FBBF24" : period === "Extra Time" ? "#A855F7" : "#E53935";
  const label = ["Half Time","HALF_TIME"].includes(period) ? "HT"
    : ["Penalties","PENALTY_SHOOTOUT"].includes(period) ? "PENS"
    : period === "Extra Time" ? `${displayMin}' ET`
    : ["Full Time","FULL_TIME"].includes(period) ? "FT"
    : `${displayMin}:${String(second).padStart(2,"0")}`;

  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      background: bgColor, border: `1px solid ${textColor}44`,
      borderRadius: 999, padding: "4px 12px"
    }}>
      {period !== "Half Time" && period !== "Full Time" && (
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: textColor, animation: "pulse 1.4s ease infinite" }} />
      )}
      <span style={{ fontSize: 32, fontWeight: 900, color: textColor, letterSpacing: "0.08em" }}>
        {["Half Time","HALF_TIME"].includes(period) ? "HALF TIME" : ["Penalties","PENALTY_SHOOTOUT"].includes(period) ? "PENALTIES" : label}
      </span>
    </div>
  );
}

export default function MatchHero({ match, titleSponsor }) {
  const isLive = match.status === "Live";
  const isDone = match.status === "Completed";
  const showScore = isLive || isDone;

  const date = match.match_date ? new Date(`${match.match_date}T${match.match_time || "00:00"}`) : null;
  const homePens = match.home_penalty_score ?? match.home_score_pens;
  const awayPens = match.away_penalty_score ?? match.away_score_pens;

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#092D1B_0%,#07543A_45%,#087A55_100%)] px-4 py-6 shadow-2xl shadow-black/30 sm:px-8 sm:py-8">
      <div className="pointer-events-none absolute -left-24 -top-28 h-72 w-72 rounded-full bg-[#BFFE00]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-cyan-300/10 blur-3xl" />
      {/* Status / clock */}
      <div className="relative flex items-center justify-between gap-3 mb-8">
        <div className="min-w-0"><p className="truncate text-xs font-black uppercase tracking-[.16em] text-white/55">{match.group_name || match.stage || match.round_name || `Round ${match.round_number || 1}`}</p></div>
        {isLive && (
          <LiveClock match={match} />
        )}
        {isDone && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/15 px-3 py-1.5 text-xs font-extrabold uppercase tracking-widest text-white/80">
            {match.locked && <LockKeyhole className="h-3 w-3" />} {isWalkover(match) ? "Awarded walkover" : isAwardedResult(match) ? "Awarded result" : "Full time"}
          </span>
        )}
        {match.status === "Scheduled" && (
          <span className="rounded-full border border-[#BFFE00]/30 bg-[#BFFE00]/10 px-3 py-1.5 text-xs font-extrabold uppercase tracking-widest text-[#D9FF74]">
            Upcoming
          </span>
        )}
      </div>

      {/* Teams + Score */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
        <div className="flex flex-col items-center gap-2 flex-1">
          <TeamCrest id={match.home_team_id} name={match.home_team_name} logo={match.home_team_logo_url || match.home_logo_url} />
          <p className="mt-2 max-w-[13rem] text-center text-sm font-black leading-tight text-white sm:text-xl">
            {match.home_team_name}
          </p>
        </div>

        <div className="flex min-w-[7rem] items-center justify-center gap-2 px-1 sm:min-w-[12rem] sm:gap-4">
          {showScore ? (
            <>
              <span className="font-heading text-5xl leading-none text-white sm:text-7xl">{match.home_score ?? 0}</span>
              <div className="flex flex-col items-center gap-1">
                <span className="font-heading text-2xl text-white/35">:</span>
                {titleSponsor && <SponsorLiveBadge sponsor={titleSponsor} />}
                {/* ET / Penalty subscores */}
                {match.went_to_pens && homePens != null && (
                  <span className="whitespace-nowrap rounded-full bg-black/20 px-2 py-1 text-[10px] font-bold text-white/70">
                    {homePens}:{awayPens} pens
                  </span>
                )}
              </div>
              <span className="font-heading text-5xl leading-none text-white sm:text-7xl">{match.away_score ?? 0}</span>
            </>
          ) : (
            <div className="text-center">
              <p className="font-heading text-3xl text-white/35 sm:text-5xl">VS</p>
              {match.match_date && (
                <p className="mt-2 text-xs font-bold text-[#D9FF74]">
                  {new Date(match.match_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  {match.match_time ? ` · ${match.match_time}` : ""}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2 flex-1">
          <TeamCrest id={match.away_team_id} name={match.away_team_name} logo={match.away_team_logo_url || match.away_logo_url} />
          <p className="mt-2 max-w-[13rem] text-center text-sm font-black leading-tight text-white sm:text-xl">
            {match.away_team_name}
          </p>
        </div>
      </div>

      <div className="relative mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-white/15 pt-5 text-xs text-white/65 sm:text-sm">
        {date && <span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" />{date.toLocaleDateString("en-GB", { weekday:"short", day:"numeric", month:"short", year:"numeric" })}</span>}
        {match.match_time && <span className="inline-flex items-center gap-2"><Clock3 className="h-4 w-4" />{match.match_time}</span>}
        {match.venue && <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4" />{match.venue}</span>}
        {isLive && <span className="inline-flex items-center gap-2 text-red-200"><Radio className="h-4 w-4" />Live updates</span>}
      </div>
    </section>
  );
}
