import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Award, CalendarDays, Flame, Loader2, MapPin, MessageCircle, Play, Rss, Shirt, Star, Swords, Target, Trophy, Vote } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getFanProfile, getMyFeed } from "@/lib/engagement";
import AlertsNudge from "@/components/notifications/AlertsNudge";
import FanToday from "@/components/fan/FanToday";
import { useMyPlans } from "@/hooks/useMyPlans";

function FeedItem({ it }) {
  const when = it.at ? new Date(it.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";
  if (it.type === "result" || it.type === "live" || it.type === "fixture") return (
    <Link to={`/matches/${encodeURIComponent(it.match_id)}${it.type === "result" ? "?view=result" : ""}`} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0D1310] p-3">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${it.type === "live" ? "bg-red-500/20 text-red-300" : it.type === "result" ? "bg-[#BFFE00]/15 text-[#BFFE00]" : "bg-white/[.06] text-white/60"}`}>{it.type === "fixture" ? <CalendarDays className="h-5 w-5" /> : <Trophy className="h-5 w-5" />}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{it.home} {it.type !== "fixture" ? <b className="px-1 tabular-nums">{it.home_score}-{it.away_score}</b> : <span className="px-1 text-white/40">v</span>} {it.away}</span><span className="block truncate text-[11px] text-white/45">{it.type === "live" ? "LIVE · " : it.type === "fixture" ? `${when}${it.time ? ` · ${it.time}` : ""} · ` : `${when} · `}{it.competition}</span></span>
    </Link>);
  const map = {
    goal: [Target, `${it.player} scored${it.minute != null ? ` (${it.minute}')` : ""}`, it.match, `/matches/${encodeURIComponent(it.match_id)}?view=result`],
    totw: [Star, `Team of the Week: ${it.label}`, it.competition, `/team-of-the-week/${encodeURIComponent(it.tournament_id)}?round=${it.round_no}`],
    potm: [Award, `Player of the Month: ${it.player || ""}`, it.label, `/awards/${encodeURIComponent(it.tournament_id)}`],
    highlight: [Play, it.title, "New highlight", `/matches/${encodeURIComponent(it.match_id)}?view=result`],
  };
  const [Icon, title, sub, to] = map[it.type] || [Rss, it.type, "", "/"];
  return <Link to={to} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0D1310] p-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-300/15 text-amber-200"><Icon className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{title}</span><span className="block truncate text-[11px] text-white/45">{sub}</span></span></Link>;
}

/** Fan profile (XP, level, badges, activity) and the personal feed from followed competitions, clubs and players. */
export default function FanProfilePage() {
  const { user, isLoadingAuth } = useAuth();
  const [tab, setTab] = useState("today");
  const { data: p, isLoading } = useQuery({ queryKey: ["fan-profile", user?.id], queryFn: getFanProfile, enabled: !!user });
  const { data: feed } = useQuery({ queryKey: ["my-feed", user?.id], queryFn: () => getMyFeed(50), enabled: !!user, refetchInterval: 60000 });
  usePageMeta({ title: "My SKOR | SKOR Africa" });
  const supporter = useMyPlans().has("fan_supporter_badge");
  if (isLoadingAuth || (user && isLoading)) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></div>;
  if (!user) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><div><p className="text-xl font-black">Your fan profile</p><p className="mt-2 text-sm text-white/60">Sign in to see your level, badges and the latest from the teams you follow.</p><Link to="/login?redirect=%2Ffan" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#BFFE00] px-6 font-black text-black">Sign in</Link></div></div>;
  const s = p?.stats || {};
  const prevXp = ((p?.level || 1) - 1) ** 2 * 10, pct = p ? Math.min(100, Math.round((100 * (p.xp - prevXp)) / Math.max(1, p.next_level_xp - prevXp))) : 0;
  const stats = [["Prediction points", s.prediction_points, Target], ["Exact scores", s.exact_scores, Flame], ["Accas won", s.accas_won, Swords], ["Fantasy teams", s.fantasy_teams, Shirt], ["Matches attended", s.checkins, MapPin], ["Votes cast", s.votes, Vote], ["Banter posts", s.banter_posts, MessageCircle], ["Head-to-heads", s.h2h_played, Swords]];
  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
        <section className="mb-5 rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#0B2C1D,#087A55)] p-5 sm:p-6">
          <p className="text-xs font-black uppercase tracking-widest text-[#D9FF74]">My SKOR</p>
          <h1 className="mt-2 text-3xl font-black">{p?.name}</h1>
          {supporter ? <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#F7DC7A] to-[#F2C94C] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-black">★ SKOR+ supporter</span>
            : <Link to="/plans?for=fans" className="mt-2 inline-flex text-xs font-bold text-[#D9FF74] underline-offset-4 hover:underline">Go SKOR+: no adverts, supporter badge</Link>}
          <div className="mt-4 flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#BFFE00] text-2xl font-black text-black">{p?.level}</span>
            <div className="min-w-0 flex-1"><p className="text-sm font-bold">Level {p?.level} · {p?.xp} XP</p><div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-[#BFFE00]" style={{ width: `${pct}%` }} /></div><p className="mt-1 text-[11px] text-white/60">{Math.max(0, (p?.next_level_xp || 0) - (p?.xp || 0))} XP to level {(p?.level || 1) + 1}. Predict, vote, check in at matches and play fantasy to level up.</p></div>
          </div>
          {p?.badges?.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{p.badges.map((b) => <span key={b.key} className="inline-flex items-center gap-1 rounded-full bg-black/25 px-3 py-1 text-xs font-bold text-[#D9FF74]"><Award className="h-3.5 w-3.5" />{b.label}</span>)}</div>}
        </section>
        <AlertsNudge className="mb-4" reason="Get alerts for your clubs, your predictions and your weekly recap." />
        <div className="mb-4 flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1.5">{[["today", "Today", Flame], ["feed", "My feed", Rss], ["stats", "My stats", Trophy]].map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}><Icon className="h-4 w-4" />{l}</button>)}</div>
        {tab === "today" && <FanToday />}
        {tab === "feed" && (
          <div className="space-y-2">
            {feed && <p className="text-xs text-white/50">Following {feed.following.competitions} competition{feed.following.competitions === 1 ? "" : "s"}, {feed.following.clubs} club{feed.following.clubs === 1 ? "" : "s"} and {feed.following.players} player{feed.following.players === 1 ? "" : "s"}.</p>}
            {!feed ? <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-[#BFFE00]" /> : feed.items.length === 0 ? <p className="rounded-2xl border border-white/10 p-6 text-center text-sm text-white/60">Nothing yet. Follow a competition, club or player and their results, goals and awards will appear here.</p> : feed.items.map((it, i) => <FeedItem key={`${it.type}-${it.match_id || it.tournament_id}-${i}`} it={it} />)}
          </div>
        )}
        {tab === "stats" && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{stats.map(([l, v, Icon]) => <div key={l} className="rounded-2xl border border-white/10 bg-[#0D1310] p-3"><Icon className="h-4 w-4 text-[#BFFE00]" /><p className="mt-2 text-2xl font-black tabular-nums">{Number(v || 0).toLocaleString()}</p><p className="text-[11px] text-white/55">{l}</p></div>)}</div>
        )}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Link to="/predict" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Target className="h-4 w-4" />Predict</Link>
          <Link to="/predict?tab=h2h" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Swords className="h-4 w-4" />Challenge a friend</Link>
        </div>
      </div>
    </div>
  );
}
