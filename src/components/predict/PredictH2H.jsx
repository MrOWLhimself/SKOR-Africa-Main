import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Share2, Swords, Trophy } from "lucide-react";
import { toast } from "sonner";
import { acceptH2h, createH2h, h2hUrl, myH2h, viewH2h } from "@/lib/engagement";
import { supabase } from "@/lib/supabase";

/** Head-to-head: challenge a friend for this week's Predict (or Fantasy) points. */
export default function PredictH2H({ userId, inviteCode = null }) {
  const qc = useQueryClient();
  const key = ["my-h2h", userId];
  const { data: list = [] } = useQuery({ queryKey: key, queryFn: myH2h, enabled: !!userId });
  const { data: invite } = useQuery({ queryKey: ["h2h-invite", inviteCode], queryFn: () => viewH2h(inviteCode), enabled: !!inviteCode });
  const { data: fantasyComps = [] } = useQuery({ queryKey: ["my-fantasy-comps", userId], enabled: !!userId,
    queryFn: async () => { const { data } = await supabase.rpc("skor_my_fantasy_competitions"); return data || []; }, retry: false });
  const [kind, setKind] = useState("predict");
  const [comp, setComp] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!comp && fantasyComps[0]) setComp(fantasyComps[0].id); }, [fantasyComps, comp]);
  const share = async (c) => {
    const text = `I challenge you on SKOR ${c.kind === "predict" ? "Predict" : "Fantasy"} this week. Accept: ${h2hUrl(c.code)}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  const create = async () => {
    setBusy(true);
    try { const c = await createH2h(kind, kind === "fantasy" ? comp : null); qc.invalidateQueries({ queryKey: key }); toast.success(`Challenge ${c.code} created. Send it to a friend.`); share(c); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const accept = async () => {
    setBusy(true);
    try { await acceptH2h(inviteCode); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["h2h-invite", inviteCode] }); toast.success("Challenge accepted. Game on!"); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  if (!userId) return <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-8 text-center"><p className="mb-3 text-sm text-white/60">Sign in to challenge a friend.</p><Link to={`/login?redirect=${encodeURIComponent(`/predict?tab=h2h${inviteCode ? `&h2h=${inviteCode}` : ""}`)}`} className="inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 text-sm font-black text-black">Sign in</Link></div>;
  return (
    <div className="space-y-4">
      {invite && !invite.mine && (
        <div className="rounded-3xl border border-[#BFFE00]/40 bg-[#BFFE00]/[.07] p-4">
          <p className="flex items-center gap-2 font-black"><Swords className="h-5 w-5 text-[#BFFE00]" />{invite.creator} challenged you</p>
          <p className="mt-1 text-sm text-white/65">{invite.kind === "predict" ? "Most Predict points" : `Most Fantasy points in ${invite.tournament?.name || "the competition"}`} from {invite.week_start} to {invite.week_end}.</p>
          {invite.opponent ? <p className="mt-2 text-sm text-white/60">Already accepted by {invite.opponent}.</p> : <button type="button" disabled={busy} onClick={accept} className="mt-3 min-h-11 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black">Accept challenge</button>}
        </div>
      )}
      <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
        <p className="font-black">Challenge a friend</p>
        <p className="mt-1 text-sm text-white/60">This week's points decide it. Send the link on WhatsApp; the first person to accept is your opponent.</p>
        <div className="mt-3 flex gap-2">{[["predict", "Predict"], ["fantasy", "Fantasy"]].map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-10 flex-1 rounded-xl text-sm font-black ${kind === k ? "bg-[#BFFE00] text-black" : "border border-white/15 text-white/70"}`}>{l}</button>)}</div>
        {kind === "fantasy" && (fantasyComps.length ? <select aria-label="Competition" value={comp} onChange={(e) => setComp(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm">{fantasyComps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select> : <p className="mt-2 text-xs text-white/55">Build a fantasy team first, then challenge a friend in that competition.</p>)}
        <button type="button" disabled={busy || (kind === "fantasy" && !comp)} onClick={create} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}Create challenge</button>
      </div>
      {list.length > 0 && (
        <ul className="space-y-2">{list.map((c) => { const me = c.i_am === "creator" ? c.creator_points : c.opponent_points, them = c.i_am === "creator" ? c.opponent_points : c.creator_points; const rival = c.i_am === "creator" ? c.opponent : c.creator; return (
          <li key={c.id} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3">
            <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-black">{c.kind === "predict" ? "Predict" : `Fantasy · ${c.tournament?.name || ""}`}</p><p className="shrink-0 text-[11px] text-white/45">{c.week_start} – {c.week_end}</p></div>
            {rival ? (
              <div className="mt-2 flex items-center justify-between text-sm"><span>You <b className="tabular-nums text-[#BFFE00]">{me}</b></span><span className="text-white/40">v</span><span>{rival} <b className="tabular-nums">{them}</b></span></div>
            ) : <div className="mt-2 flex items-center justify-between gap-2 text-sm text-white/60"><span>Waiting for a friend · code <b className="font-mono text-white">{c.code}</b></span><button type="button" onClick={() => share(c)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/15 px-2 text-xs font-bold text-white"><Share2 className="h-3.5 w-3.5" />Send</button></div>}
            {c.finished && rival && <p className={`mt-1 flex items-center gap-1 text-xs font-black ${me > them ? "text-[#BFFE00]" : me < them ? "text-red-300" : "text-white/60"}`}><Trophy className="h-3.5 w-3.5" />{me > them ? "You won" : me < them ? `${rival} won` : "Draw"}</p>}
          </li>); })}</ul>
      )}
    </div>
  );
}
