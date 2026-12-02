import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { toast } from "sonner";

export default function GlobalLockModal({ tournamentId, teams, onClose }) {
  const qc = useQueryClient();
  const [locking, setLocking] = useState(false);

  const handleGlobalLock = async () => {
    setLocking(true);
    for (const team of teams) {
      await skor.entities.Team.update(team.id, { player_registration_lock: "global_lock" });
    }
    qc.invalidateQueries({ queryKey: ["registrations", tournamentId] });
    toast.success(`All ${teams.length} teams locked at tournament start`);
    setLocking(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl p-6 space-y-4"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full flex items-center justify-center"
            style={{ background: "rgba(229,57,53,0.12)" }}>
            <Lock className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <p className="font-heading text-lg text-white">Lock All Teams</p>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Tournament has started</p>
          </div>
        </div>

        <div className="p-3 rounded-xl" style={{ background: "rgba(229,57,53,0.06)", border: "1px solid rgba(229,57,53,0.2)" }}>
          <p className="text-sm text-red-400">
            This will globally lock player registration for all <strong>{teams.length}</strong> teams.
            Individual organiser override is still possible per team.
          </p>
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl text-sm font-bold"
            style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)" }}>
            Cancel
          </button>
          <button onClick={handleGlobalLock} disabled={locking}
            className="flex-1 py-3 rounded-xl text-sm font-bold disabled:opacity-40"
            style={{ background: "#E53935", color: "#fff" }}>
            {locking ? "Locking..." : "Lock All Teams"}
          </button>
        </div>
      </div>
    </div>
  );
}