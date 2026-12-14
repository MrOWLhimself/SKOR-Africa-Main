import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock3, Eye, Newspaper, Radio, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import TeamCrest from "@/components/team/TeamCrest";
import { altOf, authorName, hrefOf, imageOf, isBreaking, isLive, isMatchReport, publishedAt, readingTime, sectionOf, sectionSlug, showViews, timeAgo } from "@/lib/newsroom";

const LIVE = ["Live", "live", "In Progress", "in_progress", "Ongoing", "ongoing", "Half Time", "half time", "Halftime"];
const lagosDay = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(Date.now() + offset * 86400000));
const isLiveStatus = (s) => LIVE.includes(String(s || ""));
const isDone = (s) => ["completed", "finished", "ft", "full time", "ended"].includes(String(s || "").toLowerCase());

export function SectionTag({ post, className = "" }) {
  const s = sectionOf(post);
  return <Link to={`/newsroom/${sectionSlug(s)}`} onClick={(e) => e.stopPropagation()} className={`text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00] hover:underline ${className}`}>{s}</Link>;
}

export function Flags({ post }) {
  return <>
    {isBreaking(post) && <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-white"><Zap size={10} /> Breaking</span>}
    {isLive(post) && <span className="inline-flex items-center gap-1 rounded bg-red-600/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-red-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> Live</span>}
  </>;
}

export function StoryMeta({ post, light = false }) {
  const tone = light ? "text-white/60" : "text-white/40";
  return <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] ${tone}`}>
    <span className="font-semibold text-white/70">{authorName(post)}</span><span aria-hidden>·</span>
    <time dateTime={publishedAt(post)}>{timeAgo(publishedAt(post))}</time><span aria-hidden>·</span>
    <span className="inline-flex items-center gap-1"><Clock3 size={11} />{readingTime(post)} min</span>
    {showViews(post) && <><span aria-hidden>·</span><span className="inline-flex items-center gap-1"><Eye size={11} />{Number(post.view_count).toLocaleString()}</span></>}
  </div>;
}

// Match reports get a scoreline graphic built from the fixture instead of a stretched competition logo.
export function ScoreArt({ post, match, competition, size = "md" }) {
  const big = size === "lg";
  const crest = big ? 72 : size === "sm" ? 34 : 52;
  const logo = imageOf(post) || competition?.logo_url;
  if (!match) {
    return <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_30%_20%,#1d2a10,transparent_60%),linear-gradient(135deg,#10161c,#0a0e12)]">
      {logo ? <img src={logo} alt={altOf(post)} loading="lazy" className="h-2/3 max-h-40 w-2/3 object-contain opacity-90" /> : <Newspaper className="text-white/15" size={44} />}
    </div>;
  }
  const done = isDone(match.status);
  const pens = match.home_penalty_score != null && match.away_penalty_score != null;
  return <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.16),transparent_55%),linear-gradient(160deg,#121a12,#0a0d10_70%)] px-4 py-5">
    <div className="pointer-events-none absolute inset-0 opacity-[.07] [background:repeating-linear-gradient(90deg,#fff_0_1px,transparent_1px_64px)]" />
    {logo && <img src={logo} alt="" aria-hidden loading="lazy" className="pointer-events-none absolute -right-6 -bottom-6 h-32 w-32 object-contain opacity-[.08]" />}
    <p className="relative mb-3 line-clamp-1 max-w-full text-center text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">{competition?.name || match.round_name || "Match report"}</p>
    <div className="relative grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-center gap-3">
      <div className="flex min-w-0 flex-col items-center gap-2 text-center"><TeamCrest id={match.home_team_id} name={match.home_team_name} size={crest} rounded="rounded-xl" /><span className={`line-clamp-2 font-black leading-tight text-white ${big ? "text-base" : "text-xs"}`}>{match.home_team_name}</span></div>
      <div className="text-center">
        <div className={`font-black tabular-nums tracking-tight text-white ${big ? "text-6xl" : size === "sm" ? "text-2xl" : "text-4xl"}`}>{match.home_score ?? "–"}<span className="mx-1 text-white/30">-</span>{match.away_score ?? "–"}</div>
        {pens && <div className="text-[10px] font-bold text-white/50">({match.home_penalty_score}-{match.away_penalty_score} pens)</div>}
        <div className="mt-1 inline-block rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-white/70">{done ? "Full time" : match.status}</div>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-2 text-center"><TeamCrest id={match.away_team_id} name={match.away_team_name} size={crest} rounded="rounded-xl" /><span className={`line-clamp-2 font-black leading-tight text-white ${big ? "text-base" : "text-xs"}`}>{match.away_team_name}</span></div>
    </div>
  </div>;
}

export function StoryImage({ post, match, competition, className = "", size = "md", eager = false }) {
  if (isMatchReport(post)) return <div className={`overflow-hidden bg-[#10151b] ${className}`}><ScoreArt post={post} match={match} competition={competition} size={size} /></div>;
  const image = imageOf(post);
  return <div className={`overflow-hidden bg-[#151A20] ${className}`}>
    {image ? <img src={image} alt={altOf(post)} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
      : <div className="flex h-full w-full items-center justify-center text-white/15"><Newspaper size={48} /></div>}
  </div>;
}

export function StoryCard({ post, match, competition, variant = "card" }) {
  if (variant === "row") {
    return <Link to={hrefOf(post)} className="group grid grid-cols-[112px_1fr] gap-3 rounded-2xl p-2 transition-colors hover:bg-white/[.03] sm:grid-cols-[150px_1fr]">
      <StoryImage post={post} match={match} competition={competition} size="sm" className="aspect-[4/3] rounded-xl" />
      <div className="min-w-0 py-1"><div className="flex items-center gap-2"><SectionTag post={post} /><Flags post={post} /></div><h3 className="mt-1.5 line-clamp-3 font-black leading-snug text-white group-hover:text-[#BFFE00]">{post.title}</h3><div className="mt-2"><StoryMeta post={post} /></div></div>
    </Link>;
  }
  return <Link to={hrefOf(post)} className="group flex flex-col overflow-hidden rounded-2xl border border-white/[.08] bg-white/[.02] transition-all hover:-translate-y-0.5 hover:border-[#BFFE00]/30 hover:bg-white/[.035]">
    <StoryImage post={post} match={match} competition={competition} className="aspect-[16/9]" />
    <div className="flex flex-1 flex-col p-5"><div className="flex items-center gap-2"><SectionTag post={post} /><Flags post={post} /></div>
      <h3 className="mt-2 text-lg font-black leading-tight text-white group-hover:text-[#BFFE00] sm:text-xl">{post.title}</h3>
      {(post.excerpt || post.subtitle) && <p className="mt-2 line-clamp-2 text-sm text-white/45">{post.excerpt || post.subtitle}</p>}
      <div className="mt-auto pt-4"><StoryMeta post={post} /></div></div>
  </Link>;
}

export function LiveScoresStrip() {
  const { data: matches = [], isLoading } = useQuery({
    queryKey: ["newsroom-live-strip"], refetchInterval: 30000, staleTime: 20000,
    queryFn: async () => {
      const fields = "id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,match_minute";
      const [live, today, recent] = await Promise.all([
        supabase.from("matches").select(fields).in("status", LIVE).limit(20),
        supabase.from("matches").select(fields).eq("match_date", lagosDay(0)).order("match_time").limit(30),
        supabase.from("matches").select(fields).in("status", ["Completed", "completed"]).lte("match_date", lagosDay(0)).gte("match_date", lagosDay(-3)).order("match_date", { ascending: false }).order("match_time", { ascending: false }).limit(16),
      ]);
      const seen = new Set(); const out = [];
      for (const m of [...(live.data || []), ...(today.data || []), ...(recent.data || [])]) if (!seen.has(m.id) && m.home_team_name && m.away_team_name) { seen.add(m.id); out.push(m); }
      return out.slice(0, 24);
    },
  });
  // The bar keeps its height while scores load (or when there are none) so the page below never jumps.
  if (!matches.length) return <div className="min-h-[86px] border-b border-white/10 bg-[#06090c]">
    <div className="mx-auto flex min-h-[86px] max-w-7xl items-center gap-3 px-4 text-[11px] font-black uppercase tracking-widest">
      <Radio size={14} className="text-[#BFFE00]" />
      {isLoading ? <span className="text-white/30">Loading scores</span> : <Link to="/match-centre" className="text-[#BFFE00] hover:underline">Fixtures and results in the Match Centre</Link>}
    </div>
  </div>;
  const anyLive = matches.some((m) => isLiveStatus(m.status));
  return <div className="min-h-[86px] border-b border-white/10 bg-[#06090c]">
    <div className="mx-auto flex max-w-7xl items-stretch">
      <Link to="/match-centre" className="flex shrink-0 items-center gap-2 border-r border-white/10 px-4 text-[11px] font-black uppercase tracking-widest text-[#BFFE00]">
        {anyLive ? <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> : <Radio size={14} />}{anyLive ? "Live" : "Scores"}
      </Link>
      <div className="flex min-w-0 flex-1 gap-px overflow-x-auto [scrollbar-width:none]">
        {matches.map((m) => {
          const live = isLiveStatus(m.status), done = isDone(m.status);
          return <Link key={m.id} to={`/matches/${encodeURIComponent(m.id)}`} className="min-w-[190px] shrink-0 px-4 py-2.5 hover:bg-white/[.04]">
            <div className="mb-1 text-[9px] font-black uppercase tracking-widest">{live ? <span className="text-red-400">{m.match_minute ? `${m.match_minute}′` : "Live"}</span> : done ? <span className="text-white/35">FT · {m.match_date?.slice(5).split("-").reverse().join("/")}</span> : <span className="text-white/35">{String(m.match_time || "").slice(0, 5) || "Today"}</span>}</div>
            {[["home", m.home_team_id, m.home_team_name, m.home_score], ["away", m.away_team_id, m.away_team_name, m.away_score]].map(([k, id, name, sc]) => <div key={k} className="flex items-center gap-2 text-xs leading-6"><TeamCrest id={id} name={name} size={16} rounded="rounded" /><span className="min-w-0 flex-1 truncate font-semibold text-white/85">{name}</span><span className="font-black tabular-nums text-white">{live || done ? sc ?? 0 : ""}</span></div>)}
          </Link>;
        })}
      </div>
    </div>
  </div>;
}

export function BreakingBar({ posts = [] }) {
  const items = posts.filter((p) => isBreaking(p)).slice(0, 3);
  if (!items.length) return null;
  return <div className="bg-red-700 text-white">
    <div className="mx-auto flex max-w-7xl items-center gap-3 overflow-hidden px-4 py-2 sm:px-6">
      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-red-700"><Zap size={11} /> Breaking</span>
      <div className="flex min-w-0 gap-6 overflow-x-auto [scrollbar-width:none]">{items.map((p) => <Link key={p.id} to={hrefOf(p)} className="shrink-0 truncate text-sm font-bold hover:underline">{p.title}</Link>)}</div>
    </div>
  </div>;
}
