import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { sameGroup } from "@/lib/groupName";

function GroupMiniTable({ groupName, standings, teamsAdvance = 2 }) {
  const sorted = [...standings].sort((a, b) =>
    b.points - a.points || b.goal_difference - a.goal_difference || b.goals_for - a.goals_for
  );

  return (
    <div className="mb-6 rounded-2xl overflow-hidden" style={{ background: "#111", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Group header */}
      <div className="px-4 py-2.5 flex items-center gap-2" style={{ background: "rgba(191,254,0,0.08)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-black shrink-0" style={{ background: "#BFFE00", color: "#0D1117" }}>
          {groupName.replace("Group ", "")}
        </div>
        <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "#BFFE00" }}>{groupName}</p>
      </div>

      {/* Column headers */}
      <div className="flex items-center px-3 py-1.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div className="w-5 shrink-0" />
        <p className="flex-1 text-[9px] font-bold uppercase tracking-widest pl-7" style={{ color: "rgba(255,255,255,0.3)" }}>Team</p>
        {["P", "W", "D", "L", "GD", "PTS"].map(col => (
          <p key={col} className="w-7 text-center text-[9px] font-bold uppercase"
            style={{ color: col === "PTS" ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.3)" }}>{col}</p>
        ))}
      </div>

      {/* Rows */}
      {sorted.map((s, i) => {
        const advances = i < teamsAdvance;
        return (
          <div key={s.id || s.team_id || i} className="flex items-center px-3 py-2.5"
            style={{ borderBottom: i < sorted.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
            <div className="w-1 h-5 rounded-full mr-2 shrink-0" style={{ background: advances ? "#2E7D32" : "transparent" }} />
            <div className="w-6 h-6 rounded-full flex items-center justify-center font-heading text-[9px] shrink-0 mr-1.5"
              style={{ background: "rgba(255,255,255,0.05)", color: "#BFFE00" }}>
              {s.team_name?.[0]}
            </div>
            <span className="flex-1 text-xs font-semibold truncate" style={{ color: advances ? "#fff" : "rgba(255,255,255,0.7)" }}>
              {s.team_name}
            </span>
            {[s.played ?? 0, s.won ?? 0, s.drawn ?? 0, s.lost ?? 0,
              (s.goal_difference ?? 0) > 0 ? `+${s.goal_difference}` : (s.goal_difference ?? 0)
            ].map((val, vi) => (
              <span key={vi} className="w-7 text-center text-xs" style={{ color: "rgba(255,255,255,0.45)" }}>{val}</span>
            ))}
            <span className="w-7 text-center font-heading text-sm" style={{ color: advances ? "#BFFE00" : "rgba(255,255,255,0.8)" }}>
              {s.points ?? 0}
            </span>
          </div>
        );
      })}

      {sorted.length === 0 && (
        <p className="text-xs text-center py-4" style={{ color: "rgba(255,255,255,0.25)" }}>No teams assigned yet</p>
      )}
    </div>
  );
}

export default function GroupTableView({ tournamentId, standings, teamsAdvance = 2 }) {
  const { data: groups = [] } = useQuery({
    queryKey: ["groups", tournamentId],
    queryFn: () => skor.entities.TournamentGroup.filter({ tournament_id: tournamentId }),
    select: d => [...d].sort((a, b) => (a.group_order ?? 0) - (b.group_order ?? 0)),
    enabled: !!tournamentId,
  });

  const { data: groupTeams = [] } = useQuery({
    queryKey: ["group-teams", tournamentId],
    queryFn: () => skor.entities.GroupTeam.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  // Published projections may carry confirmed group rows without legacy group records.
  const effectiveGroups = groups.length ? groups : [...new Set(standings.map(row=>row.group_name).filter(Boolean))].map((name,index)=>({id:`standing-group:${name}`,group_name:name,group_order:index}));
  if (effectiveGroups.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">Group tables will appear once the draw is confirmed.</p>;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <div className="w-2 h-2 rounded-full" style={{ background: "#BFFE00" }} />
        <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>GROUP STAGE LEADERBOARD</span>
      </div>
      {effectiveGroups.map(group => {
        const assigned = groupTeams.filter(gt => gt.group_id === group.id);
        const groupTeamIds = assigned.map(gt => gt.team_id);
        const storedStandings = standings.filter(s => sameGroup(s.group_name, group.group_name) || groupTeamIds.includes(s.team_id));
        const storedByTeam = new Map(storedStandings.map(s => [s.team_id, s]));

        // Before the first result, there may be no rows in `standings`. Build a read-only
        // zero table from the official group assignment so the public frontend still shows
        // Group A/B/C and all participating schools immediately after the draw is saved.
        const groupStandings = [...storedStandings, ...assigned.filter(gt => !storedByTeam.has(gt.team_id)).map((gt, index) => ({
          id: `group-${group.id}-${gt.team_id}`,
          team_id: gt.team_id,
          team_name: gt.team_name || `Team ${index + 1}`,
          played: 0, won: 0, drawn: 0, lost: 0,
          goals_for: 0, goals_against: 0, goal_difference: 0, points: 0,
        }))];

        return (
          <GroupMiniTable
            key={group.id}
            groupName={group.group_name}
            standings={groupStandings}
            teamsAdvance={teamsAdvance}
          />
        );
      })}
      <div className="mt-2 flex items-center gap-2">
        <div className="w-2 h-2 rounded-full shrink-0" style={{ background: "#2E7D32" }} />
        <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Advances to knockout stage</p>
      </div>
    </div>
  );
}
