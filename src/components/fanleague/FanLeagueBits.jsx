import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { flJoin } from "@/lib/fanLeagueEngine";

export const hexOk = (c) => /^#[0-9a-f]{6}$/i.test(c || "");

/** Sign-in prompt that returns to this page after login. */
export function SignInToJoin({ label = "Sign in to join" }) {
  const here = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/";
  return <Link to={`/login?redirect=${encodeURIComponent(here)}`} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#BFFE00] text-sm font-black text-black">{label}</Link>;
}

/** Join form: display name, optional supported team, rules. Joining never requires a group unless the organiser set it. */
export function JoinForm({ data, compact = false }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const l = data.league;
  const [name, setName] = useState(user?.full_name || user?.user_metadata?.full_name || (user?.email ? user.email.split("@")[0] : ""));
  const [group, setGroup] = useState("");
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = String(l.group_label || "team").toLowerCase();
  const join = async () => {
    setBusy(true);
    try { await flJoin(l.id, name, group, accept); toast.success(`Welcome to the ${l.name}!`); qc.invalidateQueries({ queryKey: ["fl"] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`space-y-3 rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-left ${compact ? "" : "sm:p-5"}`}>
      <p className="text-sm font-black">Join the {l.name}</p>
      <label className="block text-xs font-bold text-white/60">Display name (shown on leaderboards)
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white" /></label>
      <label className="block text-xs font-bold text-white/60">{label.charAt(0).toUpperCase() + label.slice(1)} you support {l.group_required ? "" : "(optional)"}
        <select value={group} onChange={(e) => setGroup(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white">
          <option value="">{l.group_required ? `Choose your ${label}` : `No ${label}: compete on my own`}</option>
          {(data.groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select></label>
      <p className="text-[11px] text-white/45">Your points also count for your {label}. Once you earn your first points, your {label} is locked for the season (the organiser can fix a genuine mistake).</p>
      <label className="flex items-start gap-2 text-xs text-white/70"><input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5" />
        <span>I accept the Fan League rules: one account per person, one check-in per match, predictions lock at kick-off, and points can be removed for cheating or abuse.</span></label>
      <button type="button" disabled={busy || !accept || name.trim().length < 2 || (l.group_required && !group)} onClick={join} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}Join Fan League</button>
    </div>
  );
}
