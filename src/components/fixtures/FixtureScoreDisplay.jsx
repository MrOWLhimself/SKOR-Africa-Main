import React from "react";
import TeamCrest from "@/components/team/TeamCrest";

export default function FixtureScoreDisplay({ match, compact = false }) {
  const abbreviateTeam = (name) => {
    if (!name) return "???";
    return name.split(" ").map(w => w[0]).join("").slice(0, 3).toUpperCase();
  };

  const isMatchStarted = match.status === "Live" || match.status === "Completed";

  if (compact) {
    return (
      <div className="flex items-center gap-4">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: "rgba(255,255,255,0.85)" }}>
          <TeamCrest id={match.home_team_id} name={match.home_team_name} size={22} />{abbreviateTeam(match.home_team_name)}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {isMatchStarted ? (
            <>
              <span className="font-heading text-lg font-bold text-white">{match.home_score ?? 0}</span>
              <span className="font-heading text-xs" style={{ color: "rgba(255,255,255,0.3)" }}>:</span>
              <span className="font-heading text-lg font-bold text-white">{match.away_score ?? 0}</span>
            </>
          ) : (
            <span className="text-xs font-semibold" style={{ color: "rgba(255,255,255,0.4)" }}>vs</span>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-right" style={{ color: "rgba(255,255,255,0.85)" }}>
          {abbreviateTeam(match.away_team_name)}<TeamCrest id={match.away_team_id} name={match.away_team_name} size={22} />
        </span>
      </div>
    );
  }

  // Full format
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col items-center gap-2 flex-1">
        <TeamCrest id={match.home_team_id} name={match.home_team_name} size={52} rounded="rounded-full" />
        <p className="text-sm font-semibold text-center" style={{ color: "rgba(255,255,255,0.75)" }}>
          {match.home_team_name}
        </p>
      </div>

      <div className="flex items-center gap-3 px-4">
        {isMatchStarted ? (
          <>
            <div className="flex flex-col items-center gap-1">
              <span className="font-heading text-white" style={{ fontSize: 64, lineHeight: 1 }}>
                {match.home_score ?? 0}
              </span>
            </div>
            <span className="font-heading text-3xl" style={{ color: "rgba(255,255,255,0.2)" }}>·</span>
            <div className="flex flex-col items-center gap-1">
              <span className="font-heading text-white" style={{ fontSize: 64, lineHeight: 1 }}>
                {match.away_score ?? 0}
              </span>
            </div>
          </>
        ) : (
          <span className="font-heading text-3xl" style={{ color: "rgba(255,255,255,0.3)" }}>VS</span>
        )}
      </div>

      <div className="flex flex-col items-center gap-2 flex-1">
        <TeamCrest id={match.away_team_id} name={match.away_team_name} size={52} rounded="rounded-full" />
        <p className="text-sm font-semibold text-center" style={{ color: "rgba(255,255,255,0.75)" }}>
          {match.away_team_name}
        </p>
      </div>
    </div>
  );
}