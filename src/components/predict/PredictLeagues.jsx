import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, LogOut, Plus, Share2, Users } from "lucide-react";
import { toast } from "sonner";
import { createLeague, joinLeague, leagueInviteText, leaveLeague, myLeagues } from "@/lib/predictions";
import PredictLeaderboard from "./PredictLeaderboard";

/** Private leagues: create one, share the code, join with a code, see the table. */
export default function PredictLeagues({ userId, inviteCode = null }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [code, setCode] = useState(inviteCode || "");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const { data: leagues = [], isLoading } = useQuery({ queryKey: ["predict-leagues", userId], queryFn: myLeagues, enabled: !!userId });
  useEffect(() => { if (!openId && leagues[0]) setOpenId(leagues[0].id); }, [leagues, openId]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["predict-leagues", userId] });
  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); toast.success(ok); refresh(); if (r?.id) setOpenId(r.id); return r; } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const share = async (l) => {
    const text = leagueInviteText(l.name, l.code);
    if (navigator.share) { try { await navigator.share({ title: l.name, text }); return; } catch { /* fall back to copy */ } }
    try { await navigator.clipboard.writeText(text); toast.success("Invite copied"); } catch { toast.error("Could not copy"); }
  };

  if (!userId) return <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-8 text-center text-white"><p className="mb-3 text-sm text-white/60">Sign in to create or join a private league with your friends.</p><Link to={`/login?redirect=${encodeURIComponent(`/predict?tab=leagues${inviteCode ? `&league=${inviteCode}` : ""}`)}`} className="inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 text-sm font-black text-black">Sign in</Link></div>;
  const open = leagues.find((l) => l.id === openId);
  return (
    <div className="space-y-4 text-white">
      <div className="grid gap-3 sm:grid-cols-2">
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2) run(() => createLeague(name.trim()), "League created").then(() => setName("")); }} className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
          <p className="mb-2 text-sm font-black">Start a league</p>
          <div className="flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Hostel B Ballers" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm outline-none focus:border-[#BFFE00]" /><button disabled={busy || name.trim().length < 2} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-40"><Plus className="h-4 w-4" />Create</button></div>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) run(() => joinLeague(code.trim()), "You joined the league").then(() => setCode("")); }} className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
          <p className="mb-2 text-sm font-black">Join with a code</p>
          <div className="flex gap-2"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="ABC123" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 font-mono text-sm uppercase tracking-widest outline-none focus:border-[#BFFE00]" /><button disabled={busy || !code.trim()} className="min-h-11 rounded-xl border border-[#BFFE00]/50 px-4 text-sm font-black text-[#BFFE00] disabled:opacity-40">Join</button></div>
        </form>
      </div>

      {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#BFFE00]" /> : leagues.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-white/15 p-6 text-center text-sm text-white/55">You are not in a league yet. Create one and send the code to your friends.</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">{leagues.map((l) => <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-bold ${l.id === openId ? "border-[#BFFE00] bg-[#BFFE00]/10 text-[#BFFE00]" : "border-white/10 text-white/70"}`}><Users className="h-4 w-4" />{l.name}<span className="text-[11px] text-white/40">{l.members}</span></button>)}</div>
          {open && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[.03] px-4 py-3">
                <p className="text-sm">Code <b className="font-mono tracking-widest text-[#BFFE00]">{open.code}</b> · {open.members} member{open.members === 1 ? "" : "s"}{open.tournament_name ? ` · ${open.tournament_name}` : ""}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => share(open)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-3 text-xs font-black text-black"><Share2 className="h-4 w-4" />Invite</button>
                  <button type="button" onClick={() => navigator.clipboard.writeText(open.code).then(() => toast.success("Code copied"), () => {})} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold"><Copy className="h-4 w-4" />Code</button>
                  <button type="button" onClick={() => { if (window.confirm(`Leave ${open.name}?`)) run(() => leaveLeague(open.id), "You left the league").then(() => setOpenId(null)); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold text-white/60"><LogOut className="h-4 w-4" />Leave</button>
                </div>
              </div>
              <PredictLeaderboard leagueId={open.id} title={open.name} />
            </>
          )}
        </>
      )}
    </div>
  );
}
