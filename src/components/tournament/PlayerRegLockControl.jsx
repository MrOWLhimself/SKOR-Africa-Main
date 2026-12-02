import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Unlock, Timer } from "lucide-react";
import { toast } from "sonner";

const LOCK_STATES = {
  locked:              { label: "LOCKED",              color: "#E53935", bg: "rgba(229,57,53,0.1)",   icon: Lock,   desc: "Players cannot be registered" },
  open:                { label: "OPEN",                color: "#BFFE00", bg: "rgba(191,254,0,0.08)",  icon: Unlock, desc: "Player registration is active" },
  global_lock:         { label: "GLOBAL LOCK",         color: "#F59E0B", bg: "rgba(245,158,11,0.1)",  icon: Lock,   desc: "Locked by organiser at tournament start" },
  temporarily_reopened:{ label: "TEMP. REOPENED",      color: "#60A5FA", bg: "rgba(96,165,250,0.1)",  icon: Timer,  desc: "Reopened temporarily with a countdown" },
};

const DURATION_OPTIONS = [
  { label: "24 hours", hours: 24 },
  { label: "48 hours", hours: 48 },
  { label: "72 hours", hours: 72 },
];

export default function PlayerRegLockControl({ team, tournamentId }) {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [showReopen, setShowReopen] = useState(false);
  const [reopenHours, setReopenHours] = useState(24);

  const lock = team.player_registration_lock || "locked";
  const cfg = LOCK_STATES[lock] || LOCK_STATES.locked;
  const Icon = cfg.icon;

  // Check if temp reopen has expired
  const isExpired = lock === "temporarily_reopened" && team.player_reg_reopen_until
    && new Date(team.player_reg_reopen_until) < new Date();
  const effectiveLock = isExpired ? "locked" : lock;
  const effectiveCfg = LOCK_STATES[effectiveLock];
  const EffIcon = effectiveCfg.icon;

  // Time remaining for temp reopen
  let timeLeft = null;
  if (effectiveLock === "temporarily_reopened" && team.player_reg_reopen_until) {
    const ms = new Date(team.player_reg_reopen_until) - Date.now();
    if (ms > 0) {
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      timeLeft = h > 0 ? `${h}h ${m}m left` : `${m}m left`;
    }
  }

  const updateLock = async (newLock, extra = {}, waMessage = null) => {
    setSaving(true);
    await skor.entities.Team.update(team.id, { player_registration_lock: newLock, ...extra });
    qc.invalidateQueries({ queryKey: ["registrations", tournamentId] });
    qc.invalidateQueries({ queryKey: ["team-dashboard", team.id] });
    setSaving(false);
    setShowReopen(false);
    // Prompt organiser to notify the team manager via WhatsApp
    if (waMessage && team.captain_whatsapp) {
      const phone = team.captain_whatsapp.replace(/\D/g, "");
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(waMessage)}`;
      window.open(url, "_blank");
    }
  };

  const handleReopen = async () => {
    const until = new Date(Date.now() + reopenHours * 3600000).toISOString();
    await updateLock(
      "temporarily_reopened",
      { player_reg_reopen_until: until },
      `Player registration for ${team.name} has been reopened for ${reopenHours} hours. Add your players now before it closes.`
    );
    toast.success(`Registration reopened for ${reopenHours} hours`);
  };

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: effectiveCfg.bg, border: `1px solid ${effectiveCfg.color}30` }}>
      <div className="flex items-center justify-between px-3 py-2.5 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <EffIcon className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveCfg.color }} />
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: effectiveCfg.color }}>
              Players: {effectiveCfg.label}
            </p>
            {timeLeft && <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.4)" }}>{timeLeft}</p>}
          </div>
        </div>

        <div className="flex gap-1.5 shrink-0">
          {effectiveLock === "locked" && (
            <>
              <button onClick={() => updateLock("open", {}, `Player registration for ${team.name} has been opened by the organiser. You can now add your players.`)} disabled={saving}
                className="text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-40"
                style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.3)" }}>
                Open
              </button>
              <button onClick={() => setShowReopen((s) => !s)} disabled={saving}
                className="text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-40"
                style={{ background: "rgba(96,165,250,0.1)", color: "#60A5FA", border: "1px solid rgba(96,165,250,0.2)" }}>
                Temp
              </button>
            </>
          )}
          {effectiveLock === "open" && (
            <button onClick={() => updateLock("locked", {}, `Player registration for ${team.name} has been locked by the organiser. You can no longer add or remove players.`)} disabled={saving}
              className="text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-40"
              style={{ background: "rgba(229,57,53,0.1)", color: "#E53935", border: "1px solid rgba(229,57,53,0.2)" }}>
              Lock
            </button>
          )}
          {effectiveLock === "temporarily_reopened" && (
            <button onClick={() => updateLock("locked", { player_reg_reopen_until: null })} disabled={saving}
              className="text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-40"
              style={{ background: "rgba(229,57,53,0.1)", color: "#E53935", border: "1px solid rgba(229,57,53,0.2)" }}>
              Close
            </button>
          )}
          {effectiveLock === "global_lock" && (
            <button onClick={() => updateLock("locked")} disabled={saving}
              className="text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-40"
              style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>
              Override
            </button>
          )}
        </div>
      </div>

      {showReopen && (
        <div className="px-3 pb-3 pt-0 space-y-2 border-t border-white/5">
          <p className="text-[10px] text-white/40 pt-2">Reopen duration:</p>
          <div className="flex gap-1.5">
            {DURATION_OPTIONS.map(opt => (
              <button key={opt.hours} onClick={() => setReopenHours(opt.hours)}
                className="text-[10px] font-bold px-2 py-1 rounded-full transition-all"
                style={{
                  background: reopenHours === opt.hours ? "#BFFE00" : "rgba(255,255,255,0.06)",
                  color: reopenHours === opt.hours ? "#0D1117" : "rgba(255,255,255,0.5)"
                }}>
                {opt.label}
              </button>
            ))}
          </div>
          <button onClick={handleReopen} disabled={saving}
            className="w-full text-[10px] font-bold py-1.5 rounded-full disabled:opacity-40"
            style={{ background: "#60A5FA", color: "#0D1117" }}>
            {saving ? "Saving..." : `Reopen for ${reopenHours}h`}
          </button>
        </div>
      )}
    </div>
  );
}