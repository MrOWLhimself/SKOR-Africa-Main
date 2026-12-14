import React, { useState } from "react";
import { CalendarClock, X } from "lucide-react";

/** Organiser confirmation for putting a started or played match back on the schedule. */
export default function ReturnToScheduleDialog({ match, busy, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const ok = reason.trim().length >= 8;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="rts-title">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#161B22] p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="rts-title" className="flex items-center gap-2 text-lg font-black"><CalendarClock className="h-5 w-5 text-amber-300" />Return to schedule</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-white/60 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
        <p className="mt-3 text-sm text-white/75">
          {match.home_team_name} vs {match.away_team_name} goes back to <b>Scheduled, 0-0</b>. Its goals, cards, substitutions, Man of the Match and appearances are removed, and the table and player stats no longer count it.
        </p>
        <p className="mt-2 text-xs text-white/50">A full copy is kept in the match audit log. Use this when a match was started or recorded by mistake, or the result was entered for the wrong fixture.</p>
        <label className="mt-4 block text-sm font-bold">Reason
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} placeholder="For example: result entered for the wrong fixture" className="mt-1 block w-full rounded-xl border border-white/15 bg-[#090C10] p-3 text-sm font-normal text-white" />
        </label>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-xl border border-white/15 text-sm font-bold text-white/80">Cancel</button>
          <button type="button" disabled={!ok || busy} onClick={() => onConfirm(reason.trim())} className="min-h-11 flex-1 rounded-xl bg-amber-300 text-sm font-black text-[#161208] disabled:opacity-40">{busy ? "Working..." : "Return to schedule"}</button>
        </div>
      </div>
    </div>
  );
}
