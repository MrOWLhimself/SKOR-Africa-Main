import PublicKnockoutBracket from "@/components/tournament/PublicKnockoutBracket";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { publicClubPath } from "@/lib/publicEntityRoutes";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import GroupTableView from "@/components/groupstage/GroupTableView";

const FORM_COLORS = {
  W: { bg: "#2E7D32", label: "W" },
  D: { bg: "#F57F17", label: "D" },
  L: { bg: "#C62828", label: "L" },
};

function FormDot({ result }) {
  const c = FORM_COLORS[result] || { bg: "rgba(255,255,255,0.1)", label: "?" };
  return (
    <span className="inline-flex items-center justify-center w-5 h-5 rounded-sm text-[9px] font-extrabold text-white"
      style={{ background: c.bg }}>
      {c.label}
    </span>
  );
}

function getQualColor(rank, total) {
  if (rank < 2) return "#2E7D32";
  if (rank === 2) return "#F57F17";
  if (rank >= total - 2) return "#C62828";
  return null;
}

export default function TVTable({ standings, allStandings = [], teams, tournamentId, officialSponsor, stageHistory = [], matches = [], currentStage = null }) {
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [groupView, setGroupView] = useState(true);
  const [selectedStageId, setSelectedStageId] = useState(currentStage?.id || stageHistory.find(x=>x.stage?.is_current)?.stage?.id || stageHistory.at(-1)?.stage?.id || null);
  useEffect(() => { if (currentStage?.id) setSelectedStageId(currentStage.id); }, [currentStage?.id]);
  const selectedStageBundle = stageHistory.find(x=>x.stage?.id===selectedStageId) || null;
  const historicalGroups = new Set((selectedStageBundle?.matches || []).map(m=>m.group_name).filter(Boolean));
  const visibleStandings = selectedStageBundle && selectedStageId !== currentStage?.id
    ? ((selectedStageBundle.standings || []).length ? selectedStageBundle.standings
      : allStandings.filter(row=>!row.stage_id && historicalGroups.has(row.group_name))) : standings;
  const visibleMatches = selectedStageBundle ? (selectedStageBundle.matches || []) : matches;
  const selectedStageType = String(selectedStageBundle?.stage?.stage_type || selectedStageBundle?.stage?.format || "").toLowerCase();
  const selectedIsKnockout = ["knockout","bracket","elimination","round_of_16","quarterfinal","semifinal","final"].some(x=>selectedStageType.includes(x));

  const { data: groups = [] } = useQuery({
    queryKey: ["groups", tournamentId],
    queryFn: () => skor.entities.TournamentGroup.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const hasGroups = !selectedIsKnockout && (groups.length > 0 || visibleStandings.some(s=>s.group_name));

  const sorted = [...visibleStandings].sort((a, b) =>
    b.points - a.points || b.goal_difference - a.goal_difference || b.goals_for - a.goals_for
  );

  const sponsorLabel = officialSponsor?.section_label || officialSponsor?.company_name;
  const tableTitle = sponsorLabel ? `${sponsorLabel} STANDINGS` : "STANDINGS";

  // Group-stage tournaments must render their groups before any match has been played.
  // GATIG can have TournamentGroup/GroupTeam rows while the canonical standings table is still empty.
  if (sorted.length === 0 && !hasGroups && !(selectedIsKnockout && visibleMatches.length)) {
    return (
      <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
        <p className="font-heading text-2xl mb-2">NO TABLE YET</p>
        <p className="text-sm">Table will appear once teams and matches are added.</p>
      </div>
    );
  }

  return (
    <div>
      {stageHistory.length > 1 && <div className="mb-5 flex gap-2 overflow-x-auto pb-1">{stageHistory.map(({stage})=><button key={stage.id} onClick={()=>setSelectedStageId(stage.id)} className="shrink-0 rounded-full border px-3 py-2 text-[10px] font-black uppercase tracking-wider" style={{borderColor:selectedStageId===stage.id?"#BFFE00":"rgba(255,255,255,.12)",color:selectedStageId===stage.id?"#BFFE00":"rgba(255,255,255,.5)",background:selectedStageId===stage.id?"rgba(191,254,0,.06)":"transparent"}}>{stage.name}{stage.is_current?" · Current":""}</button>)}</div>}
      {selectedIsKnockout && <PublicKnockoutBracket matches={visibleMatches} />}
      {/* Sponsored header */}
      {officialSponsor && (
        <div className="flex items-center justify-between mb-4 px-1">
          <p className="font-heading text-lg text-white">{tableTitle}</p>
          {officialSponsor.logo_url && (
            <img src={officialSponsor.logo_url} alt={officialSponsor.company_name}
              className="h-6 w-auto max-w-[60px] object-contain opacity-70"
              style={{ filter: "brightness(0) invert(1)" }} />
          )}
        </div>
      )}

      {/* Group toggle */}
      {hasGroups && (
        <div className="flex items-center justify-between mb-4 px-1">
          <span className="text-xs font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>
            {groupView ? "Group Leaderboard" : "Combined Table"}
          </span>
          <button onClick={() => setGroupView(v => !v)}
            className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0"
            style={{ background: groupView ? "#BFFE00" : "rgba(255,255,255,0.15)" }}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${groupView ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>
      )}

      {/* Group view */}
      {hasGroups && groupView && (
        <GroupTableView tournamentId={tournamentId} standings={visibleStandings} teamsAdvance={2} />
      )}

      {/* Combined view */}
      {(!hasGroups || !groupView) && (
      <div>
      {/* Header */}
      <div className="flex items-center px-2 pb-2 mb-1"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="w-5 shrink-0" />
        <div className="w-5 shrink-0" />
        <div className="w-6 shrink-0" />
        <p className="flex-1 text-[10px] font-extrabold uppercase tracking-widest pl-2" style={{ color: "rgba(255,255,255,0.3)" }}>Team</p>
        {["P", "W", "D", "L", "GD", "PTS"].map(col => (
          <p key={col} className={`w-8 text-center text-[10px] font-extrabold uppercase tracking-widest ${col === "PTS" ? "text-white" : ""}`}
            style={{ color: col === "PTS" ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.3)" }}>
            {col}
          </p>
        ))}
      </div>

      {/* Rows */}
      {sorted.map((s, i) => {
        const barColor = getQualColor(i, sorted.length);
        const isSelected = selectedTeam === s.id;
        return (
          <div key={s.id}>
            <button
              className="w-full flex items-center px-2 py-3 text-left transition-colors"
              style={{
                background: isSelected ? "rgba(191,254,0,0.04)" : i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.01)",
                borderBottom: "1px solid rgba(255,255,255,0.04)"
              }}
              onClick={() => setSelectedTeam(isSelected ? null : s.id)}
            >
              {/* Color indicator */}
              <div className="w-1 h-6 rounded-full mr-2 shrink-0" style={{ background: barColor || "transparent" }} />
              {/* Rank */}
              <span className="w-5 font-heading text-sm shrink-0" style={{ color: "rgba(255,255,255,0.4)" }}>{i + 1}</span>
              {/* Logo */}
              <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 font-heading text-[9px] mr-1"
                style={{ background: "rgba(255,255,255,0.06)", color: "#BFFE00" }}>
                {s.team_name?.[0]}
              </div>
              {/* Name */}
              <span className="flex-1 text-sm font-semibold truncate pl-1.5" style={{ color: i === 0 ? "#fff" : "rgba(255,255,255,0.8)" }}>
                {(()=>{const team=teams?.find?.(t=>t.id===s.team_id);const to=publicClubPath(team||{});return to?<Link to={to} onClick={e=>e.stopPropagation()} className="hover:underline">{s.team_name}</Link>:s.team_name})()}
              </span>
              {/* Stats */}
              {[s.played, s.won, s.drawn, s.lost, s.goal_difference > 0 ? `+${s.goal_difference}` : s.goal_difference].map((val, vi) => (
                <span key={vi} className="w-8 text-center text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>{val ?? 0}</span>
              ))}
              <span className="w-8 text-center font-heading text-base text-white">{s.points}</span>
            </button>
            {/* Expanded team info */}
            {isSelected && (
              <div className="px-4 py-3 space-y-2" style={{ background: "rgba(191,254,0,0.03)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <div className="flex gap-4">
                  <div className="text-center">
                    <p className="font-heading text-xl text-white">{s.goals_for}</p>
                    <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.4)" }}>GOALS FOR</p>
                  </div>
                  <div className="text-center">
                    <p className="font-heading text-xl text-white">{s.goals_against}</p>
                    <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.4)" }}>GOALS AGAINST</p>
                  </div>
                  <div className="text-center">
                    <p className="font-heading text-xl" style={{ color: s.goal_difference >= 0 ? "#BFFE00" : "#E53935" }}>
                      {s.goal_difference > 0 ? `+${s.goal_difference}` : s.goal_difference}
                    </p>
                    <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.4)" }}>GOAL DIFF</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Legend */}
      <div className="mt-6 space-y-1.5">
        {[
          { color: "#2E7D32", label: "Advancing / Top positions" },
          { color: "#F57F17", label: "Playoff zone" },
          { color: "#C62828", label: "Eliminated / Bottom positions" },
        ].map(l => (
          <div key={l.label} className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full shrink-0" style={{ background: l.color }} />
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>{l.label}</p>
          </div>
        ))}
      </div>
      </div>
      )}
    </div>
  );
}
