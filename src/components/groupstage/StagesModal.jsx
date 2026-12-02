import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { X, Plus, Trash2, GripVertical } from "lucide-react";
import { toast } from "sonner";

const STAGE_TYPES = [
  { value: "group", label: "Group Stage", desc: "Teams play in groups. Top teams from each group advance." },
  { value: "knockout", label: "Knockout", desc: "Single elimination. Lose and you are out." },
  { value: "league", label: "League", desc: "All teams play each other. Points table determines winner." },
];

function DarkInput({ label, value, onChange, placeholder }) {
  return (
    <div>
      {label && <label className="text-[10px] font-bold uppercase tracking-widest mb-1 block" style={{ color: "rgba(255,255,255,0.4)" }}>{label}</label>}
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none"
        style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }} />
    </div>
  );
}

export default function StagesModal({ tournamentId, onClose }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ stage_name: "", stage_type: "group", stage_order: 1 });

  const { data: stages = [], isLoading } = useQuery({
    queryKey: ["stages", tournamentId],
    queryFn: () => skor.entities.TournamentStage.filter({ tournament_id: tournamentId }),
    select: d => [...d].sort((a, b) => (a.stage_order || 0) - (b.stage_order || 0)),
  });

  const createStage = useMutation({
    mutationFn: (data) => skor.entities.TournamentStage.create({ tournament_id: tournamentId, ...data }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["stages", tournamentId] }); setAdding(false); setForm({ stage_name: "", stage_type: "group", stage_order: stages.length + 1 }); toast.success("Stage added"); },
    onError: () => toast.error("Failed to add stage"),
  });

  const deleteStage = useMutation({
    mutationFn: (id) => skor.entities.TournamentStage.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["stages", tournamentId] }); toast.success("Stage removed"); },
  });

  const handleSave = () => {
    if (!form.stage_name.trim()) { toast.error("Stage name is required"); return; }
    createStage.mutate({ ...form, stage_order: stages.length + 1 });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-h-[90vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4"
          style={{ background: "#0D1117", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <p className="font-heading text-2xl text-white tracking-wider">STAGES</p>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        <div className="px-5 pb-8 pt-4 space-y-3">
          {isLoading && <p className="text-white/40 text-sm text-center py-4">Loading...</p>}
          {!isLoading && stages.length === 0 && !adding && (
            <div className="text-center py-8">
              <p className="text-white/40 text-sm mb-1">No stages set up yet.</p>
              <p className="text-white/25 text-xs">Add your tournament stages below.</p>
            </div>
          )}

          {stages.map((stage, i) => (
            <div key={stage.id} className="flex items-center gap-3 px-4 py-3 rounded-xl"
              style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
              <GripVertical className="w-4 h-4 text-white/20 shrink-0" />
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                style={{ background: "rgba(191,254,0,0.15)", color: "#BFFE00" }}>
                {stage.stage_order || i + 1}
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-white">{stage.stage_name}</p>
                <p className="text-xs" style={{ color: "rgba(255,255,255,0.35)" }}>{STAGE_TYPES.find(t => t.value === stage.stage_type)?.label}</p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase"
                style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
                {stage.status || "upcoming"}
              </span>
              <button onClick={() => deleteStage.mutate(stage.id)} className="text-white/30 hover:text-red-400 transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}

          {adding && (
            <div className="rounded-2xl p-5 space-y-4" style={{ background: "#161B22", border: "1px solid rgba(191,254,0,0.2)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "#BFFE00" }}>ADD STAGE</p>
              <DarkInput label="Stage name *" value={form.stage_name} onChange={v => setForm(f => ({ ...f, stage_name: v }))} placeholder="e.g. Group Stage, Quarter-finals" />
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest mb-2 block" style={{ color: "rgba(255,255,255,0.4)" }}>Stage Type *</label>
                <div className="space-y-2">
                  {STAGE_TYPES.map(t => (
                    <button key={t.value} onClick={() => setForm(f => ({ ...f, stage_type: t.value }))}
                      className="w-full text-left p-3 rounded-xl transition-all"
                      style={{
                        background: form.stage_type === t.value ? "rgba(191,254,0,0.06)" : "rgba(255,255,255,0.03)",
                        border: `1px solid ${form.stage_type === t.value ? "rgba(191,254,0,0.3)" : "rgba(255,255,255,0.08)"}`,
                      }}>
                      <div className="flex items-start gap-3">
                        <div className="w-4 h-4 rounded-full mt-0.5 flex items-center justify-center shrink-0"
                          style={{ border: `2px solid ${form.stage_type === t.value ? "#BFFE00" : "rgba(255,255,255,0.3)"}` }}>
                          {form.stage_type === t.value && <div className="w-2 h-2 rounded-full bg-primary" />}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-white">{t.label}</p>
                          <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.4)" }}>{t.desc}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setAdding(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                  style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)" }}>Cancel</button>
                <button onClick={handleSave} disabled={createStage.isPending}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold uppercase tracking-wider disabled:opacity-40"
                  style={{ background: "#BFFE00", color: "#0D1117" }}>
                  {createStage.isPending ? "Saving..." : "Save Stage"}
                </button>
              </div>
            </div>
          )}

          {!adding && (
            <button onClick={() => setAdding(true)}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-sm uppercase tracking-wider"
              style={{ background: "rgba(191,254,0,0.06)", border: "1px dashed rgba(191,254,0,0.3)", color: "#BFFE00" }}>
              <Plus className="w-4 h-4" /> Add Stage
            </button>
          )}
        </div>
      </div>
    </div>
  );
}