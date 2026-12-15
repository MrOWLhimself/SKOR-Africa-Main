import React from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { HOUSE_AUTHOR, SITE } from "@/lib/newsroom";
import { NEWS, NEWS_URL, PAGE_SIZE, fetchNewsPool, fetchNewsPage, sectionBySlug, isMagazine, competitionHref, authorHref, tagHref, newsHref, displayName, rpc } from "@/lib/news";
import { NewsShell, NewsGrid, NewsLoading, NewsNotFound } from "@/components/news/NewsChrome";
import { Crest } from "@/components/news/NewsWidgets";

// One list page for sections, competitions, tags, authors, the magazine, the archive and search.
// 12 stories a page; "Show more" goes to ?page=N+1 so every page has its own crawlable address.
export default function NewsList({ kind }) {
  const params = useParams();
  const [sp] = useSearchParams();
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const q = (sp.get("q") || "").trim();
  const key = params.section || params.slug || params.hub || params.tag || params.author || "";
  const section = kind === "section" ? sectionBySlug(key) : null;

  const { data: comp, isLoading: compLoading } = useQuery({ queryKey: ["news-list-comp", key], enabled: kind === "competition", staleTime: 600000,
    queryFn: async () => (await supabase.from("competitions").select("id,name,display_name,slug,logo_url,description").or(`slug.eq.${key},id.eq.${key}`).limit(1).maybeSingle()).data || null });
  const { data: author, isLoading: authorLoading } = useQuery({ queryKey: ["news-list-author", key], enabled: kind === "author", staleTime: 600000,
    queryFn: async () => (await supabase.from("newsroom_authors").select("*").eq("slug", key).maybeSingle()).data || (key === HOUSE_AUTHOR.slug ? HOUSE_AUTHOR : null) });

  const listQuery = useQuery({
    queryKey: ["news-list", kind, key, q, page, comp?.id], staleTime: 60000,
    enabled: (kind !== "competition" || !!comp) && (kind !== "author" || !!author) && (kind !== "search" || !!q) && (kind !== "section" || !!section),
    queryFn: async () => {
      if (kind === "section" || kind === "magazine") {
        const pool = await fetchNewsPool(400);
        const all = pool.filter(kind === "magazine" ? isMagazine : section.match);
        return { stories: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: all.length };
      }
      if (kind === "tag") {
        const r = await rpc("news_tag_stories", { p_slug: key, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE });
        return { stories: r?.stories || [], total: Number(r?.total || 0), tag: r?.tag, club: r?.club, competition: r?.competition };
      }
      return fetchNewsPage({ competitionId: comp?.id, authorSlug: kind === "author" ? key : null, search: kind === "search" ? q : null, page });
    },
  });
  const data = listQuery.data;
  const stories = data?.stories || [];
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const base = kind === "section" ? `${NEWS}/${section?.slug || key}` : kind === "competition" ? competitionHref(comp || key) : kind === "tag" ? tagHref(key) : kind === "author" ? authorHref(key) : kind === "magazine" ? `${NEWS}/magazine` : kind === "archive" ? `${NEWS}/archive` : `${NEWS}/search`;
  const compName = comp ? displayName(comp.name, comp.display_name) : "";
  const tagName = data?.tag || key.replace(/-/g, " ");
  const title = kind === "section" ? section?.label : kind === "competition" ? `${compName} news` : kind === "tag" ? tagName : kind === "author" ? author?.display_name : kind === "magazine" ? "The magazine" : kind === "archive" ? "Story archive" : q ? `Search: ${q}` : "Search SKOR News";
  const intro = kind === "section" ? `${section?.label} stories from SKOR News: reports, features and analysis from African grassroots and campus sport.`
    : kind === "competition" ? (comp?.description ? String(comp.description).slice(0, 150) : `Reports, results and stories from ${compName}.`)
    : kind === "tag" ? `Every SKOR News story about ${tagName}.` : kind === "author" ? author?.bio || `Stories by ${author?.display_name || "this author"} for SKOR News.`
    : kind === "magazine" ? "The people, places and ideas shaping African sport." : kind === "archive" ? "Every story published by SKOR News, newest first." : "Search every SKOR News story.";
  const notFound = (kind === "section" && !section) || (kind === "competition" && !compLoading && comp === null) || (kind === "author" && !authorLoading && author === null) || (listQuery.isFetched && page > 1 && !stories.length);
  const thin = (kind === "tag" || kind === "author") && total < 3;
  const url = `${SITE}${base}${page > 1 ? `?page=${page}` : ""}`;
  usePageMeta({
    title: title ? `${title}${page > 1 ? ` · page ${page}` : ""} | SKOR News` : "SKOR News", description: intro, url, canonical: kind === "search" ? `${NEWS_URL}/search` : url,
    robots: notFound || kind === "search" || (kind === "tag" && total < 2) ? "noindex,follow" : undefined,
    structuredData: notFound || kind === "search" ? undefined : { "@context": "https://schema.org", "@graph": [
      kind === "author" && author ? { "@type": author.is_house ? "Organization" : "Person", "@id": `${url}#author`, name: author.display_name, url, image: author.photo_url || undefined, description: author.bio || undefined, jobTitle: author.role_title || undefined, worksFor: { "@type": "NewsMediaOrganization", name: "SKOR Africa", url: SITE }, ...(author.x_handle ? { sameAs: [`https://x.com/${author.x_handle}`] } : {}) } : null,
      { "@type": "CollectionPage", url, name: title, description: intro, isPartOf: { "@type": "WebSite", url: SITE, name: "SKOR Africa" }, mainEntity: { "@type": "ItemList", itemListElement: stories.map((p, i) => ({ "@type": "ListItem", position: (page - 1) * PAGE_SIZE + i + 1, url: `${SITE}${newsHref(p)}`, name: p.title })) } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "SKOR News", item: NEWS_URL }, { "@type": "ListItem", position: 2, name: title, item: `${SITE}${base}` }] },
    ].filter(Boolean) },
  });

  const loading = (kind === "competition" && compLoading) || (kind === "author" && authorLoading) || listQuery.isLoading;
  const pageHref = (n) => `${base}${kind === "search" ? `?q=${encodeURIComponent(q)}${n > 1 ? `&page=${n}` : ""}` : n > 1 ? `?page=${n}` : ""}`;
  const profile = data?.club || data?.competition;

  return <NewsShell active={kind === "section" ? base : kind === "magazine" ? `${NEWS}/magazine` : undefined} noAds={thin || notFound || kind === "search"}>
    <main className="sn-wrap">
      {notFound ? <NewsNotFound /> : <>
        <nav aria-label="Breadcrumb"><ol className="sn-crumbs" style={{ paddingTop: 20 }}><li><Link to={NEWS}>SKOR News</Link></li><li>›<span>{title}</span></li></ol></nav>
        <header className="sn-listhead">
          {kind === "competition" && comp?.logo_url && <Crest src={comp.logo_url} name={compName} size={72} />}
          {kind === "author" && author?.photo_url && <img src={author.photo_url} alt="" width="72" height="72" style={{ objectFit: "cover", padding: 0 }} />}
          <div>{kind === "author" && author?.role_title && <span className="sn-kicker">{author.role_title}</span>}<h1>{title}</h1><p>{intro}</p>{total > 0 && <p style={{ fontSize: 13, color: "var(--mute)" }}>{total.toLocaleString("en-GB")} {total === 1 ? "story" : "stories"}{pages > 1 ? ` · page ${page} of ${pages}` : ""}</p>}</div>
        </header>
        {kind === "search" && <form action={`${NEWS}/search`} className="sn-head-search" style={{ maxWidth: 520, margin: "8px 0 20px" }}><input name="q" defaultValue={q} placeholder="Search SKOR News" aria-label="Search SKOR News" style={{ width: "100%" }} /></form>}
        {kind === "tag" && profile && <Link to={data.club ? `/club/${profile.slug}` : competitionHref(profile)} className="sn-profile"><Crest src={profile.logo} name={profile.name} size={56} /><div><strong>{profile.name}</strong><p style={{ margin: 0, fontSize: 13, color: "var(--soft)" }}>{data.club ? "Club profile, squad and results on SKOR" : "Fixtures, table and stats on SKOR"} →</p></div></Link>}
        {loading ? <NewsLoading /> : listQuery.error ? <div className="sn-empty" role="alert"><p>We couldn't load these stories.</p><button className="sn-more" onClick={() => listQuery.refetch()}>Try again</button></div>
          : !stories.length ? <p className="sn-empty">{kind === "search" ? (q ? "No stories match your search." : "Type a word above to search.") : "Stories will appear here when they are published."}</p>
          : <NewsGrid posts={stories} cols={4} nativeEvery={thin ? 0 : 8} competitionId={comp?.id || null} />}
        {pages > 1 && <nav className="sn-pager" aria-label="More stories">{page > 1 && <Link className="sn-more is-ghost" to={pageHref(page - 1)} rel="prev">Newer stories</Link>}{page < pages && <Link className="sn-more" to={pageHref(page + 1)} rel="next">Show more</Link>}</nav>}
      </>}
    </main>
  </NewsShell>;
}
