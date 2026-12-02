import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BellRing, Check, ChevronLeft, ChevronRight, IdCard, Loader2, Play, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { startCoreMatch } from "@/lib/coreMatchService";
import { usePageMeta } from "@/hooks/usePageMeta";
import TeamCrest from "@/components/team/TeamCrest";

// Organiser Match Day: today's fixtures with lineup status, bans, kick-off, and results still to finish.
const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
const isoDay = (d) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const shift = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const LINEUP = {
  MISSING: ["Not submitted", "bad"], DRAFT: ["Draft, not sent", "bad"], SUBMITTED: ["Submitted · review", "warn"], CHANGES_REQUESTED: ["Sent back to team", "warn"],
  REJECTED: ["Rejected", "bad"], APPROVED: ["Approved", "ok"], LOCKED: ["Locked", "ok"], MATCH_STARTED: ["In use", "ok"], FINALIZED: ["Final", "ok"],
};

function Tick({ level }) {
  const cls = level === "ok" ? "bg-[#BFFE00] text-black" : level === "warn" ? "bg-amber-400 text-black" : "bg-red-500 text-white";
  return <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${cls}`}>{level === "ok" ? <Check className="h-3.5 w-3.5" /> : level === "warn" ? <AlertTriangle className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</span>;
}

export default function OrganizerMatchDay() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const tournamentId = params.get("t");
  const day = params.get("day") || isoDay(new Date());
  const [busyMatch, setBusyMatch] = useState(null);
  const key = ["organizer-matchday", tournamentId, day];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => rpc("skor_organizer_matchday", { p_tournament: tournamentId, p_day: day }), enabled: !!tournamentId, refetchInterval: 30000 });
  usePageMeta({ title: "Match Day | SKOR Africa" });
  const remind = useMutation({
    mutationFn: ({ match, team }) => rpc("skor_remind_lineup", { p_match: match, p_team: team }),
    onSuccess: (r) => toast.success(r?.sent ? "Reminder sent to the team" : "Reminder already sent in the last hour"),
    onError: (e) => toast.error(e.message),
  });
  const kickoff = async (m) => {
    setBusyMatch(m.id);
    try { await startCoreMatch(m.id); toast.success("Match is live"); navigate(`/matches/${encodeURIComponent(m.id)}`); }
    catch (e) { toast.error(e.message || "Could not start the match"); qc.invalidateQueries({ queryKey: key }); }
    finally { setBusyMatch(null); }
  };
  const setDay = (d) => setParams((prev) => { const n = new URLSearchParams(prev); n.set("day", d); return n; }, { replace: true });

  if (!tournamentId) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><p className="text-sm text-white/60">Open Match Day from your competition dashboard.</p></div>;
  const fixtures = data?.fixtures || [];
  const live = fixtures.filter((f) => String(f.status).toLowerCase() === "live");
  const due = fixtures.reduce((n, f) => n + (f.lineups || []).filter((l) => !["APPROVED", "LOCKED", "MATCH_STARTED", "FINALIZED"].includes(l.status)).length, 0);
  const bans = fixtures.reduce((n, f) => n + (f.bans || []).length, 0);
  const isToday = day === isoDay(new Date());
  const label = new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  return (
    <div className="min-h-screen bg-[#070B08] pb-24 text-white">
      <div className="mx-auto max-w-2xl px-4 py-5">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[10px] font-black uppercase tracking-[.18em] text-white/50">{data?.tournament?.name || "Competition"}</p>
            <h1 className="font-heading text-3xl leading-tight">Match Day · {isToday ? "Today" : label}</h1>
          </div>
          <div className="flex shrink-0 gap-1">
            <button type="button" aria-label="Previous day" onClick={() => setDay(shift(day, -1))} className="grid h-10 w-10 place-items-center rounded-full bg-white/[.06]"><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" aria-label="Next day" onClick={() => setDay(shift(day, 1))} className="grid h-10 w-10 place-items-center rounded-full bg-white/[.06]"><ChevronRight className="h-5 w-5" /></button>
          </div>
        </header>
        <Link to={`/passes?tournament=${encodeURIComponent(tournamentId)}`} className="mt-3 flex min-h-11 items-center gap-2 rounded-2xl border border-white/10 bg-white/[.04] px-3 text-sm font-bold"><IdCard className="h-4 w-4 text-[#BFFE00]" /><span className="flex-1">Player passes &amp; competition cards</span><ChevronRight className="h-4 w-4 text-white/40" /></Link>

        {isLoading ? <Loader2 className="mx-auto my-16 h-7 w-7 animate-spin text-[#BFFE00]" /> : error ? <p className="mt-6 rounded-2xl border border-red-500/30 p-4 text-sm">{error.message}</p> : (
          <>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {[["Fixtures", fixtures.length, ""], ["Lineups due", due, due ? "text-amber-300" : ""], ["Live", live.length, live.length ? "text-red-300" : ""], ["Banned", bans, ""]].map(([l, v, c]) => (
                <div key={l} className="rounded-2xl border border-white/10 bg-[#0D1310] p-2.5 text-center"><p className={`font-heading text-3xl leading-none ${c}`}>{v}</p><p className="mt-1 text-[10px] text-white/50">{l}</p></div>
              ))}
            </div>

            {fixtures.length === 0 && (
              <div className="mt-4 rounded-3xl border border-white/10 bg-[#0D1310] p-5 text-center">
                <p className="text-sm text-white/60">No fixtures on this day.</p>
                {data?.next_day && <button type="button" onClick={() => setDay(data.next_day)} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-4 text-sm font-black text-black">Go to next match day ({new Date(`${data.next_day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })})</button>}
              </div>
            )}

            <div className="mt-4 space-y-3">
              {fixtures.map((f) => {
                const isLive = String(f.status).toLowerCase() === "live";
                const done = String(f.status).toLowerCase() === "completed";
                const todo = (f.lineups || []).filter((l) => !["APPROVED", "LOCKED", "MATCH_STARTED", "FINALIZED"].includes(l.status)).length + (f.bans || []).length;
                return (
                  <section key={f.id} className={`rounded-3xl border bg-[#0D1310] p-4 ${isLive ? "border-red-400/40" : "border-white/10"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-black">{f.time ? <span className="text-white/50">{f.time}</span> : null}<TeamCrest id={f.home_team_id} name={f.home} size={22} /><span className="truncate">{f.home}</span><span className="text-white/40">vs</span><TeamCrest id={f.away_team_id} name={f.away} size={22} /><span className="truncate">{f.away}</span></p>
                      {isLive ? <span className="shrink-0 rounded-full bg-red-500/15 px-2.5 py-1 text-[10px] font-black text-red-200">● LIVE {f.home_score}-{f.away_score}</span>
                        : done ? <span className="shrink-0 rounded-full bg-white/[.07] px-2.5 py-1 text-[10px] font-black">FT {f.home_score}-{f.away_score}</span>
                        : todo ? <span className="shrink-0 rounded-full bg-amber-400/15 px-2.5 py-1 text-[10px] font-black text-amber-200">{todo} TO DO</span>
                        : <span className="shrink-0 rounded-full bg-[#BFFE00]/15 px-2.5 py-1 text-[10px] font-black text-[#BFFE00]">READY</span>}
                    </div>
                    {(f.round || f.venue) && <p className="mt-0.5 text-xs text-white/45">{[f.round, f.venue].filter(Boolean).join(" · ")}</p>}
                    {!done && (
                      <div className="mt-2 divide-y divide-white/[.06]">
                        {(f.lineups || []).map((l) => {
                          const [text, level] = LINEUP[l.status] || [l.status, "warn"];
                          return (
                            <div key={l.team_id} className="flex items-center gap-3 py-2 text-sm">
                              <Tick level={level} />
                              <span className="min-w-0 flex-1 truncate"><b>{l.team}</b> <span className="text-white/55">· {text}</span></span>
                              {l.status === "SUBMITTED" && <Link to={`/competition-operations/lineups?match=${encodeURIComponent(f.id)}`} className="shrink-0 text-xs font-black text-[#BFFE00]">Review</Link>}
                              {["MISSING", "DRAFT", "CHANGES_REQUESTED", "REJECTED"].includes(l.status) && !isLive && (
                                <button type="button" onClick={() => remind.mutate({ match: f.id, team: l.team_id })} disabled={remind.isPending} className="inline-flex shrink-0 items-center gap-1 text-xs font-black text-white/70 hover:text-white"><BellRing className="h-3.5 w-3.5" />Remind</button>
                              )}
                            </div>
                          );
                        })}
                        {(f.bans || []).map((b, i) => (
                          <div key={`ban-${i}`} className="flex items-center gap-3 py-2 text-sm"><Tick level="bad" /><span className="min-w-0 flex-1 truncate"><b>{b.player}</b> <span className="text-white/55">· banned{b.reason ? ` (${b.reason})` : ""}{b.left > 1 ? `, ${b.left} matches left` : ""}</span></span></div>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Link to={`/matches/${encodeURIComponent(f.id)}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/[.08] text-sm font-black">{isLive ? "Open Match Centre" : "Match page"}</Link>
                      {!isLive && !done ? (
                        <button type="button" onClick={() => kickoff(f)} disabled={busyMatch === f.id} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-60">{busyMatch === f.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Kick-off</button>
                      ) : <Link to={`/competition-operations/lineups?match=${encodeURIComponent(f.id)}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/[.08] text-sm font-black">Lineups</Link>}
                    </div>
                  </section>
                );
              })}
            </div>

            {(data?.pending || []).length > 0 && (
              <section className="mt-4 rounded-3xl border border-amber-400/30 bg-amber-400/[.05] p-4">
                <h2 className="text-sm font-black">Earlier matches to finish</h2>
                <div className="mt-2 divide-y divide-white/[.06]">
                  {data.pending.map((p) => (
                    <Link key={p.id} to={`/matches/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 py-2.5 text-sm">
                      <Tick level="warn" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{p.home} {p.home_score ?? ""}{p.home_score != null ? "-" : " vs "}{p.away_score ?? ""} {p.away}</span><span className="block text-xs text-white/55">{p.issue} · {new Date(`${p.date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span></span>
                      <ChevronRight className="h-4 w-4 text-white/30" />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
