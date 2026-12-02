import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Printer, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { canScoreMatch } from "@/hooks/useCanScoreMatch";
import { formatsFor, setsWon } from "@/lib/teamTies";
import TieBox from "@/components/ties/TieBox";
import { Chip } from "@/components/matchdesk/DeskUi";

const LIME = "#BFFE00";
async function rpc(name, args) { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message || "Could not save"); return data; }

function RubberCard({ feed, r, onSaved }) {
  const m = feed.match;
  const n = r.kind === "doubles" ? 2 : 1;
  const squad = (teamId) => feed.players.filter((p) => p.team_id === teamId);
  const [hp, setHp] = useState(r.home_players || []);
  const [ap, setAp] = useState(r.away_players || []);
  const [sets, setSets] = useState(() => { const s = [...(r.sets || [])]; while (s.length < r.best_of) s.push({ home: "", away: "" }); return s; });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHp(r.home_players || []); setAp(r.away_players || []); const s = [...(r.sets || [])]; while (s.length < r.best_of) s.push({ home: "", away: "" }); setSets(s); }, [r.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (setter, list, id) => setter(list.includes(id) ? list.filter((x) => x !== id) : list.length >= n ? [...list.slice(1), id] : [...list, id]);
  const save = async (status) => {
    setBusy(true);
    try {
      const filled = sets.filter((s) => s.home !== "" || s.away !== "").map((s) => ({ home: Number(s.home), away: Number(s.away) }));
      const winner = status === "walkover" ? window.prompt(`Walkover to which team? Type "home" for ${m.home_team_name} or "away" for ${m.away_team_name}`) : null;
      if (status === "walkover" && !["home", "away"].includes(winner)) { setBusy(false); return; }
      onSaved(await rpc("skor_tie_rubber", { p_match_id: m.id, p_rubber_no: r.rubber_no, p: { home_players: hp, away_players: ap, sets: status === "walkover" || status === "not_played" ? [] : filled, status: status || "live", winner_side: winner } }));
      toast.success(`${r.label} saved`);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const sw = setsWon(r.sets);
  const sideBox = (teamId, list, setter, label) => (
    <div className="min-w-0">
      <p className="mb-1 truncate text-xs font-black uppercase tracking-wider text-white/50">{label}</p>
      <div className="flex flex-wrap gap-1.5">{squad(teamId).map((p) => <Chip key={p.id} active={list.includes(p.id)} onClick={() => pick(setter, list, p.id)} className="min-h-10 px-2.5 text-xs">{p.name}</Chip>)}{!squad(teamId).length && <span className="text-xs text-amber-200">No players registered</span>}</div>
    </div>
  );
  return (
    <div className={`rounded-2xl border p-3 ${r.status === "completed" || r.status === "walkover" ? "border-[#BFFE00]/40 bg-[#BFFE00]/[.04]" : "border-white/10 bg-white/[.02]"}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="font-black">{r.label} <span className="text-xs font-bold text-white/40">· best of {r.best_of}</span></p>
        <span className="text-xs font-bold uppercase text-white/60">{r.status === "completed" || r.status === "walkover" ? `Won by ${r.winner_side === "home" ? m.home_team_name : m.away_team_name} ${r.status === "walkover" ? "(W/O)" : `${Math.max(sw.home, sw.away)}-${Math.min(sw.home, sw.away)}`}` : r.status === "live" ? "In play" : r.status === "not_played" ? "Not played" : "Scheduled"}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{sideBox(m.home_team_id, hp, setHp, m.home_team_name)}{sideBox(m.away_team_id, ap, setAp, m.away_team_name)}</div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        {sets.map((s, i) => (
          <div key={i} className="flex flex-col items-center">
            <span className="text-[10px] font-bold text-white/40">Set {i + 1}</span>
            <div className="flex items-center gap-1">
              <input aria-label={`Set ${i + 1} ${m.home_team_name}`} inputMode="numeric" value={s.home} onChange={(e) => setSets((x) => x.map((y, j) => (j === i ? { ...y, home: e.target.value.replace(/\D/g, "").slice(0, 2) } : y)))} className="h-11 w-12 rounded-lg border border-white/15 bg-white/5 text-center text-lg font-black text-[#BFFE00]" />
              <span className="text-white/30">-</span>
              <input aria-label={`Set ${i + 1} ${m.away_team_name}`} inputMode="numeric" value={s.away} onChange={(e) => setSets((x) => x.map((y, j) => (j === i ? { ...y, away: e.target.value.replace(/\D/g, "").slice(0, 2) } : y)))} className="h-11 w-12 rounded-lg border border-white/15 bg-white/5 text-center text-lg font-black text-sky-300" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save("live")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save</button>
        <button type="button" disabled={busy} onClick={() => save("walkover")} className="min-h-11 rounded-xl border border-white/15 px-3 text-sm font-bold">Walkover</button>
        <button type="button" disabled={busy} onClick={() => save("not_played")} className="min-h-11 rounded-xl border border-white/15 px-3 text-sm font-bold">Not played</button>
      </div>
      <p className="mt-2 text-[11px] text-white/40">Enter each set as it finishes; the rubber completes when a side wins {Math.floor(r.best_of / 2) + 1} sets.</p>
    </div>
  );
}

/** Team tie console: /match-desk/tie/:matchId (organiser / match official). */
export default function TieConsole({ matchId, backTo }) {
  const qc = useQueryClient();
  const key = ["tie-feed", matchId];
  const { data: feed, isLoading, error, refetch } = useQuery({ queryKey: key, queryFn: () => rpc("skor_tie_feed", { p_match_id: matchId }), refetchInterval: 8000 });
  const { data: canScore } = useQuery({ queryKey: ["tie-can", matchId, feed?.match?.tournament_id], enabled: !!feed?.match, queryFn: () => canScoreMatch({ id: matchId, tournament_id: feed.match.tournament_id }), staleTime: 300000 });
  const [fmt, setFmt] = useState(null);
  const [playAll, setPlayAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const apply = (d) => { if (d) qc.setQueryData(key, d); };
  const back = backTo || `/matches/${encodeURIComponent(matchId)}`;
  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#080d0a] text-white/50"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (error || !feed) return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={back} className="text-sm text-white/60">← Back</Link><p className="mt-6 text-white/70">{/could not find the function/i.test(error?.message || "") ? "Team ties are not installed on the database yet. Run SKOR-run-in-supabase-sql-editor.sql, then reload." : error?.message || "Match not found."}</p></div>;
  if (canScore === false) return <div className="min-h-screen bg-[#080d0a] p-8 text-white"><Link to={back} className="text-sm text-white/60">← Back</Link><p className="mt-6 text-white/70">Only the organiser or a match official can score this tie.</p></div>;
  const m = feed.match;
  const formats = formatsFor(m.sport);
  const scored = (feed.rubbers || []).some((r) => (r.sets || []).length || ["completed", "walkover"].includes(r.status));
  const setup = async () => {
    const f = formats.find((x) => x.key === fmt); if (!f) { toast.error("Choose a format"); return; }
    if (feed.tie && !window.confirm("Replace the current rubbers with this format?")) return;
    setBusy(true);
    try { apply(await rpc("skor_tie_setup", { p_match_id: m.id, p: { format: f.key, play_all: playAll, rubbers: f.rubbers } })); toast.success("Tie set up"); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="min-h-screen bg-[#080d0a] pb-24 text-white">
      <div className="sticky top-0 z-40 border-b border-white/10 bg-[#080d0a]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2">
          <Link to={back} className="inline-flex min-h-10 items-center gap-1 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />Match</Link>
          <p className="hidden text-[10px] font-black tracking-[.25em] md:block" style={{ color: LIME }}>SKOR MATCH DESK · {String(m.sport).toUpperCase()} TEAM TIE</p>
          {feed.tie && <Link to={`/sport/tie-report?id=${encodeURIComponent(m.id)}`} target="_blank" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-bold"><Printer className="h-4 w-4" />Report</Link>}
        </div>
        <div className="mx-auto flex max-w-5xl items-center justify-center gap-4 px-3 pb-3">
          <p className="min-w-0 flex-1 truncate text-right font-black">{m.home_team_name}</p>
          <p className="font-heading text-4xl tabular-nums"><span className="text-[#BFFE00]">{m.home_score ?? 0}</span> – <span className="text-sky-300">{m.away_score ?? 0}</span></p>
          <p className="min-w-0 flex-1 truncate font-black">{m.away_team_name}</p>
        </div>
      </div>
      <div className="mx-auto max-w-5xl space-y-3 px-3 pt-3">
        {(!feed.tie || !scored) && (
          <div className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
            <p className="text-[10px] font-black tracking-[.25em]" style={{ color: LIME }}>{feed.tie ? "CHANGE FORMAT" : "SET UP THE TIE"}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">{formats.map((f) => <Chip key={f.key} active={(fmt || feed.tie?.format) === f.key} onClick={() => setFmt(f.key)} className="text-left">{f.name}</Chip>)}</div>
            <label className="mt-3 flex items-center gap-2 text-sm text-white/70"><input type="checkbox" checked={playAll} onChange={(e) => setPlayAll(e.target.checked)} />Play every rubber even after the tie is decided</label>
            <button type="button" disabled={busy || !fmt} onClick={setup} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{feed.tie ? "Apply format" : "Create rubbers"}</button>
          </div>
        )}
        {feed.tie && (feed.rubbers || []).map((r) => <RubberCard key={r.rubber_no} feed={feed} r={r} onSaved={apply} />)}
        {feed.tie && <div className="rounded-2xl border border-white/10 bg-white/[.02] p-3"><TieBox feed={feed} /></div>}
        <button type="button" onClick={() => refetch()} className="text-xs text-white/40 underline">Refresh</button>
      </div>
    </div>
  );
}
