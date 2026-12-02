import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Clock, Lock, Minus, Pencil, Plus, Share2, Users } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { CONFIDENCE, closesIn, slipRange } from "@/lib/predictionRules";
import { getMatchSplit, saveMatchPrediction, trackPrediction } from "@/lib/predictions";
import { canPredictMatch } from "@/lib/predictionEligibility";
import AlertsNudge from "@/components/notifications/AlertsNudge";

const initials = (n) => String(n || "?").split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const safe = async (p, fb = []) => { try { return await p; } catch { return fb; } };

function Chip({ on, onClick, children }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-10 flex-1 rounded-xl border px-3 text-xs font-black transition ${on ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/10 bg-white/[.04] text-white/60 hover:text-white"}`}>{children}</button>;
}
function Stepper({ label, value, onChange }) {
  const n = value === "" ? null : Number(value);
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="max-w-[9rem] truncate text-xs font-bold text-white/60">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Lower ${label} score`} onClick={() => onChange(String(Math.max(0, (n ?? 0) - 1)))} className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[.04]"><Minus className="h-4 w-4" /></button>
        <input aria-label={`${label} score`} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="–" className="h-14 w-14 rounded-2xl border border-white/15 bg-black/30 text-center text-3xl font-black tabular-nums text-white outline-none focus:border-[#BFFE00]" />
        <button type="button" aria-label={`Raise ${label} score`} onClick={() => onChange(String(Math.min(30, (n ?? -1) + 1)))} className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[.04]"><Plus className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function CrowdSplit({ matchId, home, away }) {
  const { data } = useQuery({ queryKey: ["prediction-split", matchId], queryFn: () => getMatchSplit(matchId), staleTime: 30000 });
  if (!data?.total) return null;
  const pct = (n) => Math.round((100 * n) / data.total);
  const parts = [[home, data.home, "bg-[#BFFE00]"], ["Draw", data.draw, "bg-white/40"], [away, data.away, "bg-sky-400"]];
  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-white/50"><Users className="h-3.5 w-3.5" />{data.total} fan{data.total === 1 ? "" : "s"} predicted</p>
      <div className="flex h-2 overflow-hidden rounded-full bg-white/10">{parts.map(([l, n, c]) => n > 0 && <span key={l} className={c} style={{ width: `${pct(n)}%` }} />)}</div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">{parts.map(([l, n]) => <span key={l} className="truncate text-white/60"><b className="text-white">{pct(n)}%</b> {l}</span>)}</div>
      {data.top_scores?.length > 0 && <p className="mt-2 text-[11px] text-white/50">Most picked: {data.top_scores.map((s) => `${s.score} (${s.n})`).join(" · ")}</p>}
    </div>
  );
}

/** One fixture: pick the score, add side picks, choose a confidence stake. Editable until kickoff. */
export default function PredictSlip({ match, userId, referralToken, onShare, highlight = false }) {
  const qc = useQueryClient();
  const ref = useRef(null);
  const home = match.home_team_name || "Home", away = match.away_team_name || "Away";
  const { data: existing = [] } = useQuery({ queryKey: ["predictions", match.id, userId], queryFn: () => safe(skor.entities.FanPrediction.filter({ match_id: match.id, user_id: userId })), enabled: !!userId });
  const saved = existing[0];
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState({ home: "", away: "", confidence: "normal", extras: { btts: "", over_under: "", first_scorer: "", motm: "" } });
  const { data: players = [] } = useQuery({ queryKey: ["prediction-players", match.home_team_id, match.away_team_id], queryFn: () => safe(skor.supabase.from("tournament_players").select("id,display_name,team_id,jersey_number").eq("tournament_id", match.tournament_id).in("team_id", [match.home_team_id, match.away_team_id].filter(Boolean)).not("status", "in", "(rejected,removed,withdrawn)").order("display_name").limit(80).then((r) => r.data || [])), enabled: !!match.tournament_id && !!(match.home_team_id || match.away_team_id) });
  const locked = !canPredictMatch(match);
  const closing = closesIn(match);
  const range = slipRange(pick);

  useEffect(() => {
    if (!ref.current) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { trackPrediction(match.id, "view"); io.disconnect(); } }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [match.id]);
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [highlight]);

  const startEdit = () => { setPick({ home: String(saved.predicted_home_score), away: String(saved.predicted_away_score), confidence: saved.confidence_level || "normal", extras: { btts: "", over_under: "", first_scorer: "", motm: "", ...(saved.extras || {}) } }); setEditing(true); };
  const setExtra = (k, v) => setPick((p) => ({ ...p, extras: { ...p.extras, [k]: p.extras[k] === v ? "" : v } }));

  const save = useMutation({
    mutationFn: async () => {
      if (match.waug_event_id) {
        const { data, error } = await skor.supabase.rpc("waug_save_match_prediction_v1", { p_match: String(match.id), p_home: Number(pick.home), p_away: Number(pick.away), p_extras: pick.extras, p_confidence: pick.confidence, p_referral: referralToken || null });
        if (error) throw error; return data;
      }
      return saveMatchPrediction({ matchId: match.id, home: pick.home, away: pick.away, extras: pick.extras, confidence: pick.confidence, referral: referralToken });
    },
    onSuccess: async (prediction) => {
      const first = !saved;
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["predictions", match.id, userId] });
      qc.invalidateQueries({ queryKey: ["my-predictions", userId] });
      qc.invalidateQueries({ queryKey: ["prediction-split", match.id] });
      if (first && referralToken && prediction?.id) { try { await skor.supabase.rpc("record_prediction_share_conversion", { p_token: referralToken, p_prediction_id: prediction.id }); } catch { /* conversion credit is best effort */ } }
      toast.success(first ? "Prediction locked in" : "Prediction updated");
      if (first && prediction) onShare?.(prediction, match);
    },
    onError: (e) => toast.error(e.message || "Prediction could not be saved"),
  });

  const date = match.match_date ? new Date(`${match.match_date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Date to be confirmed";
  return (
    <article ref={ref} className={`overflow-hidden rounded-3xl border bg-[#0D1310] text-white shadow-xl shadow-black/20 ${highlight ? "border-[#BFFE00]/60" : "border-white/10"}`}>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-3 text-[11px] font-bold uppercase tracking-widest text-white/45">
        <span className="truncate">{[match.round_name, date, match.match_time].filter(Boolean).join(" · ")}</span>
        <span className={`shrink-0 ${locked ? "text-white/40" : "text-[#BFFE00]"}`}>{locked ? "Closed" : closing || "Open"}</span>
      </div>
      <div className="p-5">
        <div className="mb-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <div className="min-w-0"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[.06] text-sm font-black text-[#BFFE00]">{initials(home)}</div><p className="mt-2 truncate text-sm font-black sm:text-base">{home}</p></div>
          <span className="text-xs font-black text-white/30">VS</span>
          <div className="min-w-0"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[.06] text-sm font-black text-sky-300">{initials(away)}</div><p className="mt-2 truncate text-sm font-black sm:text-base">{away}</p></div>
        </div>

        {saved && !editing ? (
          <div className="rounded-2xl border border-[#BFFE00]/25 bg-[#BFFE00]/[.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#BFFE00]"><CheckCircle className="h-4 w-4" />Your pick</p>
                <p className="mt-1 text-4xl font-black tabular-nums">{saved.predicted_home_score}<span className="px-2 text-[#BFFE00]">:</span>{saved.predicted_away_score}</p>
                <p className="mt-1 text-xs text-white/55">{CONFIDENCE[saved.confidence_level]?.label || "1× Normal"} · {saved.combo_size || 0} side pick{saved.combo_size === 1 ? "" : "s"}</p>
              </div>
              <div className="flex gap-2">
                {!locked && !saved.is_settled && !match.waug_event_id && <button type="button" onClick={startEdit} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-sm font-bold"><Pencil className="h-4 w-4" />Edit</button>}
                <button type="button" onClick={() => onShare?.(saved, match)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black"><Share2 className="h-4 w-4" />Share</button>
              </div>
            </div>
            <CrowdSplit matchId={match.id} home={home} away={away} />
            <AlertsNudge className="mt-3" reason="Get an alert with your points when the match ends." />
          </div>
        ) : locked ? (
          <div className="text-center"><p className="flex items-center justify-center gap-2 text-sm text-white/50"><Lock className="h-4 w-4" />Predictions closed at kickoff</p><CrowdSplit matchId={match.id} home={home} away={away} /></div>
        ) : !userId ? (
          <div className="text-center"><p className="mb-3 text-sm text-white/60">Sign in to predict and climb the leaderboard.</p><Link to={`/login?redirect=${encodeURIComponent(`/predict?match=${match.id}${referralToken ? `&ref=${referralToken}` : ""}`)}`} className="inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 text-sm font-black text-black">Sign in to predict</Link></div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-end justify-center gap-4 sm:gap-8"><Stepper label={home} value={pick.home} onChange={(v) => setPick((p) => ({ ...p, home: v }))} /><span className="pb-4 text-2xl font-black text-[#BFFE00]">:</span><Stepper label={away} value={pick.away} onChange={(v) => setPick((p) => ({ ...p, away: v }))} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><p className="mb-2 text-[10px] font-black uppercase tracking-widest text-white/45">Both teams score · +1</p><div className="flex gap-2"><Chip on={pick.extras.btts === "Yes"} onClick={() => setExtra("btts", "Yes")}>Yes</Chip><Chip on={pick.extras.btts === "No"} onClick={() => setExtra("btts", "No")}>No</Chip></div></div>
              <div><p className="mb-2 text-[10px] font-black uppercase tracking-widest text-white/45">Total goals 2.5 · +1</p><div className="flex gap-2"><Chip on={pick.extras.over_under === "Over"} onClick={() => setExtra("over_under", "Over")}>Over</Chip><Chip on={pick.extras.over_under === "Under"} onClick={() => setExtra("over_under", "Under")}>Under</Chip></div></div>
            </div>
            {players.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {[["first_scorer", "First goalscorer · +3"], ["motm", "Player of the match · +2"]].map(([k, l]) => (
                  <label key={k} className="text-[10px] font-black uppercase tracking-widest text-white/45">{l}
                    <select value={pick.extras[k]} onChange={(e) => setPick((p) => ({ ...p, extras: { ...p.extras, [k]: e.target.value } }))} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm normal-case tracking-normal text-white">
                      <option value="">No pick</option>
                      {[[match.home_team_id, home], [match.away_team_id, away]].map(([tid, tn]) => { const list = players.filter((p) => p.team_id === tid); return list.length ? <optgroup key={tid} label={tn}>{list.map((p) => <option key={p.id} value={p.display_name}>{p.jersey_number ? `#${p.jersey_number} ` : ""}{p.display_name}</option>)}</optgroup> : null; })}
                    </select>
                  </label>
                ))}
              </div>
            )}
            <div>
              <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-white/45">Confidence stake</p>
              <div className="grid grid-cols-3 gap-2">{Object.entries(CONFIDENCE).map(([k, c]) => <Chip key={k} on={pick.confidence === k} onClick={() => setPick((p) => ({ ...p, confidence: k }))}>{c.label}</Chip>)}</div>
              <p className="mt-2 text-[11px] text-white/45">{CONFIDENCE[pick.confidence].hint}</p>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
              <div><p className="text-[10px] font-black uppercase tracking-widest text-white/45">Potential</p><p className="text-xl font-black tabular-nums">{range ? <>up to <span className="text-[#BFFE00]">+{range.best}</span> pts</> : "—"}</p></div>
              {range && range.worst < 0 && <p className="text-right text-xs text-white/50">Risk<br /><b className="text-red-300">{range.worst} pts</b></p>}
              {!range && <Clock className="h-5 w-5 text-white/30" />}
            </div>
            <div className="flex gap-2">
              {editing && <button type="button" onClick={() => setEditing(false)} className="min-h-12 rounded-xl border border-white/15 px-4 text-sm font-bold">Cancel</button>}
              <button type="button" disabled={!range || save.isPending} onClick={() => save.mutate()} className="min-h-12 flex-1 rounded-xl bg-[#BFFE00] text-base font-black text-black disabled:opacity-40">{save.isPending ? "Saving…" : editing ? "Update prediction" : "Lock in prediction"}</button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
