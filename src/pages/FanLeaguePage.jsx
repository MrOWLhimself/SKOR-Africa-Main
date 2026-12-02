import React, { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Crown, Loader2, Trophy, Users } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getFanHome, getFanLeague } from "@/lib/fanLeague";
import { renderLeadersCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

// Fan League: department (team) table and fan table per competition, all-time or this week.
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default function FanLeaguePage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope") === "fans" ? "fans" : "teams";
  const period = params.get("period") === "week" ? "week" : "all";
  const { data: home } = useQuery({ queryKey: ["fan-home"], queryFn: getFanHome, enabled: !!user?.id, retry: false, staleTime: 30000 });
  const competitions = useMemo(() => {
    const map = new Map();
    for (const t of home?.teams || []) map.set(t.tournament_id, t.tournament);
    for (const m of home?.matches || []) if (m.tournament_id && !map.has(m.tournament_id)) map.set(m.tournament_id, m.tournament);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [home]);
  const tournamentId = params.get("t") || competitions[0]?.id || null;
  const competitionName = competitions.find((c) => c.id === tournamentId)?.name || "";
  const effectiveScope = tournamentId ? scope : "fans";
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["fan-league", tournamentId, effectiveScope, period],
    queryFn: () => getFanLeague({ tournamentId, scope: effectiveScope, period }),
    staleTime: 60000,
  });
  usePageMeta({ title: "Fan League | SKOR Africa", description: "Fans earn points for predictions, votes, check-ins and daily streaks. See which team has the most loyal fans." });
  const set = (k, v) => setParams((prev) => { const n = new URLSearchParams(prev); if (v == null) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const myTeam = (home?.teams || []).find((t) => t.tournament_id === tournamentId);
  const shareImage = () => renderLeadersCard({
    competition: competitionName || "SKOR Fan League", title: effectiveScope === "teams" ? "Fan League · Teams" : "Fan League · Top fans", unit: "pts",
    rows: rows.slice(0, 8).map((r) => ({ name: r.name, team: effectiveScope === "teams" ? `${r.fans} fans` : r.team || "", value: Number(r.points).toLocaleString() })),
  });

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <div className="mx-auto max-w-2xl px-4 py-5">
        <header className="rounded-[2rem] border border-[#BFFE00]/25 bg-[radial-gradient(circle_at_90%_0%,rgba(191,254,0,.22),transparent_50%),linear-gradient(135deg,#123A22,#0A140E)] p-5">
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#D9FF74]">{competitionName || "SKOR"}</p>
          <h1 className="mt-1 font-heading text-4xl leading-none">Fan League</h1>
          <p className="mt-2 text-sm text-white/65">Predict, vote, react, check in every day. Your points count for you and for your team.</p>
          {user && home && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/30 p-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#BFFE00] font-heading text-lg text-black">{home.level?.name?.[0] || "R"}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{home.name} · {home.level?.name}</p><p className="text-xs text-white/55">#{home.rank} overall · 🔥 {home.streak?.current || 0} day streak{myTeam ? ` · ${myTeam.team}` : ""}</p></div>
              <p className="font-heading text-2xl text-[#BFFE00]">{Number(home.points).toLocaleString()}</p>
            </div>
          )}
          {!user && <Link to="/login?redirect=%2Ffan-league" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black">Sign in to join</Link>}
        </header>

        {competitions.length > 1 && (
          <select value={tournamentId || ""} onChange={(e) => set("t", e.target.value)} aria-label="Competition" className="mt-4 min-h-11 w-full rounded-xl border border-white/15 bg-[#0D1310] px-3 text-sm font-bold">
            {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}

        <div className="mt-4 flex gap-2">
          <div className="flex flex-1 gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1">
            {[["teams", "Teams", Users], ["fans", "Fans", Crown]].map(([k, l, Icon]) => (
              <button key={k} type="button" disabled={k === "teams" && !tournamentId} onClick={() => set("scope", k === "teams" ? null : k)} className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-black disabled:opacity-40 ${effectiveScope === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}><Icon className="h-4 w-4" />{l}</button>
            ))}
          </div>
          <div className="flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1">
            {[["all", "All time"], ["week", "This week"]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => set("period", k === "all" ? null : k)} className={`min-h-10 rounded-xl px-3 text-xs font-black ${period === k ? "bg-white/15 text-white" : "text-white/50"}`}>{l}</button>
            ))}
          </div>
        </div>

        <section className="mt-3 overflow-hidden rounded-3xl border border-white/10 bg-[#0D1310]">
          {isLoading ? <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-[#BFFE00]" /> : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-white/55">{effectiveScope === "teams" ? "No team has points yet. Pick your team on My SKOR and start earning." : "No points yet. Be the first!"}</p>
          ) : (
            <ol className="divide-y divide-white/[.06]">
              {rows.map((r, i) => (
                <li key={`${r.name}-${i}`} className={`flex items-center gap-3 px-4 py-3 ${r.me || (myTeam && r.team_id === myTeam.team_id) ? "bg-[#BFFE00]/[.07]" : ""}`}>
                  <span className={`w-7 text-center font-heading text-2xl ${i === 0 ? "text-[#BFFE00]" : i < 3 ? "text-white" : "text-white/45"}`}>{i + 1}</span>
                  {effectiveScope === "teams" && (r.logo ? <img src={r.logo} alt="" className="h-9 w-9 rounded-xl object-contain" /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.08] text-xs font-black">{initials(r.name)}</span>)}
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black">{r.name}{r.me ? " (you)" : ""}</span><span className="block truncate text-xs text-white/50">{effectiveScope === "teams" ? `${r.fans} fan${r.fans === 1 ? "" : "s"}` : r.team || ""}</span></span>
                  <span className="font-heading text-xl">{Number(r.points).toLocaleString()}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {rows.length > 0 && <div className="mt-3 flex justify-end"><ShareImageButton render={shareImage} title={`${competitionName} Fan League`} url={window.location.href} filename="fan-league.png" label="Share table" /></div>}

        <section className="mt-5 rounded-3xl border border-white/10 bg-[#0D1310] p-4">
          <h2 className="flex items-center gap-2 text-sm font-black"><Trophy className="h-4 w-4 text-[#BFFE00]" />How to earn points</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {[["🔥", "Daily check-in", 5], ["🎯", "Exact score", 15], ["✅", "Correct result", 10], ["📝", "Make a prediction", 5], ["🗳️", "Fan MOTM vote", 5], ["📊", "Poll vote", 5], ["🏟️", "Match check-in", 15], ["📣", "React live", 2]].map(([ic, l, p]) => (
              <div key={l} className="flex items-center gap-2 rounded-xl bg-white/[.04] px-3 py-2"><span>{ic}</span><span className="flex-1 text-xs">{l}</span><b className="text-xs text-[#BFFE00]">+{p}</b></div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-white/45">Streak bonus: +20 on day 3, +50 on day 7, +100 on day 14, +200 every 30 days.</p>
        </section>
      </div>
    </div>
  );
}
