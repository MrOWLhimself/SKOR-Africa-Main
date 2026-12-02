import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ChevronRight, Flame, Newspaper, PenLine, Radio, Search, Trophy } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { supabase } from "@/lib/supabase";
import YouTubeMediaRail from "@/components/newsroom/YouTubeMediaRail";
import Footer from "@/components/layout/Footer";
import { BreakingBar, Flags, LiveScoresStrip, SectionTag, StoryCard, StoryImage, StoryMeta } from "@/components/newsroom/NewsroomUI";
import { HOUSE_AUTHOR, PUBLISHER_LOGO, SITE, SECTIONS, fetchCompetitions, fetchMatchesById, fetchStories, hrefOf, isMatchReport, sectionFromSlug, sectionOf, sectionSlug, showViews, fmtDate } from "@/lib/newsroom";

const PAGE = 18;

function useNewsroomData(filter) {
  const stories = useQuery({ queryKey: ["newsroom-stories", filter], queryFn: () => fetchStories(filter), staleTime: 60000 });
  const posts = useMemo(() => stories.data || [], [stories.data]);
  const matchIds = useMemo(() => posts.filter(isMatchReport).map((p) => p.match_id).filter(Boolean).slice(0, 120), [posts]);
  const compIds = useMemo(() => [...new Set(posts.map((p) => p.competition_id).filter(Boolean))], [posts]);
  const { data: matches = {} } = useQuery({ queryKey: ["newsroom-matches", matchIds.join(",")], enabled: matchIds.length > 0, staleTime: 120000, queryFn: () => fetchMatchesById(matchIds) });
  const { data: comps = {} } = useQuery({ queryKey: ["newsroom-comps", compIds.join(",")], enabled: compIds.length > 0, staleTime: 600000, queryFn: () => fetchCompetitions(compIds) });
  return { posts, matches, comps, loading: stories.isLoading };
}

function SectionNav({ posts, active }) {
  const counts = useMemo(() => { const m = {}; for (const p of posts) { const s = sectionOf(p); m[s] = (m[s] || 0) + 1; } return m; }, [posts]);
  const list = SECTIONS.filter((s) => counts[s] || s === active);
  return <nav aria-label="Newsroom sections" className="sticky top-0 z-30 border-b border-white/10 bg-[#080B0F]/95 backdrop-blur">
    <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6">
      <Link to="/newsroom" className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-black uppercase tracking-wider ${!active ? "bg-[#BFFE00] text-black" : "text-white/55 hover:text-white"}`}>Latest</Link>
      {list.map((s) => <Link key={s} to={`/newsroom/${sectionSlug(s)}`} className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-black uppercase tracking-wider ${active === s ? "bg-[#BFFE00] text-black" : "text-white/55 hover:text-white"}`}>{s}</Link>)}
    </div>
  </nav>;
}

function Masthead({ kicker, title, intro, logo, crumbs = [] }) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
  return <header className="border-b border-white/10 bg-[linear-gradient(180deg,#0d1218,#080B0F)]">
    <div className="mx-auto max-w-7xl px-4 pb-6 pt-7 sm:px-6">
      {crumbs.length > 0 && <ol className="mb-4 flex flex-wrap items-center gap-1 text-[11px] font-semibold text-white/40">{crumbs.map((c, i) => <li key={c.href || c.label} className="flex items-center gap-1">{i > 0 && <ChevronRight size={12} />}{c.href ? <Link to={c.href} className="hover:text-white">{c.label}</Link> : <span className="text-white/70">{c.label}</span>}</li>)}</ol>}
      <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div className="flex items-center gap-4">
          {logo && <img src={logo} alt="" className="h-16 w-16 shrink-0 rounded-2xl bg-white/5 object-contain p-2 sm:h-20 sm:w-20" />}
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.22em] text-[#BFFE00]">{kicker || today}</p>
            <h1 className="mt-1.5 text-4xl font-black leading-none tracking-tight text-white sm:text-6xl">{title}</h1>
            {intro && <p className="mt-3 max-w-2xl text-sm text-white/50 sm:text-base">{intro}</p>}
          </div>
        </div>
        <div className="flex gap-2"><Link to="/match-centre" className="inline-flex items-center gap-2 rounded-xl bg-[#BFFE00] px-4 py-3 text-sm font-black text-black"><Radio size={16} /> Live scores</Link><Link to="/competitions" className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm font-bold text-white"><Trophy size={16} /> Competitions</Link></div>
      </div>
    </div>
  </header>;
}

function Lead({ post, matches, comps }) {
  if (!post) return null;
  const report = isMatchReport(post);
  return <Link to={hrefOf(post)} className="group relative block min-h-[420px] overflow-hidden rounded-3xl border border-white/10 bg-[#11161c] lg:min-h-[500px]">
    <StoryImage post={post} match={matches[post.match_id]} competition={comps[post.competition_id]} size="lg" eager className={report ? "h-72 sm:h-80" : "absolute inset-0"} />
    {!report && <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />}
    <div className={`${report ? "relative" : "absolute inset-x-0 bottom-0"} p-6 sm:p-8`}>
      <div className="flex flex-wrap items-center gap-2"><span className="rounded bg-[#BFFE00] px-2 py-1 text-[10px] font-black uppercase tracking-widest text-black">Lead story</span><Flags post={post} /><SectionTag post={post} /></div>
      <h2 className="mt-3 max-w-3xl text-3xl font-black leading-[1.03] text-white sm:text-5xl">{post.title}</h2>
      {(post.excerpt || post.subtitle) && <p className="mt-3 line-clamp-2 max-w-2xl text-white/60">{post.excerpt || post.subtitle}</p>}
      <div className="mt-4"><StoryMeta post={post} light /></div>
    </div>
  </Link>;
}

function ResultsRail({ posts, matches, comps }) {
  const reports = posts.filter((p) => isMatchReport(p) && matches[p.match_id]).slice(0, 12);
  if (reports.length < 3) return null;
  return <section aria-labelledby="results-rail">
    <div className="mb-4 flex items-end justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Final whistle</p><h2 id="results-rail" className="text-2xl font-black text-white">Latest match reports</h2></div><Link to="/newsroom/match-reports" className="inline-flex items-center gap-1 text-xs font-bold text-white/60 hover:text-[#BFFE00]">All reports <ArrowRight size={14} /></Link></div>
    <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
      {reports.map((p) => <Link key={p.id} to={hrefOf(p)} className="group w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/[.08] bg-white/[.02] hover:border-[#BFFE00]/30">
        <StoryImage post={p} match={matches[p.match_id]} competition={comps[p.competition_id]} size="sm" className="h-40" />
        <div className="p-4"><h3 className="line-clamp-2 text-sm font-black leading-snug text-white group-hover:text-[#BFFE00]">{p.title}</h3><div className="mt-2"><StoryMeta post={p} /></div></div>
      </Link>)}
    </div>
  </section>;
}

function SectionBlock({ section, posts, matches, comps }) {
  if (posts.length < 3) return null;
  const [first, ...rest] = posts;
  return <section aria-labelledby={`sec-${sectionSlug(section)}`} className="border-t border-white/10 pt-8">
    <div className="mb-5 flex items-end justify-between"><h2 id={`sec-${sectionSlug(section)}`} className="text-2xl font-black text-white">{section}</h2><Link to={`/newsroom/${sectionSlug(section)}`} className="inline-flex items-center gap-1 text-xs font-bold text-white/60 hover:text-[#BFFE00]">More {section} <ArrowRight size={14} /></Link></div>
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <StoryCard post={first} match={matches[first.match_id]} competition={comps[first.competition_id]} />
      <div className="space-y-1">{rest.slice(0, 4).map((p) => <StoryCard key={p.id} variant="row" post={p} match={matches[p.match_id]} competition={comps[p.competition_id]} />)}</div>
    </div>
  </section>;
}

function Sidebar({ posts, comps, hubs }) {
  const trending = [...posts].filter((p) => p.is_trending || showViews(p)).sort((a, b) => Number(b.view_count || 0) - Number(a.view_count || 0)).slice(0, 6);
  const list = trending.length >= 3 ? trending : posts.slice(0, 6);
  return <aside className="space-y-5">
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0F141A]">
      <div className="flex items-center gap-2 border-b border-white/10 p-4"><Flame size={16} className="text-orange-400" /><h3 className="font-black text-white">{trending.length >= 3 ? "Most read" : "Top stories"}</h3></div>
      <ol className="divide-y divide-white/[.06]">{list.map((p, i) => <li key={p.id}><Link to={hrefOf(p)} className="grid grid-cols-[34px_1fr] gap-3 p-4 hover:bg-white/[.025]"><span className="text-2xl font-black text-white/15">{String(i + 1).padStart(2, "0")}</span><div><SectionTag post={p} /><p className="mt-1 font-bold leading-snug text-white">{p.title}</p></div></Link></li>)}</ol>
    </div>
    {hubs.length > 0 && <div className="rounded-2xl border border-white/10 bg-[#0F141A] p-4">
      <h3 className="mb-3 flex items-center gap-2 font-black text-white"><Trophy size={16} className="text-[#BFFE00]" /> Competition news</h3>
      <div className="space-y-1">{hubs.map(([id, n]) => { const c = comps[id]; if (!c) return null; return <Link key={id} to={`/newsroom/competition/${encodeURIComponent(c.slug || c.id)}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/[.04]">{c.logo_url ? <img src={c.logo_url} alt="" loading="lazy" className="h-9 w-9 rounded-lg bg-white/5 object-contain p-1" /> : <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5"><Trophy size={14} className="text-white/40" /></span>}<span className="min-w-0 flex-1 truncate text-sm font-bold text-white/85">{c.name}</span><span className="text-[11px] font-bold text-white/35">{n}</span></Link>; })}</div>
    </div>}
    <div className="rounded-2xl border border-[#BFFE00]/20 bg-[#BFFE00]/5 p-5"><p className="text-xs font-black tracking-wider text-[#BFFE00]">SKOR ORIGINALS</p><h3 className="mt-2 text-2xl font-black text-white">Data behind every story.</h3><p className="mt-2 text-sm text-white/50">Match reports are written from the official SKOR match record: scorers, cards, tables and form, the moment the result is confirmed.</p><Link to="/match-centre" className="mt-4 inline-flex items-center gap-1 text-sm font-black text-[#BFFE00]">Open the Live Centre <ArrowRight size={14} /></Link></div>
  </aside>;
}

function LatestGrid({ posts, matches, comps, title = "Latest from SKOR", searchable = true, initialQuery = "" }) {
  const [q, setQ] = useState(initialQuery);
  const [shown, setShown] = useState(PAGE);
  const needle = q.trim().toLowerCase();
  const list = needle ? posts.filter((p) => `${p.title} ${p.excerpt || ""} ${(p.tags || []).join(" ")}`.toLowerCase().includes(needle)) : posts;
  return <div>
    <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Latest</p><h2 className="text-2xl font-black text-white sm:text-3xl">{title}</h2></div>
      {searchable && <label className="relative"><span className="sr-only">Search the newsroom</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Search stories" className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-9 pr-4 text-sm text-white outline-none focus:border-[#BFFE00]/50 sm:w-64" /></label>}
    </div>
    <div className="grid gap-5 md:grid-cols-2">{list.slice(0, shown).map((p) => <StoryCard key={p.id} post={p} match={matches[p.match_id]} competition={comps[p.competition_id]} />)}</div>
    {!list.length && <div className="rounded-2xl border border-white/10 p-10 text-center text-white/40">No stories match that search yet.</div>}
    {list.length > shown && <div className="mt-6 text-center"><button onClick={() => setShown((n) => n + PAGE)} className="rounded-xl border border-white/15 px-6 py-3 text-sm font-black text-white hover:border-[#BFFE00]/50 hover:text-[#BFFE00]">Load more stories</button></div>}
  </div>;
}

function collectionSchema({ name, url, description, posts, crumbs }) {
  return { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${url}#page`, name, url, description, isPartOf: { "@type": "WebSite", name: "SKOR Africa", url: SITE }, publisher: { "@type": "Organization", name: "SKOR Africa", url: SITE, logo: { "@type": "ImageObject", url: PUBLISHER_LOGO } },
      mainEntity: { "@type": "ItemList", itemListElement: posts.slice(0, 20).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${hrefOf(p)}`, name: p.title })) } },
    { "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${SITE}${c.href || new URL(url).pathname}` })) },
  ] };
}

export default function Newsroom() {
  const { section: sectionParam, hub, author: authorParam } = useParams();
  const [params] = useSearchParams();
  const section = sectionParam ? sectionFromSlug(sectionParam) : null;

  const { data: competition } = useQuery({ queryKey: ["newsroom-hub", hub], enabled: !!hub, queryFn: async () => { const { data } = await supabase.from("competitions").select("id,name,slug,logo_url,description").or(`slug.eq.${hub},id.eq.${hub}`).limit(1).maybeSingle(); return data || null; } });
  const { data: author } = useQuery({ queryKey: ["newsroom-author", authorParam], enabled: !!authorParam, queryFn: async () => { const { data } = await supabase.from("newsroom_authors").select("*").eq("slug", authorParam).maybeSingle(); return data || (authorParam === HOUSE_AUTHOR.slug ? HOUSE_AUTHOR : null); } });

  const mode = hub ? "competition" : authorParam ? "author" : sectionParam ? "section" : "home";
  const filter = mode === "section" ? { section } : mode === "competition" ? { competitionId: competition?.id } : mode === "author" ? { authorSlug: authorParam } : {};
  const waiting = (mode === "competition" && !competition?.id) || (mode === "section" && !section);
  const { posts: loaded, matches, comps, loading } = useNewsroomData(waiting ? { section: "__none__" } : filter);
  const posts = waiting ? [] : loaded;

  const path = mode === "home" ? "/newsroom" : mode === "section" ? `/newsroom/${sectionParam}` : mode === "competition" ? `/newsroom/competition/${hub}` : `/newsroom/author/${authorParam}`;
  const title = mode === "home" ? "SKOR Newsroom" : mode === "section" ? (section || "Section") : mode === "competition" ? `${competition?.name || "Competition"} news` : (author?.display_name || "Author");
  const intro = mode === "home" ? "African sports news, match reports from official SKOR records, campus and grassroots stories, features and interviews."
    : mode === "section" ? `The latest ${section || ""} stories from the SKOR Africa Newsroom.`
    : mode === "competition" ? `Match reports, results and stories from ${competition?.name || "this competition"}.`
    : (author?.bio || `${author?.display_name || "This author"} writes for the SKOR Africa Newsroom.`);
  const crumbs = mode === "home" ? [{ label: "Home", href: "/" }, { label: "Newsroom", href: "/newsroom" }] : [{ label: "Home", href: "/" }, { label: "Newsroom", href: "/newsroom" }, { label: title, href: path }];
  const notFound = (mode === "section" && !section) || (mode === "competition" && competition === null) || (mode === "author" && author === null);

  usePageMeta({
    title: mode === "home" ? "SKOR Newsroom: African Sports News, Match Reports & Campus Sport" : `${title} | SKOR Newsroom`,
    description: intro.slice(0, 300), url: `${SITE}${path}`, robots: notFound ? "noindex,follow" : undefined,
    structuredData: posts.length ? collectionSchema({ name: title, url: `${SITE}${path}`, description: intro, posts, crumbs }) : undefined,
  });

  const hubs = useMemo(() => { const m = {}; for (const p of posts) if (p.competition_id) m[p.competition_id] = (m[p.competition_id] || 0) + 1; return Object.entries(m).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8); }, [posts]);
  const lead = useMemo(() => posts.filter((p) => p.is_featured).sort((a, b) => (a.featured_rank ?? 999) - (b.featured_rank ?? 999))[0] || posts.find((p) => !isMatchReport(p)) || posts[0], [posts]);
  const top = posts.filter((p) => p.id !== lead?.id && (mode !== "home" || !isMatchReport(p))).slice(0, 4);
  const shownIds = new Set([lead?.id, ...top.map((p) => p.id)]);
  const bySection = useMemo(() => { const m = {}; for (const p of posts) { const s = sectionOf(p); if (s === "Match Reports") continue; (m[s] ||= []).push(p); } return Object.entries(m).sort((a, b) => b[1].length - a[1].length).slice(0, 3); }, [posts]);

  return <div className="min-h-screen bg-[#080B0F] text-white">
    <LiveScoresStrip />
    <BreakingBar posts={posts} />
    <Masthead kicker={mode === "home" ? undefined : mode === "author" ? (author?.role_title || "SKOR Newsroom") : mode === "competition" ? "Competition hub" : "Section"} title={mode === "home" ? <>SKOR <span className="text-white/35">NEWSROOM</span></> : title} intro={intro} logo={mode === "competition" ? competition?.logo_url : mode === "author" ? author?.photo_url : null} crumbs={mode === "home" ? [] : crumbs} />
    <SectionNav posts={mode === "home" ? posts : []} active={section} />

    <main className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6">
      {loading && <div className="grid gap-5 lg:grid-cols-[1.45fr_.85fr]"><div className="h-[440px] animate-pulse rounded-3xl bg-white/[.04]" /><div className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />)}</div></div>}
      {notFound && <div className="rounded-3xl border border-white/10 p-12 text-center"><Newspaper className="mx-auto text-white/20" size={40} /><p className="mt-4 text-xl font-black">We couldn't find that page.</p><Link to="/newsroom" className="mt-4 inline-flex items-center gap-1 font-bold text-[#BFFE00]">Back to the Newsroom <ArrowRight size={14} /></Link></div>}

      {!loading && !notFound && posts.length > 0 && <>
        <section className="grid gap-5 lg:grid-cols-[1.45fr_.85fr]">
          <Lead post={lead} matches={matches} comps={comps} />
          <div className="grid content-start gap-1 sm:grid-cols-2 lg:grid-cols-1">{top.map((p) => <StoryCard key={p.id} variant="row" post={p} match={matches[p.match_id]} competition={comps[p.competition_id]} />)}</div>
        </section>

        {mode === "home" && <ResultsRail posts={posts} matches={matches} comps={comps} />}
        {mode === "home" && <YouTubeMediaRail section="newsroom" />}
        {mode === "home" && bySection.map(([s, list]) => <SectionBlock key={s} section={s} posts={list.filter((p) => !shownIds.has(p.id))} matches={matches} comps={comps} />)}

        <section className="grid gap-8 border-t border-white/10 pt-8 lg:grid-cols-[1fr_330px]">
          <LatestGrid posts={posts.filter((p) => !shownIds.has(p.id))} matches={matches} comps={comps} title={mode === "home" ? "Latest from SKOR" : `More ${title}`} initialQuery={params.get("q") || ""} />
          <Sidebar posts={posts} comps={comps} hubs={mode === "competition" ? [] : hubs} />
        </section>

        {mode === "competition" && competition && <div className="rounded-2xl border border-white/10 bg-white/[.02] p-6"><p className="text-sm text-white/55">Fixtures, the table, top scorers and every player in {competition.name}.</p><Link to={`/competition/${encodeURIComponent(competition.slug || competition.id)}`} className="mt-3 inline-flex items-center gap-1 font-black text-[#BFFE00]">Open the {competition.name} page <ArrowRight size={14} /></Link></div>}
        {mode === "author" && <p className="flex items-center gap-2 text-xs text-white/35"><PenLine size={13} /> {posts.length} {posts.length === 1 ? "story" : "stories"} · latest {fmtDate(posts[0]?.published_at)}</p>}
      </>}
      {!loading && !notFound && !posts.length && <div className="rounded-3xl border border-white/10 p-12 text-center text-white/40">No stories here yet.</div>}
    </main>
    <Footer />
  </div>;
}
