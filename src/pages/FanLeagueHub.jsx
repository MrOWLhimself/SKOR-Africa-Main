import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Award, CalendarDays, Flame, Lock, Medal, MessageCircle, QrCode, Scale, Settings, Swords, Target, Trophy, Users } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useAuth } from "@/lib/AuthContext";
import { flFixtures, flGet, flLeaderboard, flMyPoints, flPredict } from "@/lib/fanLeagueEngine";
import { JoinForm, SignInToJoin } from "@/components/fanleague/FanLeagueBits";
import { AwardsTab, BantaTab, ChallengesTab } from "@/components/fanleague/FanLeagueEngage";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderFixtureCard, renderFixturesDayCard } from "@/lib/shareCards";
import TeamCrest from "@/components/team/TeamCrest";

const card = "rounded-3xl border border-white/10 bg-[#0D1310] p-4";
const fmtDay = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Date TBC");

/** Public page of a competition's Fan League: join, predict, leaderboards, matchday check-in. */
export default function FanLeagueHub() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") || "predict");
  const { data, isLoading } = useQuery({ queryKey: ["fl", "get", slug, user?.id || "anon"], queryFn: () => flGet(slug), staleTime: 15000 });
  const l = data?.league;
  const navigate = useNavigate();
  // Old or long links (e.g. after a rename to a short link) move to the league's current address.
  useEffect(() => { if (l?.slug && slug && l.slug !== slug) navigate(`/fan-league/${encodeURIComponent(l.slug)}${window.location.search}`, { replace: true }); }, [l?.slug, slug, navigate]);
  usePageMeta({ title: l ? `${l.name} | SKOR Africa` : "Fan League | SKOR Africa", description: l?.description || "Watch. Predict. Participate. Earn. A Fan League powered by SKOR Africa." });
  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08] text-white/60">Loading…</div>;
  if (!data?.found) return <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 text-center text-white"><div><p className="text-lg font-black">Fan League not found</p><Link to="/discover" className="mt-3 inline-block text-sm font-black text-[#BFFE00]">Find competitions</Link></div></div>;
  const accent = "#BFFE00";
  const me = data.me;
  const groupLabel = l.group_label || "Team";
  const f = l.features || {};
  const tabs = [["predict", "Predict", Target], ...(f.banta !== false ? [["banta", "Banta", MessageCircle]] : []), ["challenges", "Challenges", Swords], ["board", "Leaderboard", Trophy], ["awards", "Awards", Award], ["matchday", "Matchday", QrCode], ...(me ? [["points", "My points", Medal]] : [])];

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <section className="relative overflow-hidden border-b border-white/10" style={{ background: `radial-gradient(circle at 80% 0%, ${accent}33, transparent 55%), linear-gradient(160deg,#13241A,#070B08)` }}>
        {l.cover_url && <img src={l.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
        <div className="relative mx-auto max-w-3xl px-4 py-7">
          {l.status !== "published" && <p className="mb-3 inline-flex rounded-full bg-amber-400/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-200">{l.status === "draft" ? "Draft: only organisers can see this" : l.status}</p>}
          <div className="flex items-center gap-3">
            {(l.logo_url || data.competition?.logo) ? <img src={l.logo_url || data.competition.logo} alt="" className="h-14 w-14 rounded-2xl bg-white object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#BFFE00] text-black"><Trophy className="h-7 w-7" /></span>}
            <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Fan League</p><h1 className="font-heading text-3xl leading-none sm:text-4xl">{l.name}</h1><p className="mt-1 truncate text-xs text-white/55">{data.competition?.name} · Powered by SKOR Africa</p></div>
          </div>
          <p className="mt-3 text-sm text-white/70">{l.description || "Watch. Predict. Participate. Earn. Check in at matches, predict scores and climb the leaderboard for weekly prizes."}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[["Fans", data.stats?.fans], ["Check-ins", data.stats?.checkins], ["Predictions", data.stats?.predictions]].map(([k, v]) => <div key={k} className="rounded-2xl bg-white/[.06] p-2.5"><p className="font-heading text-2xl leading-none">{v ?? 0}</p><p className="mt-1 text-[10px] font-bold text-white/50">{k}</p></div>)}
          </div>
          {data.can_manage && data.competition?.competition_id && <Link to={`/organizer/competition?id=${encodeURIComponent(data.competition.competition_id)}&section=fan-league`} className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-white/60"><Settings className="h-3.5 w-3.5" />Manage Fan League</Link>}
        </div>
      </section>

      <div className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {!user ? (l.status === "published" ? <SignInToJoin label="Sign in to join the Fan League" /> : null)
          : !me ? (l.status === "published" ? <JoinForm data={data} /> : null)
          : (
            <section className={`${card} grid grid-cols-4 gap-2 text-center`} style={{ borderColor: `${accent}55` }}>
              <div className="col-span-4 flex items-center justify-between text-left"><div><p className="text-sm font-black">{me.display_name}</p><p className="text-xs text-white/50">{me.group_team_id ? `${groupLabel}: ${(data.groups || []).find((g) => g.id === me.group_team_id)?.name || ""}` : `No ${groupLabel.toLowerCase()} selected`}{me.status === "suspended" ? " · Suspended" : ""}</p></div>{me.group_locked && <Lock className="h-4 w-4 text-white/30" aria-label={`${groupLabel} locked`} />}</div>
              {[["Points", me.points], ["Rank", me.rank ? `#${me.rank}` : "–"], ["Attended", me.attended], ["Exact", me.exact]].map(([k, v]) => <div key={k} className="rounded-2xl bg-white/[.05] p-2"><p className="font-heading text-2xl leading-none">{v ?? 0}</p><p className="mt-1 text-[9px] font-black uppercase tracking-wider text-white/45">{k}</p></div>)}
              <div className="col-span-4 flex flex-wrap items-center justify-between gap-2 text-left text-[11px] text-white/55">
                <span className="inline-flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-orange-300" /><b className="text-white">{me.streak?.current || 0}</b> matchday streak{me.streak?.best > (me.streak?.current || 0) ? ` · best ${me.streak.best}` : ""}</span>
                {me.pending_points > 0 && <span className="rounded-full bg-amber-300/15 px-2 py-0.5 font-bold text-amber-200">+{me.pending_points} waiting for approval</span>}
              </div>
            </section>
          )}

        <div className="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1310] p-1 [scrollbar-width:none]">
          {tabs.map(([k, label, Icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`inline-flex min-h-10 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/60"}`}><Icon className="h-4 w-4" />{label}</button>)}
        </div>

        {tab === "predict" && <PredictTab league={l} me={me} />}
        {tab === "banta" && <BantaTab league={l} me={me} groups={data.groups || []} />}
        {tab === "challenges" && <ChallengesTab league={l} me={me} />}
        {tab === "awards" && <AwardsTab league={l} />}
        {tab === "board" && <BoardTab league={l} />}
        {tab === "matchday" && <MatchdayTab league={l} />}
        {tab === "points" && me && <PointsTab league={l} />}
      </div>
    </div>
  );
}

function PredictTab({ league, me }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["fl", "fixtures", league.id], queryFn: () => flFixtures(league.id), staleTime: 20000 });
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(null);
  const pts = league.points || {};
  const save = async (f) => {
    const d = draft[f.id] || f.mine || {};
    if (d.home === undefined || d.away === undefined || d.home === "" || d.away === "") { toast.error("Enter both scores"); return; }
    setBusy(f.id);
    try { await flPredict(league.id, f.id, d.home, d.away); toast.success("Prediction saved"); qc.invalidateQueries({ queryKey: ["fl"] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  if (isLoading) return <p className="text-sm text-white/50">Loading fixtures…</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-white/50">Exact score: <b className="text-white">{pts.exact ?? 10} pts</b> · Right result, wrong score: <b className="text-white">{pts.outcome ?? 5} pts</b> · Predictions lock at kick-off and are scored on the score after 90 minutes (extra time and penalties don't count). It's the same prediction as on your SKOR match page: predict once, it counts everywhere.</p>
      {(data?.upcoming || []).length === 0 && <p className={`${card} text-sm text-white/50`}>No upcoming fixtures yet.</p>}
      {(data?.upcoming || []).map((f, idx, arr) => {
        const dayHeader = idx === 0 || arr[idx - 1].date !== f.date;
        const dayList = arr.filter((x) => x.date === f.date);
        const shareUrl = `${window.location.origin}/fan-league/${league.slug}`;
        const d = draft[f.id] ?? f.mine ?? {};
        const set = (side, v) => setDraft((x) => ({ ...x, [f.id]: { ...(x[f.id] ?? f.mine ?? {}), [side]: v === "" ? "" : Math.max(0, Math.min(30, Number(v))) } }));
        return (
          <React.Fragment key={f.id}>
          {dayHeader && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">{fmtDay(f.date)} · {dayList.length} match{dayList.length === 1 ? "" : "es"}</p>
              <ShareImageButton render={() => renderFixturesDayCard({ league: league.name, logo: league.logo_url, competition: league.name, date: f.date, fixtures: dayList, points: pts.exact ?? 10 })} title={`${league.name} fixtures · ${fmtDay(f.date)}`} url={shareUrl} filename={`fixtures-${f.date || "tbc"}.png`} label="Share day's fixtures" className="!min-h-9 !rounded-lg !border-white/15 !px-2.5 !text-[11px]" />
            </div>
          )}
          <div className={card}>
            <p className="flex items-center gap-1.5 text-[11px] text-white/45"><CalendarDays className="h-3.5 w-3.5" />{fmtDay(f.date)}{f.time ? ` · ${String(f.time).slice(0, 5)}` : ""}{f.round ? ` · ${f.round}` : ""}{f.count ? ` · ${f.count} predictions` : ""}</p>
            <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="flex min-w-0 flex-col items-end gap-1"><TeamCrest id={f.home_id} name={f.home} logo={f.home_logo} size={36} /><p className="w-full truncate text-right text-sm font-black">{f.home}</p></div>
              <div className="flex items-center gap-1.5">
                {["home", "away"].map((side, i) => (
                  <React.Fragment key={side}>
                    {i === 1 && <span className="text-white/30">:</span>}
                    <input type="number" inputMode="numeric" min={0} max={30} aria-label={`${side === "home" ? f.home : f.away} goals`} disabled={!f.open || !me} value={d[side] ?? ""} onChange={(e) => set(side, e.target.value)} className="h-12 w-12 rounded-xl border border-white/15 bg-black/40 text-center font-heading text-2xl text-white disabled:opacity-50" />
                  </React.Fragment>
                ))}
              </div>
              <div className="flex min-w-0 flex-col items-start gap-1"><TeamCrest id={f.away_id} name={f.away} logo={f.away_logo} size={36} /><p className="w-full truncate text-sm font-black">{f.away}</p></div>
            </div>
            {!me ? <p className="mt-2 text-center text-[11px] text-white/45">Join the Fan League to predict.</p>
              : !f.open ? <p className="mt-2 flex items-center justify-center gap-1 text-[11px] text-white/45"><Lock className="h-3 w-3" />Locked{f.mine ? `: your pick ${f.mine.home}-${f.mine.away}` : ""}</p>
              : <button type="button" disabled={busy === f.id} onClick={() => save(f)} className="mt-3 min-h-11 w-full rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{f.mine ? "Update prediction" : "Save prediction"}</button>}
            <div className="mt-2 flex justify-center"><ShareImageButton render={() => renderFixtureCard({ league: league.name, logo: league.logo_url, competition: league.name, home: f.home, away: f.away, homeLogo: f.home_logo, awayLogo: f.away_logo, date: f.date, time: f.time, venue: f.venue, round: f.round, points: pts.exact ?? 10, predictions: f.count })} title={`${f.home} vs ${f.away}: predict on SKOR`} url={shareUrl} filename={`fixture-${String(f.home).replace(/\W+/g, "-")}-v-${String(f.away).replace(/\W+/g, "-")}.png`} label="Share fixture card" className="!min-h-9 !border-0 !text-[11px] !text-white/55" /></div>
          </div>
          </React.Fragment>
        );
      })}
      {(data?.recent || []).some((r) => r.mine) && (
        <section className={card}>
          <p className="text-sm font-black">Your recent predictions</p>
          <div className="mt-2 divide-y divide-white/[.06]">{data.recent.filter((r) => r.mine).map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{r.home} {r.home_score ?? "-"}–{r.away_score ?? "-"} {r.away}{r.pens ? <span className="text-white/40"> (pens {r.pens})</span> : null}</span>
              <span className="shrink-0 text-xs text-white/50">You: {r.mine.home}-{r.mine.away}</span>
              <span className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-black ${r.mine.result === "exact" ? "bg-[#BFFE00] text-black" : r.mine.result === "outcome" ? "bg-emerald-500/20 text-emerald-200" : r.mine.result === "wrong" ? "bg-white/10 text-white/50" : "bg-white/5 text-white/40"}`}>{!r.mine.counts ? "Joined after kick-off" : r.mine.status === "void" ? "Void" : r.mine.status === "review" ? "Result under review" : r.mine.result ? `+${r.mine.points || 0}` : "Pending"}</span>
            </div>
          ))}</div>
        </section>
      )}
    </div>
  );
}

function BoardTab({ league }) {
  const [view, setView] = useState("fans");
  const [scope, setScope] = useState("week");
  const { data, isLoading } = useQuery({ queryKey: ["fl", "board", league.id, scope], queryFn: () => flLeaderboard(league.id, scope), staleTime: 20000 });
  const groupLabel = league.group_label || "Team";
  const [fair, setFair] = useState(false);
  const groups = [...(data?.groups || [])].sort((a, b) => (fair ? (a.fair_rank ?? 999) - (b.fair_rank ?? 999) : a.rank - b.rank));
  const rows = view === "fans" ? data?.fans || [] : groups;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="flex gap-1 rounded-xl bg-white/[.05] p-1">{[["fans", "Fans", Users], ["groups", `${groupLabel}s`, Trophy]].map(([k, lb, Icon]) => <button key={k} type="button" onClick={() => setView(k)} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-xs font-black ${view === k ? "bg-white text-black" : "text-white/60"}`}><Icon className="h-3.5 w-3.5" />{lb}</button>)}</div>
        <div className="flex gap-1 rounded-xl bg-white/[.05] p-1">{[["week", "This week"], ["season", "Season"]].map(([k, lb]) => <button key={k} type="button" onClick={() => setScope(k)} className={`min-h-9 rounded-lg px-3 text-xs font-black ${scope === k ? "bg-white text-black" : "text-white/60"}`}>{lb}</button>)}</div>
        {view === "groups" && <button type="button" onClick={() => setFair(!fair)} className={`inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-black ${fair ? "bg-white text-black" : "bg-white/[.05] text-white/60"}`}><Scale className="h-3.5 w-3.5" />Points per fan</button>}
      </div>
      {view === "groups" && fair && <p className="text-[11px] text-white/45">Fair ranking: points per active supporter, so smaller {groupLabel.toLowerCase()}s compete with bigger ones. Needs at least 3 active supporters.</p>}
      {scope === "week" && data?.week_start && <p className="text-[11px] text-white/45">Week {fmtDay(data.week_start)} – {fmtDay(data.week_end)} (Monday to Sunday)</p>}
      <section className={card}>
        {isLoading ? <p className="text-sm text-white/50">Loading…</p> : rows.length === 0 ? <p className="text-sm text-white/50">No points yet {scope === "week" ? "this week" : "this season"}.</p> : (
          <div className="divide-y divide-white/[.06]">{rows.map((r) => (
            <div key={`${r.rank}-${r.display_name || r.name}`} className={`flex items-center gap-3 py-2.5 ${r.me ? "rounded-xl bg-[#BFFE00]/10 px-2" : ""}`}>
              <b className={`w-7 font-heading text-xl ${(view === "groups" && fair ? r.fair_rank : r.rank) <= 3 ? "text-[#BFFE00]" : "text-white/45"}`}>{view === "groups" && fair ? r.fair_rank ?? "–" : r.rank}</b>
              {view === "groups" && (r.logo ? <img src={r.logo} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-[10px] font-black">{String(r.name || "?").slice(0, 2).toUpperCase()}</span>)}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{view === "fans" ? r.display_name : r.name}{r.me ? " (you)" : ""}</span>
                <span className="block truncate text-[11px] text-white/45">{view === "fans" ? [r.group, `${r.attended || 0} matches`, `${r.exact || 0} exact`].filter(Boolean).join(" · ") : `${r.supporters} active supporters · ${r.attended} check-ins · ${r.per_fan} per fan`}</span></span>
              {view === "fans" && r.movement ? <span className={`inline-flex items-center text-[11px] font-black ${r.movement > 0 ? "text-emerald-300" : "text-red-300"}`}>{r.movement > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}{Math.abs(r.movement)}</span> : null}
              <span className="font-heading text-xl">{view === "groups" && fair ? r.per_fan : r.points}</span>
            </div>
          ))}</div>
        )}
      </section>
      <p className="text-[11px] text-white/40">Ties: fans by exact predictions, then matches attended, then who reached the total first. {groupLabel}s by supporters, then check-ins. Arrows show movement since Monday. Only verified points count; check-ins waiting for approval don't.</p>
    </div>
  );
}

function MatchdayTab({ league }) {
  return (
    <section className={`${card} text-center`}>
      <QrCode className="mx-auto h-10 w-10 text-[#BFFE00]" />
      <p className="mt-2 text-lg font-black">Check in at the ground</p>
      <p className="mt-1 text-sm text-white/60">Scan the Fan League QR at the venue once the match is live and earn <b className="text-white">{league.points?.attendance ?? 10} points</b>. Allow your phone's location: you need to be inside the ground{league.checkin?.method === "location_code" ? ", and enter the matchday code the organiser or a match official shows you" : ""}. Check-in stays open until {league.checkin?.second_half_minutes ?? 15} minutes into the second half.</p>
      <Link to={`/fan-league/${league.slug}/check-in`} className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#BFFE00] text-sm font-black text-black">Open check-in</Link>
    </section>
  );
}

function PointsTab({ league }) {
  const { data = [], isLoading } = useQuery({ queryKey: ["fl", "mypoints", league.id], queryFn: () => flMyPoints(league.id) });
  const label = { attendance: "Attendance", prediction: "Prediction", adjustment: "Adjustment", reversal: "Reversed", photo: "Banta photo", video: "Banta video", report: "Fan report", quiz: "Quiz", challenge: "Challenge", challenge_win: "Challenge win", creator_week: "Creator of the Week" };
  return (
    <section className={card}>
      {isLoading ? <p className="text-sm text-white/50">Loading…</p> : data.length === 0 ? <p className="text-sm text-white/50">No points yet. Check in at a match or make a prediction.</p> : (
        <div className="divide-y divide-white/[.06]">{data.map((p, i) => (
          <div key={i} className="flex items-center gap-2 py-2.5 text-sm">
            <span className="min-w-0 flex-1"><span className="block font-bold">{label[p.activity] || p.activity}</span><span className="block truncate text-[11px] text-white/45">{p.description}{p.reversed ? " · reversed" : ""}{p.status === "pending" ? " · waiting for approval" : ""} · {new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></span>
            <span className={`font-heading text-xl ${p.status === "pending" ? "text-amber-200/70" : p.points < 0 ? "text-red-300" : "text-[#BFFE00]"}`}>{p.points > 0 ? "+" : ""}{p.points}</span>
          </div>
        ))}</div>
      )}
    </section>
  );
}
