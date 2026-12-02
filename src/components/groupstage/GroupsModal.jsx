import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { X } from "lucide-react";
import RandomDrawFlow from "./RandomDrawFlow";
import ManualGroupAssign from "./ManualGroupAssign";
import GroupNamesEditor from "./GroupNamesEditor";

export default function GroupsModal({ tournamentId, teams, onClose }) {
  const [numGroups, setNumGroups] = useState(2);
  const [subView, setSubView] = useState(null); // null | "random" | "manual" | "names"

  const { data: stages = [] } = useQuery({
    queryKey: ["stages", tournamentId],
    queryFn: () => skor.entities.TournamentStage.filter({ tournament_id: tournamentId }),
    select: d => d.filter(s => s.stage_type === "group"),
  });

  const groupStage = stages[0];

  if (subView === "random") {
    return <RandomDrawFlow tournamentId={tournamentId} teams={teams} numGroups={numGroups} groupStage={groupStage} onClose={onClose} onBack={() => setSubView(null)} />;
  }
  if (subView === "manual") {
    return <ManualGroupAssign tournamentId={tournamentId} teams={teams} numGroups={numGroups} groupStage={groupStage} onClose={onClose} onBack={() => setSubView(null)} />;
  }
  if (subView === "names") {
    return <GroupNamesEditor tournamentId={tournamentId} numGroups={numGroups} groupStage={groupStage} onClose={onClose} onBack={() => setSubView(null)} />;
  }

  const options = [
    { key: "random", icon: "↕", label: "Set Teams Groups Randomly", desc: "System distributes teams across groups" },
    { key: "manual", icon: "☰", label: "Set team groups manually", desc: "Tap to assign each team to a group" },
    { key: "names", icon: "AZ", label: "Group names", desc: "Rename groups from A/B/C to custom labels" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-h-[80vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4"
          style={{ background: "#0D1117", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <p className="font-heading text-2xl text-white tracking-wider">GROUPS</p>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        <div className="px-5 pb-8 pt-4 space-y-5">
          {/* Number of groups slider */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-white/70">Number of groups</span>
              <span className="font-heading text-xl" style={{ color: "#BFFE00" }}>{numGroups}</span>
            </div>
            <input type="range" min={2} max={8} value={numGroups}
              onChange={e => setNumGroups(+e.target.value)}
              className="w-full accent-primary h-1" />
            <div className="flex justify-between text-[10px] text-white/25 mt-1">
              <span>2</span><span>8</span>
            </div>
          </div>

          <div style={{ height: 1, background: "rgba(255,255,255,0.08)" }} />

          {!groupStage && (
            <div className="px-4 py-3 rounded-xl text-xs text-yellow-300"
              style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)" }}>
              ⚠️ No Group Stage found. Create a Group Stage under Stages first.
            </div>
          )}

          {/* Options */}
          <div className="space-y-2">
            {options.map(opt => (
              <button key={opt.key} onClick={() => setSubView(opt.key)}
                className="w-full flex items-center gap-4 px-4 py-3.5 rounded-xl text-left transition-all hover:opacity-80"
                style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0"
                  style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00" }}>
                  {opt.icon}
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{opt.label}</p>
                  <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.35)" }}>{opt.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}