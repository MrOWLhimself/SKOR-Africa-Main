import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";

const PRESETS = [
  { label: "A B C D", names: ["Group A", "Group B", "Group C", "Group D", "Group E", "Group F", "Group G", "Group H"] },
  { label: "1 2 3 4", names: ["Group 1", "Group 2", "Group 3", "Group 4", "Group 5", "Group 6", "Group 7", "Group 8"] },
  { label: "North/South", names: ["North", "South", "East", "West", "North-East", "North-West", "South-East", "South-West"] },
  { label: "Pool", names: ["Pool A", "Pool B", "Pool C", "Pool D", "Pool E", "Pool F", "Pool G", "Pool H"] },
];

export default function GroupNamesEditor({ tournamentId, numGroups, groupStage, onClose, onBack }) {
  const qc = useQueryClient();
  const { data: groups = [] } = useQuery({
    queryKey: ["groups", tournamentId],
    queryFn: () => skor.entities.TournamentGroup.filter({ tournament_id: tournamentId }),
    select: d => [...d].sort((a, b) => (a.group_order || 0) - (b.group_order || 0)),
  });

  const [names, setNames] = useState(() => {
    if (groups.length > 0) return groups.map(g => g.group_name);
    return Array.from({ length: numGroups }, (_, i) => `Group ${String.fromCharCode(65 + i)}`);
  });
  const [saving, setSaving] = useState(false);

  const applyPreset = (preset) => {
    setNames(preset.names.slice(0, numGroups));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      for (let i = 0; i < groups.length; i++) {
        if (names[i]) await skor.entities.TournamentGroup.update(groups[i].id, { group_name: names[i] });
      }
      qc.invalidateQueries({ queryKey: ["groups", tournamentId] });
      toast.success("Group names updated!");
      onBack();
    } catch {
      toast.error("Failed to update names");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end">
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-h-[80vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}>
        <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <button onClick={onBack} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <ChevronLeft className="w-4 h-4 text-white/60" />
          </button>
          <p className="font-heading text-2xl text-white tracking-wider">GROUP NAMES</p>
        </div>

        <div className="px-5 pb-8 pt-4 space-y-5">
          <p className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>Customise how groups are labelled.</p>

          {/* Presets */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: "rgba(255,255,255,0.4)" }}>QUICK PRESETS</p>
            <div className="flex gap-2 flex-wrap">
              {PRESETS.map(p => (
                <button key={p.label} onClick={() => applyPreset(p)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                  style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.2)" }}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Name inputs */}
          <div className="space-y-3">
            {Array.from({ length: numGroups }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="text-sm text-white/50 w-16">Group {i + 1}</span>
                <input
                  value={names[i] || ""}
                  onChange={e => setNames(prev => { const n = [...prev]; n[i] = e.target.value; return n; })}
                  className="flex-1 px-3 py-2.5 rounded-xl text-sm text-white focus:outline-none"
                  style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}
                  placeholder={`Group ${String.fromCharCode(65 + i)}`}
                />
              </div>
            ))}
          </div>

          <button onClick={handleSave} disabled={saving}
            className="w-full py-3 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-40"
            style={{ background: "#BFFE00", color: "#0D1117" }}>
            {saving ? "Saving..." : "Save Names"}
          </button>
        </div>
      </div>
    </div>
  );
}