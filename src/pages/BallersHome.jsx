import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, MapPin, Plus, Search, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { createSet, listSets } from "@/lib/streetSet";
import { BALLERS, TIERS, TierBadge } from "@/components/ballers/TierBadge";

const DAYS = ["Sunday", "Saturday", "Friday", "Thursday", "Wednesday", "Tuesday", "Monday", "Any day"];
const goLogin = () => { window.location.href = "/login?redirect=%2Fballers"; };

function GroupCard({ s }) {
  return (
    <Link to={`/ballers/${s.slug}`} className={`flex items-center gap-3 rounded-2xl border bg-[#0D1310] p-4 transition hover:border-[#BFFE00]/40 ${s.tier === "elite" ? "border-[#BFFE00]/30" : s.tier === "stars" ? "border-amber-300/30" : "border-white/10"}`}>
      <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#BFFE00] font-heading text-xl text-black">{s.logo ? <img src={s.logo} alt="" className="h-full w-full object-cover" /> : String(s.name).slice(0, 2).toUpperCase()}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate font-black">{s.name}</span><TierBadge tier={s.tier} verified={s.verified} /></span>
        <span className="block truncate text-xs text-white/55">{[s.day && `${s.day}${s.time ? ` · ${s.time}` : ""}`, `${s.team_size}-a-side`, s.location].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-white/50"><span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{s.members}</span>{s.matches > 0 && <span>{s.matches} games</span>}</span>
      {s.my_role && <span className="shrink-0 rounded-full bg-[#BFFE00]/15 px-2 py-0.5 text-[10px] font-black uppercase text-[#BFFE00]">{s.my_role}</span>}
    </Link>
  );
}

function CreateGroupSheet({ onClose }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ name: "", location_name: "", playing_day: "Sunday", start_time: "07:00", team_size: 5, match_minutes: 10, team_mode: "mixed", visibility: "public", membership_policy: "open" });
  const create = useMutation({
    mutationFn: () => createSet(f),
    onSuccess: (r) => { toast.success("Your group is ready. Share the link with your players."); navigate(`/ballers/${r.slug}?tab=players`); },
    onError: (e) => toast.error(e.message),
  });
  const input = "mt-1 w-full rounded-xl border border-white/15 bg-black/30 p-3 text-sm";
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="new-group" className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#BFFE00]/25 bg-[#101812] p-5 text-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 id="new-group" className="font-heading text-3xl">New Ballers group</h2><button type="button" aria-label="Close" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-white/[.06]"><X className="h-5 w-5" /></button></div>
        <div className="mt-4 space-y-3">
          <label className="block text-xs font-bold">Group name<input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Sunday Ballers Ikoyi" maxLength={60} /></label>
          <label className="block text-xs font-bold">Pitch / location<input className={input} value={f.location_name} onChange={(e) => setF({ ...f, location_name: e.target.value })} placeholder="e.g. Ikoyi Turf" maxLength={120} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold">Playing day<select className={input} value={f.playing_day} onChange={(e) => setF({ ...f, playing_day: e.target.value })}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="block text-xs font-bold">Start time<input type="time" className={input} value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></label>
            <label className="block text-xs font-bold">Team format<select className={input} value={f.team_size} onChange={(e) => setF({ ...f, team_size: Number(e.target.value) })}>{[4, 5, 6, 7, 8, 11].map((n) => <option key={n} value={n}>{n}v{n}</option>)}</select></label>
            <label className="block text-xs font-bold">Game length<select className={input} value={f.match_minutes} onChange={(e) => setF({ ...f, match_minutes: Number(e.target.value) })}>{[5, 7, 10, 12, 15, 20].map((n) => <option key={n} value={n}>{n} minutes</option>)}<option value={0}>Unlimited</option></select></label>
          </div>
          <label className="block text-xs font-bold">Teams
            <select className={input} value={f.team_mode} onChange={(e) => setF({ ...f, team_mode: e.target.value })}>
              <option value="mixed">Both: pick fresh teams or use permanent teams</option><option value="fresh">Fresh teams picked every game</option><option value="permanent">Permanent teams</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold">Who can see it<select className={input} value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="public">Public</option><option value="private">Private (members only)</option></select></label>
            <label className="block text-xs font-bold">Who can join<select className={input} value={f.membership_policy} onChange={(e) => setF({ ...f, membership_policy: e.target.value })}><option value="open">Anyone with the link</option><option value="approval">Organiser approves</option><option value="invite">Invite code only</option></select></label>
          </div>
        </div>
        <button type="button" onClick={() => create.mutate()} disabled={create.isPending || f.name.trim().length < 3} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Create group</button>
        <p className="mt-3 text-center text-[11px] text-white/45">Free. Running celebrity or elite games? Create the group, then apply for Stars or Elite.</p>
      </div>
    </div>
  );
}

/** Pitchside preview used in the hero (static sample). */
function PhonePreview() {
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[2.2rem] border border-white/15 bg-[#0A0F0B] p-3 shadow-[0_30px_80px_rgba(0,0,0,.6)]">
      <div className="rounded-[1.7rem] bg-[#0F1712] p-4">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#D9FF74]">Sunday Ballers · Ikoyi Turf</p>
        <div className="mt-3 rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] p-3">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-white/50"><span>Game 9 · live</span><span className="text-[#BFFE00]">06:42</span></div>
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
            <span className="text-sm font-black">Bibs</span><span className="font-heading text-4xl text-[#BFFE00]">2–1</span><span className="text-sm font-black">Non-bibs</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2"><span className="rounded-xl bg-[#BFFE00] py-2 text-center text-xs font-black text-black">+ Goal Bibs</span><span className="rounded-xl bg-white/10 py-2 text-center text-xs font-black">+ Goal Non-bibs</span></div>
        </div>
        <p className="mt-4 text-[10px] font-black uppercase tracking-widest text-white/45">Today so far</p>
        <ol className="mt-2 space-y-1.5 text-xs">
          {[["👑", "Tunde A.", "5 G · 3 A", "King"], ["⚽", "Kwame M.", "6 goals", "Boot"], ["🧤", "Seyi B.", "3 clean sheets", "Glove"]].map(([i, n, l, a]) => (
            <li key={n} className="flex items-center justify-between rounded-xl bg-white/[.04] px-3 py-2"><span>{i} <b>{n}</b> <span className="text-white/50">{l}</span></span><span className="text-[10px] font-black uppercase text-[#BFFE00]">{a}</span></li>
          ))}
        </ol>
        <div className="mt-3 rounded-xl bg-[#25D366] py-2 text-center text-xs font-black text-black">Share today's awards to WhatsApp</div>
      </div>
    </div>
  );
}

const STEPS = [
  ["Start your group", "Name it, set the pitch, day and format. Share one link on your WhatsApp group."],
  ["Players tap \"I'm in\"", "Everyone marks who is playing today. No app download, just the link."],
  ["Pick teams, play, tap goals", "Fresh teams every game or your permanent teams. Short games back to back, no half-time. Tap scorer and assist in a second."],
  ["Awards before you leave", "SKOR crowns the King of the Pitch, Golden Boot and more, and makes cards ready for WhatsApp Status."],
];
const AWARDS = [["👑", "King of the Pitch", "Best all-round player of the day"], ["⚽", "Golden Boot", "Most goals"], ["🎯", "Playmaker", "Most assists"], ["🧤", "Golden Glove", "Most clean sheets"],
  ["⭐", "MVP", "Most game-winning performances"], ["🔥", "Winning Machine", "Best win rate"], ["🛡️", "Best Defence", "Fewest goals conceded"], ["🏆", "Team of the Day", "Most wins"], ["📈", "Longest Streak", "Most wins in a row"]];
const LEVELS = [
  { key: "open", name: "Ballers", price: "Free", who: "Every Sunday crew, office five-a-side, estate and campus games.", cta: "Start your group",
    points: ["Unlimited players, games and days", "Fresh or permanent teams", "Live goal, assist and save recording", "Daily, monthly and all-time rankings", "Awards and share cards for WhatsApp", "Every player keeps their record"] },
  { key: "stars", name: "Ballers Stars", price: "By application", who: "Celebrity, influencer, artiste and media games, charity matches and fan days.", cta: "Apply for Stars",
    points: ["Verified Stars badge", "Featured on SKOR Ballers", "Public live score page fans can follow", "Shareable cards your fans repost", "Sponsor branding on request", "SKOR team support on match day"] },
  { key: "elite", name: "Ballers Elite", price: "By application", who: "Ex-professionals, executives, private member groups and premium turfs.", cta: "Apply for Elite",
    points: ["Verified Elite badge", "Private and invite-only", "Member approvals and roles", "Season rankings and recaps", "Permanent teams and history", "Dedicated SKOR support"] },
];
const FAQ = [
  ["Is SKOR Ballers free?", "Yes. Any group can create a Ballers group and record unlimited games for free. Stars and Elite are verified levels for celebrity and elite groups; apply and the SKOR team will set you up."],
  ["Do my players need to download an app?", "No. Players open the group link in their browser, mark that they are playing, and see the scores, rankings and awards. Signing in lets them keep their record on their SKOR profile."],
  ["We pick new teams every game. Does that work?", "Yes. Teams can be picked fresh for every game, kept permanent, or both. Each player's goals, assists, saves and wins follow them whatever side they play on."],
  ["How is the King of the Pitch chosen?", "From the recorded games: goals, assists, saves, clean sheets, cards and results, with a minimum number of games played, so it is never just one lucky game."],
  ["Who can record the games?", "The group owner, admins and scorekeepers they choose. Every change is logged, and finished games can only be corrected by the group's admins."],
  ["How do we become Stars or Elite?", "Create your group, then apply. SKOR checks who the group is for and adds the verified badge and the level's features."],
];

/** /ballers: SKOR Ballers landing page and group directory. */
export default function BallersHome() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("all");
  const [creating, setCreating] = useState(false);
  const { data: mine = [] } = useQuery({ queryKey: ["street-sets", "mine", user?.id], queryFn: () => listSets(true), enabled: !!user?.id });
  const { data: all = [], isLoading } = useQuery({ queryKey: ["street-sets", "public", search], queryFn: () => listSets(false, search.trim() || null), staleTime: 60000 });
  const { data: stats } = useQuery({ queryKey: ["ballers-stats"], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_ballers_stats"); return error ? null : data; } });
  usePageMeta({
    title: "SKOR Ballers | Your weekly football, recorded",
    description: "Pick teams, record every goal and crown the King of the Pitch. SKOR Ballers is free for every Sunday crew, with verified Stars and Elite levels for celebrity and elite games.",
    canonical: "/ballers",
    structuredData: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  });
  const start = () => (user ? setCreating(true) : goLogin());
  const discover = useMemo(() => all.filter((s) => !mine.some((m) => m.id === s.id)).filter((s) => level === "all" || s.tier === level), [all, mine, level]);
  const showStats = stats && Number(stats.games) > 0;
  return (
    <div className="min-h-screen bg-[#070B08] pb-24 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-48 right-[-10%] h-[520px] w-[720px] rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.18),transparent)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-[1.15fr_1fr] md:py-20">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#D9FF74]">{BALLERS}</p>
            <h1 className="mt-3 font-heading text-6xl uppercase leading-[.88] sm:text-8xl">Every game<br /><span className="text-[#BFFE00]">counts.</span></h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-white/70">You play every week. Now the week remembers. Pick teams in seconds, tap every goal, and crown the King of the Pitch before you leave. From the Sunday street crew to celebrity charity matches and elite executive groups.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={start} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#BFFE00] px-5 font-black text-black"><Plus className="h-4 w-4" />Start your group, free</button>
              <a href="#find" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/20 px-5 font-bold">Find a game <ArrowRight className="h-4 w-4" /></a>
            </div>
            <div className="mt-6 flex flex-wrap gap-2 text-xs">{Object.entries(TIERS).map(([k, t]) => <a key={k} href="#levels" className={`rounded-full px-3 py-1.5 font-black ${t.cls}`}>{t.name}</a>)}</div>
          </div>
          <PhonePreview />
        </div>
      </section>

      {showStats && (
        <section className="border-b border-white/10 bg-white/[.02]">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-4 py-6 sm:grid-cols-4">{[["groups", "Groups"], ["players", "Players"], ["games", "Games recorded"], ["goals", "Goals"]].map(([k, l]) => <div key={k}><p className="font-heading text-4xl text-[#BFFE00]">{Number(stats[k] || 0).toLocaleString()}</p><p className="text-xs uppercase tracking-widest text-white/50">{l}</p></div>)}</div>
        </section>
      )}

      {/* Story */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#D9FF74]">Why Ballers</p>
        <h2 className="mt-2 max-w-3xl font-heading text-4xl uppercase leading-none sm:text-6xl">The best game of your week deserves a scoreboard.</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[["Who is really the best?", "Every Sunday the argument starts again. Now there is a table: goals, assists, wins and clean sheets for every player, today, this month and all time."],
            ["No more \"it was 3-2\".", "Every game has a live score, scorers and a final result. Back-to-back games, any number of teams, nobody forgets."],
            ["Your goals travel with you.", "Every player keeps a record on SKOR, and gets cards to post. The Sunday hero finally has the proof."]].map(([t, d]) => (
            <div key={t} className="rounded-3xl border border-white/10 bg-white/[.03] p-6"><h3 className="font-heading text-2xl uppercase">{t}</h3><p className="mt-2 text-sm leading-6 text-white/65">{d}</p></div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-white/10 bg-white/[.02]">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-heading text-4xl uppercase sm:text-5xl">How it works</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-4">{STEPS.map(([t, d], i) => <li key={t} className="rounded-3xl border border-white/10 bg-[#0D1310] p-5"><p className="font-heading text-5xl text-[#BFFE00]">0{i + 1}</p><p className="mt-2 font-black">{t}</p><p className="mt-2 text-sm leading-6 text-white/60">{d}</p></li>)}</ol>
          <div className="mt-8 rounded-3xl border border-white/10 bg-[#0D1310] p-5">
            <p className="text-[11px] font-black uppercase tracking-widest text-white/45">A Sunday on SKOR Ballers (example)</p>
            <div className="mt-3 grid gap-3 text-sm sm:grid-cols-4">{[["7:00", "18 players tap \"I'm in\""], ["7:10", "Teams picked, Game 1 starts"], ["7:15–9:30", "14 games, 41 goals recorded"], ["9:35", "King of the Pitch crowned, cards on WhatsApp"]].map(([t, d]) => <div key={t} className="border-l-2 border-[#BFFE00] pl-3"><p className="font-heading text-2xl text-[#BFFE00]">{t}</p><p className="text-white/70">{d}</p></div>)}</div>
          </div>
        </div>
      </section>

      {/* Awards */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="font-heading text-4xl uppercase sm:text-5xl">Awards every day</h2>
        <p className="mt-2 max-w-2xl text-white/60">Calculated from the games you record, for the day, the month and all time.</p>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">{AWARDS.map(([i, t, d]) => <div key={t} className="rounded-2xl border border-white/10 bg-[#0D1310] p-4"><span className="text-2xl" aria-hidden>{i}</span><p className="mt-2 font-black">{t}</p><p className="text-xs text-white/55">{d}</p></div>)}</div>
      </section>

      {/* Levels */}
      <section id="levels" className="border-y border-white/10 bg-white/[.02]">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#D9FF74]">One name, three levels</p>
          <h2 className="mt-2 font-heading text-4xl uppercase sm:text-5xl">From the street to the stars.</h2>
          <div className="mt-8 grid gap-4 lg:grid-cols-3">
            {LEVELS.map((l) => (
              <article key={l.key} className={`flex flex-col rounded-3xl border p-6 ${l.key === "elite" ? "border-[#BFFE00]/50 bg-[#BFFE00]/[.05]" : l.key === "stars" ? "border-amber-300/40 bg-amber-300/[.04]" : "border-white/10 bg-[#0D1310]"}`}>
                <TierBadge tier={l.key === "open" ? null : l.key} className="self-start" />
                <h3 className="mt-3 font-heading text-4xl uppercase">{l.name}</h3>
                <p className="text-sm font-black text-[#BFFE00]">{l.price}</p>
                <p className="mt-2 text-sm leading-6 text-white/65">{l.who}</p>
                <ul className="mt-4 flex-1 space-y-2">{l.points.map((p) => <li key={p} className="flex gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#BFFE00]" />{p}</li>)}</ul>
                {l.key === "open"
                  ? <button type="button" onClick={start} className="mt-6 min-h-12 rounded-2xl bg-[#BFFE00] font-black text-black">{l.cta}</button>
                  : <Link to={`/contact?subject=${encodeURIComponent(l.name)}`} className={`mt-6 inline-flex min-h-12 items-center justify-center rounded-2xl font-black ${l.key === "elite" ? "bg-[#BFFE00] text-black" : "bg-amber-300 text-black"}`}>{l.cta}</Link>}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Directory */}
      <section id="find" className="mx-auto max-w-3xl px-4 py-14">
        {mine.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-3 font-heading text-3xl uppercase">Your groups</h2>
            <div className="space-y-2">{mine.map((s) => <GroupCard key={s.id} s={s} />)}</div>
          </div>
        )}
        <h2 className="font-heading text-3xl uppercase">Find a game</h2>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{[["all", "All"], ["stars", "Stars"], ["elite", "Elite"], ["open", "Ballers"]].map(([k, l]) => <button key={k} type="button" onClick={() => setLevel(k)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${level === k ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 text-white/70"}`}>{l}</button>)}</div>
        <label className="my-3 flex items-center gap-2 rounded-xl border border-white/10 bg-[#0D1310] px-3"><Search className="h-4 w-4 text-white/40" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or area" className="min-h-11 flex-1 bg-transparent text-sm outline-none" /></label>
        {isLoading ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-[#BFFE00]" /> : discover.length === 0
          ? <div className="rounded-2xl border border-white/10 p-6 text-center text-sm text-white/60"><p>No public groups {level !== "all" ? `at this level ` : ""}{search ? "for that search " : ""}yet.</p><button type="button" onClick={start} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#BFFE00] px-4 font-black text-black"><Plus className="h-4 w-4" />Start the first one</button></div>
          : <div className="space-y-2">{discover.map((s) => <GroupCard key={s.id} s={s} />)}</div>}
      </section>

      {/* FAQ */}
      <section className="border-t border-white/10 bg-white/[.02]">
        <div className="mx-auto max-w-3xl px-4 py-14">
          <h2 className="font-heading text-3xl uppercase">Questions</h2>
          <div className="mt-5 space-y-3">{FAQ.map(([q, a]) => <details key={q} className="rounded-2xl border border-white/10 bg-[#0D1310] p-4"><summary className="cursor-pointer font-bold">{q}</summary><p className="mt-2 text-sm leading-7 text-white/65">{a}</p></details>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 text-center">
        <h2 className="font-heading text-5xl uppercase leading-none sm:text-7xl">This Sunday, <span className="text-[#BFFE00]">it counts.</span></h2>
        <button type="button" onClick={start} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#BFFE00] px-6 font-black text-black"><Plus className="h-4 w-4" />Start your group, free</button>
        <p className="mt-4 flex items-center justify-center gap-1 text-[11px] text-white/35"><MapPin className="h-3 w-3" />Street football, Sunday sets, office five-a-side, celebrity and elite games</p>
      </section>
      {creating && <CreateGroupSheet onClose={() => setCreating(false)} />}
    </div>
  );
}
