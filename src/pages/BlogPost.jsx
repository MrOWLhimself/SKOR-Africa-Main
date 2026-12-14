import { EditorialMasthead, EditorialFooter, EditorialCard, isMagazineStory } from './Newsroom';
import { SAME_AS } from "@/lib/brand";
import "@/components/newsroom/newsroomArticle.css";
import React, { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { AlertTriangle, ArrowRight, Calendar, ChevronLeft, ChevronRight, Clock, Facebook, Link2, MessageCircle, Newspaper, Pin, Share2, Tag, Twitter } from "lucide-react";

import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { trackedWhatsAppUrl } from "@/lib/growthMeasurement";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import AdSlot from "@/components/ads/AdSlot";
import { socialMetadata } from "@/lib/socialMetadata";
import EntityLink from "@/components/navigation/EntityLink";
import ReportEmbed from "@/components/reports/ReportEmbed";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import { Flags, ScoreArt } from "@/components/newsroom/NewsroomUI";
import { HOUSE_AUTHOR, LIST_COLUMNS, PUBLISHER_LOGO, SITE, altOf, authorName, authorSlugOf, fetchLiveUpdates, fetchMatchesById, fmtDate, getMyNewsroomRole, fmtTime, imageOf, isLive, isMatchReport, publishedAt, readingTime, sectionOf, sectionSlug, timeAgo, wordCount } from "@/lib/newsroom";

const newsroomViewsInFlight = new Set();
const KIND = { goal: ["Goal", "bg-[#BFFE00] text-black"], card: ["Card", "bg-yellow-400 text-black"], sub: ["Sub", "bg-sky-500/20 text-sky-300"], key: ["Key moment", "bg-orange-500/20 text-orange-300"], whistle: ["Whistle", "bg-white/15 text-[#172320]"], update: ["Update", "bg-white/10 text-[#445648]"] };

function ReadingProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const on = () => { const h = document.documentElement; const max = h.scrollHeight - h.clientHeight; setP(max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0); };
    on(); window.addEventListener("scroll", on, { passive: true }); return () => window.removeEventListener("scroll", on);
  }, []);
  return <div aria-hidden className="fixed inset-x-0 top-0 z-[60] h-[3px] bg-transparent"><div className="h-full bg-[#BFFE00] transition-[width] duration-150" style={{ width: `${p}%` }} /></div>;
}

function ShareButtons({ post, url, vertical = false }) {
  const path = `/blog/${post.slug || post.id}`;
  const track = (platform, event_type) => void socialMetadata.track({ entity_type: "article", entity_id: post.id, platform, event_type, canonical_path: path });
  const btn = "flex h-10 w-10 items-center justify-center rounded-full border border-[#d5dbd4] bg-[#edf2e6] text-[#34463b] transition-colors hover:border-[#BFFE00]/50 hover:text-[#34632b]";
  const native = async () => { try { await navigator.share({ title: post.title, url }); track("native", "share"); } catch { /* cancelled */ } };
  const copy = async () => { try { await navigator.clipboard.writeText(url); track("copy", "copy"); } catch { /* clipboard blocked */ } };
  return <div className={`flex ${vertical ? "flex-col" : "flex-row"} gap-2`}>
    <a className={`${btn} !bg-[#25D366]/15 !text-[#25D366]`} title="Share on WhatsApp" aria-label="Share on WhatsApp" href={trackedWhatsAppUrl({ url, text: post.title, campaign: `newsroom_${post.slug || post.id}` })} target="_blank" rel="noreferrer" onClick={() => { track("whatsapp", "share"); trackCustomEvent("share", { method: "whatsapp", content_type: "article", item_id: post.id }); }}><MessageCircle size={17} /></a>
    <a className={btn} title="Share on X" aria-label="Share on X" href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(post.title)}`} target="_blank" rel="noreferrer" onClick={() => track("x", "share")}><Twitter size={16} /></a>
    <a className={btn} title="Share on Facebook" aria-label="Share on Facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer" onClick={() => track("facebook", "share")}><Facebook size={16} /></a>
    <button className={btn} title="Copy link" aria-label="Copy link" onClick={copy}><Link2 size={16} /></button>
    {typeof navigator !== "undefined" && navigator.share && <button className={btn} title="More" aria-label="More share options" onClick={native}><Share2 size={16} /></button>}
  </div>;
}

function MatchScoreHeader({ post, match, competition }) {
  if (!match) return null;
  return <Link to={`/matches/${encodeURIComponent(match.id)}`} className="group block overflow-hidden rounded-3xl border border-[#d5dbd4]">
    <div className="h-64 sm:h-72"><ScoreArt post={post} match={match} competition={competition} size="lg" /></div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d5dbd4] bg-[#edf2e6] px-5 py-3 text-xs text-[#59665b]">
      <span>{[...new Set([match.round_name, match.group_name, match.venue, fmtDate(match.match_date)].filter(Boolean))].join(" · ")}</span>
      <span className="inline-flex items-center gap-1 font-black text-[#34632b] group-hover:underline">Timeline, lineups and stats <ArrowRight size={13} /></span>
    </div>
  </Link>;
}

function LiveBlog({ post }) {
  const live = isLive(post);
  const { data: updates = [] } = useQuery({ queryKey: ["live-blog", post.id], queryFn: () => fetchLiveUpdates(post.id), refetchInterval: live ? 20000 : false, staleTime: 10000 });
  if (!updates.length) return null;
  const sorted = [...updates.filter((u) => u.is_pinned), ...updates.filter((u) => !u.is_pinned)];
  return <section aria-label="Live updates" className="mb-12">
    <div className="mb-4 flex items-center gap-3"><h2 className="text-2xl font-black text-[#172320]">{live ? "Live updates" : "As it happened"}</h2>{live && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[#172320]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Live</span>}</div>
    <ol className="relative space-y-4 border-l border-[#d5dbd4] pl-6">
      {sorted.map((u) => { const [label, cls] = KIND[u.kind] || KIND.update; return <li key={u.id} id={`update-${u.id}`} className="relative">
        <span className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-[#080B0F] bg-[#BFFE00]" />
        <div className={`rounded-2xl border ${u.is_pinned ? "border-[#BFFE00]/40 bg-[#BFFE00]/[.05]" : "border-[#d5dbd4] bg-[#f1f4ec]"} p-4`}>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">{u.minute_label && <span className="rounded bg-white px-1.5 py-0.5 font-black text-black">{u.minute_label}</span>}<span className={`rounded px-1.5 py-0.5 font-black uppercase tracking-wider ${cls}`}>{label}</span>{u.is_pinned && <span className="inline-flex items-center gap-1 font-bold text-[#34632b]"><Pin size={11} /> Pinned</span>}<time className="ml-auto text-[#59665b]" dateTime={u.created_at}>{fmtTime(u.created_at)}</time></div>
          {u.headline && <h3 className="mb-1 font-black text-[#172320]">{u.headline}</h3>}
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-[#34463b]">{u.body}</p>
          {u.image_url && <img src={u.image_url} alt={u.headline || "Live update photo"} loading="lazy" className="mt-3 max-h-96 w-full rounded-xl object-cover" />}
        </div>
      </li>; })}
    </ol>
  </section>;
}

function buildSchema({ post, url, image, author, section, updates }) {
  const person = author && !author.is_house;
  const authorNode = person ? { "@type": "Person", name: author.display_name, url: `${SITE}/newsroom/author/${author.slug}`, ...(author.x_handle ? { sameAs: [`https://x.com/${author.x_handle}`] } : {}) } : { "@type": "Organization", name: HOUSE_AUTHOR.display_name, url: `${SITE}/newsroom/author/${HOUSE_AUTHOR.slug}` };
  const description = post.seo_description || post.excerpt || String(post.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  const article = {
    "@type": isLive(post) || (post.is_live_blog && updates.length) ? "LiveBlogPosting" : "NewsArticle", "@id": `${url}#article`, headline: post.title, description,
    image: image ? [image] : [PUBLISHER_LOGO], datePublished: publishedAt(post), dateModified: post.updated_at || publishedAt(post), author: [authorNode],
    publisher: { "@type": "NewsMediaOrganization", name: "SKOR Africa", url: SITE, sameAs: SAME_AS, publishingPrinciples: `${SITE}/editorial-policy`, correctionsPolicy: `${SITE}/editorial-policy#corrections`, logo: { "@type": "ImageObject", url: PUBLISHER_LOGO, width: 512, height: 512 } },
    mainEntityOfPage: { "@type": "WebPage", "@id": url }, articleSection: section, keywords: post.seo_keywords || (post.tags || []).join(", ") || undefined,
    articleBody: String(post.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), wordCount: wordCount(post.content), inLanguage: "en", isAccessibleForFree: true,
  };
  if (article["@type"] === "LiveBlogPosting") {
    article.coverageStartTime = publishedAt(post);
    if (post.live_blog_ended_at) article.coverageEndTime = post.live_blog_ended_at;
    article.liveBlogUpdate = updates.slice(0, 30).map((u) => ({ "@type": "BlogPosting", headline: (u.headline || u.body).slice(0, 110), articleBody: u.body, datePublished: u.created_at, url: `${url}#update-${u.id}` }));
  }
  const graph = [article, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Newsroom", item: `${SITE}/newsroom` }, { "@type": "ListItem", position: 2, name: section, item: `${SITE}/newsroom/${sectionSlug(section)}` }, { "@type": "ListItem", position: 3, name: post.title, item: url }] }];
  if (post.youtube_video_id) graph.push({ "@type": "VideoObject", name: post.title, description, thumbnailUrl: [`https://i.ytimg.com/vi/${post.youtube_video_id}/hqdefault.jpg`], uploadDate: publishedAt(post), embedUrl: `https://www.youtube.com/embed/${post.youtube_video_id}` });
  return { "@context": "https://schema.org", "@graph": graph };
}

// The server embeds only public display fields. The query signs in normally and
// revalidates them so SPA visits and editorial previews use current data.
function readInitialArticle() {
  try {
    const node = document.getElementById("skor-initial-article");
    return node ? JSON.parse(node.textContent) : null;
  } catch {
    return null;
  }
}

const initialArticle = typeof document === "undefined" ? null : readInitialArticle();

export default function BlogPost({ preview = false }) {
  const { slug } = useParams();
  const [failedCover, setFailedCover] = useState(null);
  const initial = !preview && (initialArticle?.post?.slug || initialArticle?.post?.id) === slug ? initialArticle : null;
  const { data: desk, isLoading: deskLoading } = useQuery({
    queryKey: ["newsroom-my-role"], enabled: preview, retry: false,
    queryFn: () => getMyNewsroomRole().catch(() => null),
  });
  const { data: post, isLoading } = useQuery({
    queryKey: [preview ? "newsroom-story-preview" : "blog-post", slug],
    enabled: Boolean(slug && (!preview || desk?.role)),
    initialData: initial?.post,
    queryFn: async () => {
      const by = (column) => {
        const request = supabase.from("blog_posts").select("*").eq(column, slug);
        return (preview ? request : request.ilike("status", "published")
          .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)).maybeSingle();
      };
      const first = await by(preview ? "id" : "slug");
      if (first.error) throw first.error;
      if (first.data) return first.data;
      const second = await by(preview ? "slug" : "id");
      if (second.error) throw second.error;
      return second.data || null;
    },
  });

  const { data: author } = useQuery({
    queryKey: ["newsroom-author", authorSlugOf(post)], enabled: Boolean(post), staleTime: 600000,
    initialData: initial?.author || undefined,
    queryFn: async () => {
      const { data } = await supabase.from("newsroom_authors").select("*").eq("slug", authorSlugOf(post)).maybeSingle();
      return data || { ...HOUSE_AUTHOR, display_name: authorName(post) };
    },
  });
  const { data: match } = useQuery({ queryKey: ["newsroom-match", post?.match_id], enabled: !!post?.match_id, staleTime: 120000, queryFn: async () => (await fetchMatchesById([post.match_id]))[post.match_id] || null });
  const { data: competition } = useQuery({ queryKey: ["newsroom-comp", post?.competition_id], enabled: !!post?.competition_id, staleTime: 600000, queryFn: async () => { const { data } = await supabase.from("competitions").select("id,name,slug,logo_url").eq("id", post.competition_id).maybeSingle(); return data || null; } });
  const { data: updates = [] } = useQuery({ queryKey: ["live-blog", post?.id], enabled: !!post?.is_live_blog, queryFn: () => fetchLiveUpdates(post.id), refetchInterval: isLive(post) ? 20000 : false });
  const { data: related = [] } = useQuery({
    queryKey: ["newsroom-related", post?.id], enabled: !!post, staleTime: 120000,
    queryFn: async () => {
      const base = () => supabase.from("blog_posts").select(LIST_COLUMNS).ilike("status", "published").neq("id", post.id).not("slug", "is", null).order("published_at", { ascending: false }).limit(6);
      const [sameComp, sameSection] = await Promise.all([post.competition_id ? base().eq("competition_id", post.competition_id) : Promise.resolve({ data: [] }), base().eq("newsroom_section", sectionOf(post))]);
      const seen = new Set(); return [...(sameComp.data || []), ...(sameSection.data || [])].filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 6);
    },
  });

  useEffect(() => {
    if (preview || !post?.id) return;
    const key = `skor-news-view:${post.id}`;
    (async () => {
      try {
        if (sessionStorage.getItem(key) === "1" || newsroomViewsInFlight.has(post.id)) return;
        newsroomViewsInFlight.add(post.id);
        const { error } = await supabase.rpc("record_newsroom_view", { p_post_id: post.id });
        if (error) throw error;
        sessionStorage.setItem(key, "1");
      } catch (error) {
        try { sessionStorage.removeItem(key); } catch { /* storage can be unavailable */ }
        console.warn("Newsroom view tracking failed", error);
      } finally { newsroomViewsInFlight.delete(post.id); }
    })();
  }, [post?.id, preview]);

  const published = post && String(post.status || "").toLowerCase() === "published";
  const section = post ? sectionOf(post) : "News";
  const cover = post ? imageOf(post) : "";
  const image = cover.startsWith("https://") ? cover : undefined;
  const url = post ? `${SITE}/blog/${post.slug || post.id}` : undefined;
  const report = post ? isMatchReport(post) : false;
  const schema = useMemo(() => (post && published && !preview ? buildSchema({ post, url, image, author, section, updates }) : undefined), [post, published, preview, url, image, author, section, updates]);

  usePageMeta({
    title: post ? `${post.seo_title || post.title} | SKOR Africa` : undefined,
    description: post ? (post.seo_description || post.excerpt || String(post.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)) : undefined,
    image, imageAlt: post ? altOf(post) : undefined, url, type: "article", keywords: post?.seo_keywords,
    robots: preview || !post ? "noindex,nofollow" : undefined, structuredData: schema,
  });

  if (isLoading || (preview && deskLoading)) return <div className="flex min-h-screen items-center justify-center bg-[#fafbf7]"><div className="h-8 w-8 animate-spin rounded-full border-4 border-[#d5dbd4] border-t-[#BFFE00]" /></div>;
  if (!post || (preview && !desk?.role)) return <div className="min-h-screen bg-[#fafbf7] px-4 py-24 text-center text-[#172320]"><p className="mb-6 text-7xl font-black text-[#172320]/10">404</p><p className="mb-3 text-3xl font-black">Story not found</p><p className="mb-8 text-[#59665b]">This story may have been removed or the link is incorrect.</p><Link to="/newsroom" className="inline-flex items-center gap-2 font-bold text-[#34632b] hover:underline"><ChevronLeft className="h-4 w-4" /> Back to the Newsroom</Link></div>;

  const tags = Array.isArray(post.tags) ? post.tags : String(post.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
  const updated = post.updated_at && publishedAt(post) && new Date(post.updated_at) - new Date(publishedAt(post)) > 30 * 60000;
  const words = wordCount(post.content);
  const authorLink = `/newsroom/author/${author?.slug || authorSlugOf(post)}`;

  return <div className="editorial editorial-article">
    <EditorialMasthead />
    <ReadingProgress />
    <article className={isMagazineStory(post) ? "article-magazine" : "article-news"}>
      <header className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        <ol className="mb-5 flex flex-wrap items-center gap-1 text-[11px] font-semibold text-[#59665b]"><li><Link to="/newsroom" className="hover:text-[#172320]">Newsroom</Link></li><li className="flex items-center gap-1"><ChevronRight size={12} /><Link to={`/newsroom/${sectionSlug(section)}`} className="hover:text-[#172320]">{section}</Link></li>{competition && <li className="flex items-center gap-1"><ChevronRight size={12} /><Link to={`/newsroom/competition/${encodeURIComponent(competition.slug || competition.id)}`} className="hover:text-[#172320]">{competition.name}</Link></li>}</ol>
        <div className="mb-4 flex flex-wrap items-center gap-2"><Link to={`/newsroom/${sectionSlug(section)}`} className="rounded bg-[#BFFE00] px-2 py-1 text-[10px] font-black uppercase tracking-widest text-black">{section}</Link><Flags post={post} />{!published && <span className="rounded bg-yellow-500/20 px-2 py-1 text-[10px] font-black uppercase tracking-widest text-yellow-300">{post.status || "Draft"} · not public</span>}</div>
        <h1 className="text-[2rem] font-black leading-[1.04] tracking-tight sm:text-5xl md:text-[3.6rem]">{post.title}</h1>
        {(post.subtitle || post.excerpt) && !report && <p className="mt-4 text-lg leading-relaxed text-[#59665b] sm:text-xl">{post.subtitle || post.excerpt}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-4 border-y border-[#d5dbd4] py-4">
          <Link to={authorLink} className="flex items-center gap-3">
            {author?.photo_url ? <img src={author.photo_url} alt="" className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#BFFE00] text-sm font-black text-black">{(author?.display_name || authorName(post))[0]}</span>}
            <span><span className="block font-black text-[#172320] hover:text-[#34632b]">{author?.display_name || authorName(post)}</span><span className="block text-xs text-[#59665b]">{author?.role_title || "SKOR Africa"}</span></span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#59665b]">
            <span className="inline-flex items-center gap-1"><Calendar size={13} /><time dateTime={publishedAt(post)}>{fmtDate(publishedAt(post))}, {fmtTime(publishedAt(post))}</time></span>
            {updated && <span>Updated {timeAgo(post.updated_at)}</span>}
            <span className="inline-flex items-center gap-1"><Clock size={13} />{readingTime(post)} min read</span>
          </div>
          <div className="ml-auto hidden sm:block"><ShareButtons post={post} url={url} /></div>
        </div>
      </header>

      <div className="mx-auto mt-6 max-w-5xl px-4 sm:px-6">
        {report && match ? <MatchScoreHeader post={post} match={match} competition={competition} /> : cover && failedCover !== cover ? <figure>
          <img src={cover} onError={() => setFailedCover(cover)} alt={altOf(post)} loading="eager" fetchPriority="high" decoding="async" width="1200" height="675" className={`max-h-[680px] w-full ${report ? "h-64 bg-[#10151b] object-contain p-8" : "object-cover"}`} />
          {(post.cover_image_credit || (post.cover_image_alt && !report)) && <figcaption className="mt-2 px-1 text-xs text-[#59665b]">{post.cover_image_alt && !report ? post.cover_image_alt : ""}{post.cover_image_credit ? <span className="ml-1 text-[#59665b]">Photo: {post.cover_image_credit}</span> : null}</figcaption>}
        </figure> : null}
      </div>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[56px_1fr]">
        <div className="hidden lg:block"><div className="sticky top-24"><ShareButtons post={post} url={url} vertical /></div></div>
        <div className="min-w-0 max-w-3xl">
          <CommercialSponsorSlot placementKey="newsroom_article_inline" competitionId={post.competition_id || null} tournamentId={post.tournament_id || null} className="mb-6" />
          {post.correction_note && <aside className="mb-8 flex gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[.06] p-4 text-sm text-amber-900"><AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-300" /><div><p className="font-black text-amber-900">Correction{post.corrected_at ? ` · ${fmtDate(post.corrected_at)}` : ""}</p><p className="mt-1 text-amber-900">{post.correction_note}</p></div></aside>}
          {(post.club_id || post.player_id || post.competition_id || post.tournament_id) && <div className="mb-8 flex flex-wrap gap-2">
            {post.club_id && <EntityLink type="club" id={post.club_id} className="rounded-full border border-[#BFFE00]/25 bg-[#BFFE00]/5 px-3 py-1.5 text-xs font-bold">{post.source_name || "Club page"}</EntityLink>}
            {post.player_id && <EntityLink type="player" id={post.player_id} className="rounded-full border border-[#d5dbd4] bg-white/[.03] px-3 py-1.5 text-xs font-bold">Player profile</EntityLink>}
            {(post.competition_id || post.tournament_id) && <EntityLink type="competition" id={post.competition_id} tournamentId={post.tournament_id} className="rounded-full border border-[#d5dbd4] bg-white/[.03] px-3 py-1.5 text-xs font-bold">{competition?.name || "Competition page"}</EntityLink>}
          </div>}
          {post.youtube_video_id && <div className="mb-10 aspect-video overflow-hidden rounded-2xl bg-black"><iframe title={`${post.title} video`} src={`https://www.youtube-nocookie.com/embed/${post.youtube_video_id}?rel=0`} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen onLoad={() => trackCustomEvent("video_view", { video_id: post.youtube_video_id, article_id: post.id })} /></div>}
          {post.is_live_blog && <LiveBlog post={post} />}
          {post.content && <div className={`article-body mb-12 ${report ? "" : "has-dropcap"}`} dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content, { scrollTables: true }) }} />}
          {post.report_id && <ReportEmbed reportId={post.report_id} className="mb-10" />}
          <p className="mb-10 text-sm text-neutral-500"><Link to="/editorial-policy" className="underline-offset-2 hover:underline">Editorial standards</Link> · <Link to="/report-error" className="underline-offset-2 hover:underline">Report an error</Link></p>
          {words >= 150 && <AdSlot placement="newsroom_inline" format="inline" className="my-10" />}
          {tags.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t border-[#d5dbd4] py-6"><Tag className="h-4 w-4 shrink-0 text-[#59665b]" />{tags.map((t) => <Link key={t} to={`/newsroom?q=${encodeURIComponent(t)}`} className="rounded-full bg-white/[.05] px-3 py-1 text-xs font-semibold text-[#59665b] hover:bg-[#BFFE00]/10 hover:text-[#34632b]">#{t}</Link>)}</div>}
          <div className="mb-10 flex flex-col gap-4 rounded-2xl border border-[#d5dbd4] bg-[#f1f4ec] p-5 sm:flex-row sm:items-center sm:justify-between"><p className="font-black">Share this story</p><ShareButtons post={post} url={url} /></div>
          {author && !author.is_house && <div className="mb-10 flex gap-4 rounded-2xl border border-[#d5dbd4] p-5">{author.photo_url ? <img src={author.photo_url} alt="" className="h-14 w-14 rounded-full object-cover" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#BFFE00] text-lg font-black text-black">{author.display_name[0]}</span>}<div><p className="text-xs font-black uppercase tracking-wider text-[#59665b]">About the author</p><Link to={authorLink} className="text-lg font-black hover:text-[#34632b]">{author.display_name}</Link>{author.bio && <p className="mt-1 text-sm text-[#59665b]">{author.bio}</p>}</div></div>}
        </div>
      </div>
    </article>

    {related.length > 0 && <section className="border-t border-[#d5dbd4] bg-[#f0f3eb]"><div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-end justify-between"><h2 className="text-2xl font-black">{competition ? `More from ${competition.name}` : `More ${section}`}</h2><Link to={competition ? `/newsroom/competition/${encodeURIComponent(competition.slug || competition.id)}` : `/newsroom/${sectionSlug(section)}`} className="inline-flex items-center gap-1 text-xs font-bold text-[#59665b] hover:text-[#34632b]">See all <ArrowRight size={14} /></Link></div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{related.map((p) => <EditorialCard key={p.id} post={p} />)}</div>
    </div></section>}

    <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-2 border-t border-[#d5dbd4] bg-[#fafbf7]/95 px-4 py-2.5 backdrop-blur sm:hidden"><Link to="/newsroom" className="inline-flex items-center gap-1 text-xs font-bold text-[#59665b]"><Newspaper size={14} /> Newsroom</Link><ShareButtons post={post} url={url} /></div>
    <div className="h-16 sm:hidden" />
    <EditorialFooter />
    <style>{`
      .article-body { color: rgba(255,255,255,.86); line-height: 1.85; font-size: 1.075rem; }
      .article-body > p:first-of-type { font-size: 1.2rem; color: rgba(255,255,255,.95); }
      .article-body.has-dropcap > p:first-of-type::first-letter { float: left; font-size: 4.2rem; line-height: .82; font-weight: 900; margin: .35rem .6rem 0 0; color: #BFFE00; }
      .article-body h2 { font-size: 1.65rem; font-weight: 900; margin: 2.4rem 0 .8rem; line-height: 1.2; color: #fff; letter-spacing: -.01em; }
      .article-body h2::before { content: ""; display: block; width: 36px; height: 4px; background: #BFFE00; margin-bottom: .7rem; border-radius: 2px; }
      .article-body h3 { font-size: 1.25rem; font-weight: 800; margin: 1.8rem 0 .6rem; color: #fff; }
      .article-body p { margin: 0 0 1.4rem; }
      .article-body blockquote { position: relative; margin: 2.4rem 0; padding: 1.2rem 1.4rem 1.2rem 3.4rem; font-size: 1.35rem; line-height: 1.45; font-weight: 800; color: #fff; border-left: 4px solid #BFFE00; background: rgba(191,254,0,.04); border-radius: 0 1rem 1rem 0; }
      .article-body blockquote::before { content: "\\201C"; position: absolute; left: .9rem; top: .2rem; font-size: 3.6rem; line-height: 1; color: #BFFE00; font-family: Georgia, serif; }
      .article-body ul, .article-body ol { padding-left: 1.5rem; margin: 1rem 0 1.5rem; }
      .article-body ul { list-style: disc; } .article-body ol { list-style: decimal; }
      .article-body li { margin: .45rem 0; } .article-body li::marker { color: #BFFE00; }
      .article-body img { border-radius: 1rem; max-width: 100%; margin: 2rem auto; display: block; }
      .article-body a { color: #BFFE00; text-decoration: underline; text-underline-offset: 3px; }
      .article-body strong { color: #fff; font-weight: 800; }
      .article-body iframe, .article-body video { border-radius: .75rem; max-width: 100%; margin: 2rem auto; display: block; }
    `}</style>
  </div>;
}
