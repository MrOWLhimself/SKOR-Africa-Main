import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SAME_AS } from "@/lib/brand";
import { PUBLISHER_LOGO, SITE, fmtDate, fmtTime, publishedAt, timeAgo } from "@/lib/newsroom";
import { listPublishedReports } from "@/lib/reports";
import ReportCard from "@/components/reports/ReportCard";
import NewsletterSignup from "@/components/marketing/NewsletterSignup";
import { NEWS, NEWS_URL, fetchNewsPool, pickHero, newsHref, competitionHref, displayName, isMagazine, rpc, isLiveMatch } from "@/lib/news";
import { NewsShell, NewsCard, NewsGrid, NewsLoading, WhatsAppJoin } from "@/components/news/NewsChrome";
import NewsAdSlot from "@/components/news/NewsAdSlot";
import { StandingsTable, ScorersList, TeamOfWeekPitch, useCompetitionStrip, Crest } from "@/components/news/NewsWidgets";

const n = (v) => Number(v || 0).toLocaleString("en-GB");
const lagosDay = (offset = 0) => new Date(Date.now() + 3600000 + offset * 86400000).toISOString().slice(0, 10);

function useNewsCounts() {
  return useQuery({
    queryKey: ["news-counts"], staleTime: 60000, refetchInterval: 60000,
    queryFn: async () => {
      const [stories, matches, live] = await Promise.all([
        supabase.from("blog_posts").select("id", { count: "exact", head: true }).ilike("status", "published"),
        supabase.from("matches").select("id", { count: "exact", head: true }).in("status", ["Completed", "completed", "Finished", "finished"]),
        supabase.from("matches").select("id,status").in("status", ["Live", "live", "In Progress", "in_progress", "First Half", "Second Half", "Half Time", "half_time"]).limit(50),
      ]);
      return { stories: stories.count || 0, matches: matches.count || 0, live: (live.data || []).filter(isLiveMatch).length };
    },
  });
}

function CompetitionBlock({ comp, posts }) {
  const { data: strip } = useCompetitionStrip(comp.id);
  const name = displayName(comp.name, comp.display_name);
  const tid = strip?.tournament_id;
  return <section className="sn-block" aria-labelledby={`cb-${comp.id}`}>
    <div className="sn-block-head">{comp.logo_url && <Crest src={comp.logo_url} name={name} size={36} />}<h2 id={`cb-${comp.id}`}>{name}</h2><Link to={competitionHref(comp)} className="sn-see">See all <ArrowRight size={14} /></Link></div>
    <div className="sn-subchips">
      <Link to={competitionHref(comp)}>Stories</Link>
      {tid && <Link to={`/tournament/${tid}?tab=matches`}>Fixtures &amp; results</Link>}
      {tid && <Link to={`/tournament/${tid}?tab=table`}>Table</Link>}
      {tid && <Link to={`/tournament/${tid}?tab=statistics`}>Stats</Link>}
    </div>
    <div className="sn-bento">{posts.slice(0, 7).map((p, i) => <NewsCard key={p.id} post={p} standfirst={i === 0} />)}</div>
    {(strip?.standings?.length > 0 || strip?.scorers?.length > 0) && <div className="sn-strip">
      {strip.standings?.length > 0 && <div className="sn-panel"><h3>Table · top 5</h3><StandingsTable rows={strip.standings} compact /></div>}
      {strip.scorers?.length > 0 && <div className="sn-panel"><h3>Top scorers</h3><ScorersList rows={strip.scorers} /></div>}
    </div>}
  </section>;
}

function TeamOfWeekBlock({ comp }) {
  const from = lagosDay(-7), to = lagosDay(0);
  const { data } = useQuery({ queryKey: ["news-totw-hub", comp?.id, from], enabled: !!comp?.id, staleTime: 3600000, queryFn: () => rpc("news_totw_build", { p_competition_id: comp.id, p_from: from, p_to: to }) });
  if (!data?.players?.length || data.players.length < 5) return null;
  return <section className="sn-block"><div className="sn-block-head"><h2>Team of the Week</h2><Link to={`${NEWS}/how-skor-ratings-work`} className="sn-see">How we pick it <ArrowRight size={14} /></Link></div>
    <div className="sn-top"><TeamOfWeekPitch data={data} /><div className="sn-panel"><h3>{displayName(comp.name, comp.display_name)}</h3><p style={{ color: "var(--soft)", fontSize: 14 }}>The best-rated player in each position over the last seven days, by average SKOR Rating from {data.matches} matches.</p><ol style={{ margin: "10px 0 0", padding: 0 }}>{data.players.map((p) => <li key={p.tp_id} style={{ listStyle: "none", display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderTop: "1px solid var(--line)", fontSize: 14 }}><span>{p.name} <span style={{ color: "var(--mute)" }}>· {p.team}</span></span><strong style={{ color: "var(--lime)" }}>{Number(p.rating).toFixed(1)}</strong></li>)}</ol></div></div>
  </section>;
}

export default function NewsHub() {
  const { data: pool = [], isLoading, error, refetch } = useQuery({ queryKey: ["news-pool"], staleTime: 60000, queryFn: () => fetchNewsPool(400) });
  const { data: counts } = useNewsCounts();
  const { data: mostRead = [] } = useQuery({ queryKey: ["news-most-read"], staleTime: 300000, queryFn: () => rpc("news_most_read", { p_days: 7, p_limit: 5 }).catch(() => []) });
  const { data: reports = [] } = useQuery({ queryKey: ["news-hub-reports"], staleTime: 300000, queryFn: () => listPublishedReports({ limit: 4 }).catch(() => []) });
  const compIds = useMemo(() => {
    const since = Date.now() - 30 * 86400000, tally = {};
    for (const p of pool) if (p.competition_id && new Date(publishedAt(p)).getTime() > since) tally[p.competition_id] = (tally[p.competition_id] || 0) + 1;
    return Object.entries(tally).filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  }, [pool]);
  const { data: comps = [] } = useQuery({ queryKey: ["news-hub-comps", compIds], enabled: compIds.length > 0, staleTime: 600000, queryFn: async () => { const { data } = await supabase.from("competitions").select("id,name,display_name,slug,logo_url").in("id", compIds); return compIds.map((id) => (data || []).find((c) => c.id === id)).filter(Boolean); } });

  const hero = pickHero(pool);
  const used = new Set(hero ? [hero.id] : []);
  const take = (list, k) => { const out = list.filter((p) => !used.has(p.id)).slice(0, k); out.forEach((p) => used.add(p.id)); return out; };
  const top = take(pool, 4);
  const latest = take(pool, 8);
  const blocks = comps.map((c) => ({ comp: c, posts: take(pool.filter((p) => p.competition_id === c.id), 7) })).filter((b) => b.posts.length >= 3);
  const magazine = take(pool.filter(isMagazine), 4);

  const title = "SKOR News: African campus and grassroots sport";
  usePageMeta({
    title: `${title} | SKOR Africa`, url: NEWS_URL, canonical: NEWS_URL,
    description: "Match reports, features and analysis from African campus and grassroots sport, built from the official match record.",
    structuredData: { "@context": "https://schema.org", "@graph": [
      { "@type": "NewsMediaOrganization", "@id": `${SITE}/#newsroom`, name: "SKOR Africa", url: NEWS_URL, logo: { "@type": "ImageObject", url: PUBLISHER_LOGO }, sameAs: SAME_AS, publishingPrinciples: `${SITE}/editorial-policy`, correctionsPolicy: `${SITE}/editorial-policy#corrections` },
      { "@type": "CollectionPage", "@id": `${NEWS_URL}#page`, url: NEWS_URL, name: title, publisher: { "@id": `${SITE}/#newsroom` }, mainEntity: { "@type": "ItemList", itemListElement: [hero, ...top, ...latest].filter(Boolean).slice(0, 12).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${newsHref(p)}`, name: p.title })) } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "SKOR Africa", item: SITE }, { "@type": "ListItem", position: 2, name: "SKOR News", item: NEWS_URL }] },
    ] },
  });

  return <NewsShell active={NEWS}>
    <main className="sn-wrap">
      <div className="sn-mast">
        <div><h1 className="sn-sr">{title}</h1><div className="sn-mast-brand" aria-hidden="true">SKOR <b>NEWS</b></div><p>African sport, reported from the ground up.</p></div>
        <div className="sn-mast-count" aria-live="polite">
          <span><strong>{counts ? n(counts.live) : "–"}</strong>live now</span>
          <span><strong>{counts ? n(counts.stories) : "–"}</strong>stories</span>
          <span><strong>{counts ? n(counts.matches) : "–"}</strong>matches on record</span>
        </div>
      </div>
      {isLoading ? <NewsLoading /> : error ? <div className="sn-empty" role="alert"><p>We couldn't load the stories.</p><button className="sn-more" onClick={() => refetch()}>Try again</button></div> : !hero ? <p className="sn-empty">Stories will appear here when they are published.</p> : <>
        <div className="sn-top">
          <div style={{ display: "grid", gap: 16 }}>
            <NewsCard post={hero} variant="hero" eager />
            <div className="sn-grid is-4">{top.map((p) => <NewsCard key={p.id} post={p} />)}</div>
          </div>
          <aside className="sn-latest" aria-labelledby="sn-latest-h"><h2 id="sn-latest-h">Latest</h2><ol>{latest.map((p) => <li key={p.id}><Link to={newsHref(p)}><time dateTime={publishedAt(p)}>{Date.now() - new Date(publishedAt(p)).getTime() < 86400000 ? timeAgo(publishedAt(p)) : `${fmtDate(publishedAt(p), { day: "numeric", month: "short" })} · ${fmtTime(publishedAt(p))}`}</time><h3>{p.title}</h3></Link></li>)}</ol><Link to={`${NEWS}/archive`} className="sn-see">Full archive →</Link></aside>
        </div>
        {blocks.map((b, i) => <React.Fragment key={b.comp.id}><CompetitionBlock comp={b.comp} posts={b.posts} />{i === 0 && <NewsAdSlot slot="hub_between_blocks" competitionId={b.comp.id} />}</React.Fragment>)}
        {reports.length > 0 && <section className="sn-block"><div className="sn-block-head"><h2>Official reports</h2><Link to={`${NEWS}/reports`} className="sn-see">All reports <ArrowRight size={14} /></Link></div><div className="sn-grid is-4">{reports.map((r) => <ReportCard key={r.id} report={r} compact />)}</div></section>}
        {mostRead.length >= 3 && <section className="sn-block sn-mostread" aria-labelledby="sn-mr"><div className="sn-block-head"><h2 id="sn-mr">Most read this week</h2></div><ol>{mostRead.map((p) => <li key={p.id}><Link to={newsHref(p)}><h3>{p.title}</h3></Link></li>)}</ol></section>}
        {magazine.length >= 2 && <section className="sn-block"><div className="sn-block-head"><h2>The magazine</h2><Link to={`${NEWS}/magazine`} className="sn-see">All features <ArrowRight size={14} /></Link></div><NewsGrid posts={magazine} cols={4} /></section>}
        {comps[0] && <TeamOfWeekBlock comp={comps[0]} />}
        <section className="sn-block"><div className="sn-top"><div className="sn-panel"><h3>The SKOR News briefing</h3><NewsletterSignup source="news_hub" /></div><WhatsAppJoin from="hub" /></div></section>
        <Link to={`${NEWS}/archive`} className="sn-more">Full archive <ArrowRight size={15} /></Link>
      </>}
    </main>
  </NewsShell>;
}
