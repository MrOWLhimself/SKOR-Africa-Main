import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Flame, Loader2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { dailyCheckin, getFanHome, getFanTeamOptions, setFanTeam, SOURCE_LABELS } from "@/lib/fanLeague";
import { markCheckedInToday } from "@/components/fan/DailyStreakPrompt";

// "Today" on the fan dashboard: level + points, daily streak, today's tasks, matches to predict, team pick, badges.
const dayKey = (d) => d.toISOString().slice(0, 10);

function StreakDots({ current, today }) {
  // Last 7 days, newest on the right. Days covered by the current streak are lit.
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; });
  // Checked in today: the streak ends today. Not yet: it ends yesterday (today is still open).
  const end = today ? 6 : 5;
  const start = end - Math.min(current, end + 1) + 1;
  return (
    <div className="mt-3 flex justify-between gap-1">
      {days.map((d, i) => {
        const isToday = i === 6;
        const lit = current > 0 && i >= start && i <= end;
        return (
          <div key={dayKey(d)} className="flex flex-1 flex-col items-center gap-1">
            <span className={`grid h-8 w-8 place-items-center rounded-full text-sm ${lit ? "bg-gradient-to-b from-amber-300 to-orange-500 text-black" : isToday ? "border border-dashed border-orange-400/70 text-orange-300" : "bg-white/[.06] text-white/25"}`}>{lit ? "🔥" : isToday ? "?" : "·"}</span>
            <span className={`text-[9px] font-bold uppercase ${isToday ? "text-white" : "text-white/40"}`}>{d.toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
          </div>
        );
      })}
    </div>
  );
}

function TeamPicker({ options }) {
  const qc = useQueryClient();
  const [tournament, setTournament] = useState(options[0]?.id || "");
  const { data: teams = [], isLoading } = useQuery({ queryKey: ["fan-team-options", tournament], queryFn: () => getFanTeamOptions(tournament), enabled: !!tournament, staleTime: 300000 });
  const pick = useMutation({
    mutationFn: (teamId) => setFanTeam(tournament, teamId),
    onSuccess: () => { toast.success("You're in! Your points now count for your team. +20"); qc.invalidateQueries({ queryKey: ["fan-home"] }); },
    onError: (e) => toast.error(e.message),
  });
  if (!options.length) return null;
  return (
    <section className="rounded-3xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-4">
      <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Fan League</p>
      <h3 className="mt-1 text-lg font-black">Pick your team</h3>
      <p className="text-xs text-white/60">Every point you earn also counts for your team (department) on the Fan League table.</p>
      {options.length > 1 && (
        <select value={tournament} onChange={(e) => setTournament(e.target.value)} aria-label="Competition" className="mt-3 min-h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 text-sm font-bold">
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      {isLoading ? <Loader2 className="mx-auto mt-4 h-5 w-5 animate-spin text-[#BFFE00]" /> : (
        <div className="mt-3 grid max-h-60 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
          {teams.map((t) => (
            <button key={t.id} type="button" disabled={pick.isPending} onClick={() => pick.mutate(t.id)} className="flex min-h-11 items-center gap-2 rounded-xl bg-white/[.06] px-3 text-left text-sm font-bold hover:bg-white/10 disabled:opacity-50">
              {t.logo ? <img src={t.logo} alt="" className="h-6 w-6 rounded-md object-contain" /> : <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#BFFE00] text-[10px] font-black text-black">{String(t.name || "?").slice(0, 2).toUpperCase()}</span>}
              <span className="truncate">{t.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export default function FanToday() {
  const qc = useQueryClient();
  const { data: h, isLoading, error } = useQuery({ queryKey: ["fan-home"], queryFn: getFanHome, staleTime: 30000, retry: false });
  const checkin = useMutation({
    mutationFn: dailyCheckin,
    onSuccess: (r) => {
      markCheckedInToday();
      if (r?.already) toast("Already checked in today. Come back tomorrow!");
      else toast.success(r?.bonus ? `🔥 Day ${r.streak}! +${r.earned} points (streak bonus +${r.bonus})` : `🔥 Day ${r?.streak} streak. +${r?.earned || 10} points`);
      qc.invalidateQueries({ queryKey: ["fan-home"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const tournamentOptions = useMemo(() => {
    const picked = new Set((h?.teams || []).map((t) => t.tournament_id));
    const seen = new Map();
    for (const m of h?.matches || []) if (m.tournament_id && !picked.has(m.tournament_id) && !seen.has(m.tournament_id)) seen.set(m.tournament_id, { id: m.tournament_id, name: m.tournament });
    return [...seen.values()];
  }, [h]);

  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-[#BFFE00]" />;
  if (error) return <p className="rounded-2xl border border-white/10 p-5 text-center text-sm text-white/60">Fan League is getting ready. Please check back shortly.</p>;
  const lvl = h.level || {};
  const pct = lvl.next ? Math.min(100, Math.round(((h.points - lvl.floor) / (lvl.next - lvl.floor)) * 100)) : 100;
  const streak = h.streak || {};
  const tasksDone = (h.tasks || []).filter((t) => t.done).length;

  return (
    <div className="space-y-4">
      {/* Level and points */}
      <section className="relative overflow-hidden rounded-[2rem] border border-[#BFFE00]/25 bg-[radial-gradient(circle_at_90%_0%,rgba(191,254,0,.25),transparent_50%),linear-gradient(135deg,#123A22,#0A140E)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#D9FF74]">{lvl.name} · #{h.rank} of {Math.max(h.fans, h.rank)}</p>
            <p className="mt-1 font-heading text-6xl leading-none">{Number(h.points).toLocaleString()}<span className="ml-2 text-lg text-white/60">pts</span></p>
          </div>
          <Link to="/fan-league" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-black/30 px-3 text-xs font-black text-[#BFFE00]"><Trophy className="h-4 w-4" />Fan League</Link>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-[#BFFE00] transition-all" style={{ width: `${pct}%` }} /></div>
        <p className="mt-1.5 text-[11px] text-white/60">{lvl.next ? `${(lvl.next - h.points).toLocaleString()} pts to the next level` : "Top level reached. Legend status!"}</p>
      </section>

      {/* Streak */}
      <section className="rounded-3xl border border-orange-400/25 bg-[linear-gradient(180deg,rgba(251,146,60,.12),rgba(13,19,16,1))] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 text-2xl">🔥</span>
            <div><p className="font-heading text-3xl leading-none">{streak.current || 0} day{streak.current === 1 ? "" : "s"}</p><p className="text-[11px] text-white/55">Best {streak.best || 0} · {streak.days || 0} days total</p></div>
          </div>
          {streak.today
            ? <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/[.08] px-4 text-sm font-black text-white/70"><Check className="h-4 w-4 text-[#BFFE00]" />Done today</span>
            : <button type="button" onClick={() => checkin.mutate()} disabled={checkin.isPending} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 px-4 text-sm font-black text-black shadow-lg shadow-orange-500/20 disabled:opacity-60">{checkin.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flame className="h-4 w-4" />}Check in +5</button>}
        </div>
        <StreakDots current={streak.current || 0} today={!!streak.today} />
        <p className="mt-3 text-[11px] text-white/50">Bonus points on day 3 (+20), day 7 (+50), day 14 (+100) and every 30 days (+200). Miss a day and the streak restarts.</p>
      </section>

      {/* Today's tasks */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
        <div className="flex items-center justify-between"><h3 className="text-sm font-black">Today's tasks</h3><span className="text-xs font-black text-[#BFFE00]">{tasksDone}/{(h.tasks || []).length}</span></div>
        <div className="mt-2 divide-y divide-white/[.06]">
          {(h.tasks || []).map((t) => {
            const to = t.key === "predict" ? "/predict" : t.key === "engage" ? "/fan-zone" : null;
            const inner = <><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${t.done ? "bg-[#BFFE00] text-black" : "border border-white/20 text-white/40"}`}>{t.done ? <Check className="h-4 w-4" /> : null}</span><span className={`flex-1 text-sm ${t.done ? "text-white/45 line-through" : "font-bold"}`}>{t.label}</span><span className="text-xs font-black text-[#BFFE00]">+{t.points}</span>{to && !t.done && <ChevronRight className="h-4 w-4 text-white/30" />}</>;
            return t.key === "checkin" && !t.done
              ? <button key={t.key} type="button" onClick={() => checkin.mutate()} className="flex w-full items-center gap-3 py-3 text-left">{inner}</button>
              : to && !t.done ? <Link key={t.key} to={to} className="flex items-center gap-3 py-3">{inner}</Link>
              : <div key={t.key} className="flex items-center gap-3 py-3">{inner}</div>;
          })}
        </div>
      </section>

      {/* Team pick */}
      {(h.teams || []).length === 0 && <TeamPicker options={tournamentOptions} />}
      {(h.teams || []).length > 0 && (
        <Link to={`/fan-league?t=${encodeURIComponent(h.teams[0].tournament_id)}`} className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0D1310] p-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#BFFE00] text-sm font-black text-black">{String(h.teams[0].team || "?").slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1"><span className="block text-[10px] font-black uppercase tracking-[.16em] text-white/45">Your team</span><span className="block truncate font-black">{h.teams[0].team}</span><span className="block truncate text-xs text-white/50">{h.teams[0].tournament}</span></span>
          <span className="text-xs font-black text-[#BFFE00]">See table →</span>
        </Link>
      )}

      {/* Matches */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
        <div className="flex items-center justify-between"><h3 className="text-sm font-black">Live and coming up</h3><Link to="/predict" className="text-xs font-bold text-white/55">All fixtures →</Link></div>
        {(h.matches || []).length === 0 ? <p className="mt-3 text-sm text-white/50">No matches in the next 3 days from the competitions you follow. Follow a competition to see its fixtures here.</p> : (
          <div className="mt-2 divide-y divide-white/[.06]">
            {h.matches.map((m) => {
              const live = String(m.status).toLowerCase() === "live";
              return (
                <Link key={m.id} to={`/matches/${encodeURIComponent(m.id)}`} className="flex items-center gap-3 py-3">
                  <span className={`w-14 shrink-0 text-[11px] font-black ${live ? "text-red-300" : "text-white/50"}`}>{live ? "● LIVE" : `${m.date ? new Date(`${m.date}T00:00`).toLocaleDateString("en-GB", { weekday: "short" }) : ""} ${m.time || ""}`}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{m.home} {live ? <b className="px-1 text-[#BFFE00]">{m.home_score}-{m.away_score}</b> : <span className="px-1 text-white/35">v</span>} {m.away}</span>
                  {m.my_pick ? <span className="shrink-0 rounded-full bg-[#BFFE00]/15 px-2.5 py-1 text-[10px] font-black text-[#BFFE00]">Pick {m.my_pick}</span> : !live && <span className="shrink-0 rounded-full bg-white/[.08] px-2.5 py-1 text-[10px] font-black">Predict +5</span>}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Badges */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
        <h3 className="text-sm font-black">Badges <span className="text-white/45">· {(h.badges || []).filter((b) => b.earned).length}/{(h.badges || []).length}</span></h3>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {(h.badges || []).map((b) => (
            <div key={b.key} title={b.hint} className={`rounded-2xl p-2 text-center ${b.earned ? "bg-[#BFFE00]/10" : "bg-white/[.03] opacity-45 grayscale"}`}>
              <span className="text-2xl">{b.icon}</span>
              <p className="mt-1 text-[10px] font-black leading-tight">{b.name}</p>
              {!b.earned && <p className="mt-0.5 text-[9px] leading-tight text-white/50">{b.hint}</p>}
            </div>
          ))}
        </div>
      </section>

      {/* Recent points */}
      {(h.recent || []).length > 0 && (
        <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
          <h3 className="text-sm font-black">Recent points</h3>
          <div className="mt-2 divide-y divide-white/[.06]">
            {h.recent.map((r, i) => <div key={i} className="flex items-center justify-between py-2 text-sm"><span className="text-white/75">{SOURCE_LABELS[r.source] || r.source}</span><span className="font-black text-[#BFFE00]">+{r.points}</span></div>)}
          </div>
        </section>
      )}
    </div>
  );
}
