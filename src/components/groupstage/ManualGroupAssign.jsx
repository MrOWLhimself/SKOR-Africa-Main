import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { ChevronLeft, X } from "lucide-react";
import { toast } from "sonner";

const GROUP_LETTERS = ["A","B","C","D","E","F","G","H"];

async function generateGroupFixtures(tournamentId, groups) {
  const existingMatches = await skor.entities.Match.filter({ tournament_id: tournamentId });
  const groupMatches = existingMatches.filter(m => m.stage === "group");
  await Promise.all(groupMatches.map(m => skor.entities.Match.delete(m.id)));

  for (const [letter, teamList] of Object.entries(groups)) {
    const ts = teamList;
    let matchday = 1;
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        await skor.entities.Match.create({
          tournament_id: tournamentId,
          home_team_name: ts[i].name,
          away_team_name: ts[j].name,
          home_team_id: ts[i].id,
          away_team_id: ts[j].id,
          round_name: `Group ${letter} – Matchday ${matchday}`,
          group_name: `Group ${letter}`,
          stage: "group",
          status: "Scheduled",
          home_score: 0, away_score: 0,
        });
        matchday++;
      }
    }
  }
}

export default function ManualGroupAssign({ tournamentId, teams, numGroups, groupStage, onClose, onBack }) {
  const qc = useQueryClient();
  const letters = GROUP_LETTERS.slice(0, numGroups);
  const maxPerGroup = Math.ceil(teams.length / numGroups);

  // groupAssignments: { A: [team, ...], B: [...], ... }
  const [assignments, setAssignments] = useState(() =>
    Object.fromEntries(letters.map(l => [l, []]))
  );
  const [saving, setSaving] = useState(false);

  const getTeamGroup = (teamId) => {
    for (const l of letters) {
      if (assignments[l].some(t => t.id === teamId)) return l;
    }
    return null;
  };

  const assignTeam = (team, letter) => {
    const current = getTeamGroup(team.id);
    setAssignments(prev => {
      const next = { ...prev };
      // Remove from current
      if (current) next[current] = next[current].filter(t => t.id !== team.id);
      // Add to new group
      if (next[letter].length >= maxPerGroup) {
        toast.error(`Group ${letter} is full (max ${maxPerGroup} teams)`);
        return prev;
      }
      next[letter] = [...next[letter], team];
      return next;
    });
  };

  const unassigned = teams.filter(t => !getTeamGroup(t.id));
  const allAssigned = unassigned.length === 0;

  const handleSave = async () => {
    if (!allAssigned) { toast.error("Please assign all teams to a group"); return; }
    setSaving(true);
    try {
      const existing = await skor.entities.TournamentGroup.filter({ tournament_id: tournamentId });
      await Promise.all(existing.map(g => skor.entities.TournamentGroup.delete(g.id)));
      const existingGT = await skor.entities.GroupTeam.filter({ tournament_id: tournamentId });
      await Promise.all(existingGT.map(g => skor.entities.GroupTeam.delete(g.id)));

      for (const letter of letters) {
        const group = await skor.entities.TournamentGroup.create({
          tournament_id: tournamentId,
          stage_id: groupStage?.id || "",
          group_name: `Group ${letter}`,
          group_order: letters.indexOf(letter),
          draw_method: "manual",
        });
        for (const team of assignments[letter]) {
          await skor.entities.GroupTeam.create({
            group_id: group.id,
            stage_id: groupStage?.id || "",
            tournament_id: tournamentId,
            team_id: team.id,
            team_name: team.name,
          });
        }
      }

      await generateGroupFixtures(tournamentId, assignments);
      qc.invalidateQueries({ queryKey: ["groups", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-matches-public", tournamentId] });
      toast.success("Groups saved and fixtures generated!");
      onClose();
    } catch {
      toast.error("Failed to save groups");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end">
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-h-[92vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}>
        <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <button onClick={onBack} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <ChevronLeft className="w-4 h-4 text-white/60" />
          </button>
          <p className="font-heading text-2xl text-white tracking-wider">MANUAL GROUPS</p>
        </div>

        <div className="px-5 pb-8 pt-4 space-y-5">
          <p className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>Tap a group letter next to each team to assign it.</p>

          {/* Unassigned teams */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: "rgba(255,255,255,0.4)" }}>
              UNASSIGNED ({unassigned.length})
            </p>
            <div className="space-y-1.5">
              {unassigned.map(t => (
                <div key={t.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                  style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <div className="w-7 h-7 rounded-full flex items-center justify-center font-heading text-xs shrink-0"
                    style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>{t.name?.[0]}</div>
                  <span className="text-sm text-white flex-1 truncate">{t.name}</span>
                  <div className="flex gap-1 shrink-0">
                    {letters.map(l => (
                      <button key={l} onClick={() => assignTeam(t, l)}
                        className="w-7 h-7 rounded-lg text-xs font-bold transition-all"
                        style={{
                          background: assignments[l].length >= maxPerGroup ? "rgba(255,255,255,0.04)" : "rgba(191,254,0,0.12)",
                          color: assignments[l].length >= maxPerGroup ? "rgba(255,255,255,0.2)" : "#BFFE00",
                        }}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {unassigned.length === 0 && (
                <p className="text-xs text-center py-2" style={{ color: "rgba(255,255,255,0.3)" }}>All teams assigned ✓</p>
              )}
            </div>
          </div>

          {/* Group boxes */}
          <div className="grid grid-cols-2 gap-3">
            {letters.map(l => (
              <div key={l} className="rounded-xl p-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest" style={{ color: "#BFFE00" }}>GROUP {l}</p>
                  <span className="text-[10px] text-white/40">{assignments[l].length}/{maxPerGroup}</span>
                </div>
                {assignments[l].length === 0 ? (
                  <p className="text-xs text-center py-3" style={{ color: "rgba(255,255,255,0.2)" }}>Empty</p>
                ) : assignments[l].map(t => (
                  <div key={t.id} className="flex items-center gap-2 py-1">
                    <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "#BFFE00" }} />
                    <span className="text-xs text-white truncate">{t.name}</span>
                    <button onClick={() => setAssignments(prev => ({ ...prev, [l]: prev[l].filter(x => x.id !== t.id) }))}
                      className="ml-auto text-white/20 hover:text-red-400 shrink-0">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <button onClick={handleSave} disabled={!allAssigned || saving}
            className="w-full py-4 rounded-xl font-heading text-lg tracking-wider uppercase disabled:opacity-40"
            style={{ background: "#BFFE00", color: "#0D1117" }}>
            {saving ? "Saving..." : "Save Groups"}
          </button>
        </div>
      </div>
    </div>
  );
}