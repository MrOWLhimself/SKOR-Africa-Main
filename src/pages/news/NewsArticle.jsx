import React, { useEffect, useMemo, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Pin } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SAME_AS } from "@/lib/brand";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import ReportEmbed from "@/components/reports/ReportEmbed";
import NewsletterSignup from "@/components/marketing/NewsletterSignup";
import { HOUSE_AUTHOR, PUBLISHER_LOGO, SITE, altOf, authorName, authorSlugOf, fetchLiveUpdates, fmtDate, fmtTime, getMyNewsroomRole, imageOf, isLive, isMatchReport, publishedAt, readingTime, timeAgo, wordCount } from "@/lib/newsroom";
import { NEWS, NEWS_URL, fetchNewsPool, newsHref, sectionHref, sectionSlugFor, sectionLabelFor, competitionHref, tagHref, authorHref, displayName, readNext, matchHref, clampText, plain, responsiveImage } from "@/lib/news";
import { NewsShell, NewsCard, ShareBar, WhatsAppJoin, NewsLoading, NewsNotFound, MatchVisual, useMatchMini, coverIsLogo as isLogoCover } from "@/components/news/NewsChrome";
import NewsAdSlot from "@/components/news/NewsAdSlot";
import { SHORTCODE_RE, parseAttrs, Widget, MatchCardWidget, PlayerCardWidget, PotmWidget, useMatchBundle } from "@/components/news/NewsWidgets";

const viewsInFlight = new Set();
function readInitialArticle() {
  try { const node = document.getElementById("skor-initial-article"); return node ? JSON.parse(node.textContent) : null; } catch { return null; }
}
const initialArticle = typeof document === "undefined" ? null : readInitialArticle();

// Splits story HTML into top-level blocks and pulls shortcodes out as widgets.
export function storyBlocks(html) {
  if (typeof document === "undefined") return [{ type: "other", html }];
  const box = document.createElement("div");
  box.innerHTML = html;
  const out = [];
  for (const node of Array.from(box.childNodes)) {
    if (node.nodeType === 3) { const t = node.textContent.trim(); if (!t) continue; }
    const outer = node.nodeType === 1 ? node.outerHTML : `<p>${node.textContent}</p>`;
    const text = node.textContent || "";
    const codes = [...text.matchAll(SHORTCODE_RE)];
    if (codes.length) {
      const rest = text.replace(SHORTCODE_RE, "").trim();
      if (rest) out.push({ type: "p", html: outer.replace(SHORTCODE_RE, "") });
      for (const c of codes) out.push({ type: "widget", name: c[1].toLowerCase(), attrs: parseAttrs(c[2]) });
      continue;
    }
    const tag = node.nodeType === 1 ? node.tagName.toLowerCase() : "p";
    // "Source: ..." lines are shown in their own Sources box under the story, not in the body.
    if (/^\s*(sources?|credits?)\s*:/i.test(text) && text.length < 600) { out.push({ type: "source", html: outer, text: text.trim() }); continue; }
    out.push({ type: tag === "p" ? "p" : /^h[2-4]$/.test(tag) ? "h" : "other", html: outer });
  }
  // A closing all-italic note about where the story comes from ("This report is based on interviews with ...")
  // also moves to the Sources box. Only the last two paragraphs are checked, so italics inside the story stay put.
  for (let k = out.length - 1, seen = 0; k >= 0 && seen < 2; k--) {
    const blk = out[k]; if (blk.type === "widget") continue; if (blk.type !== "p") break; seen++;
    const box2 = document.createElement("div"); box2.innerHTML = blk.html; const el = box2.firstElementChild;
    const txt = (el?.textContent || "").trim();
    const italic = el && el.children.length === 1 && /^(EM|I)$/.test(el.children[0].tagName) && el.children[0].textContent.trim() === txt;
    if (italic && txt.length < 600 && /\b(based on|sources?|interviews?|according to|records|reporting by|additional reporting)\b/i.test(txt)) out[k] = { type: "source", html: blk.html, text: txt };
  }
  return out;
}

// Ad and READ NEXT positions. Ads go only after a paragraph, never right after a heading, never inside or
// beside a widget and never next to Player of the Match. Under 300 words: one ad after the lead (plus the end slot).
export function planInserts(blocks, words) {
  const afterOk = (i) => blocks[i]?.type === "p" && blocks[i + 1] && blocks[i + 1].type !== "widget";
  const paras = blocks.map((b, i) => (b.type === "p" ? i : -1)).filter((i) => i >= 0);
  const ads = {};
  const lead = paras.find((i, k) => k >= 1 && afterOk(i)) ?? paras.find((i) => afterOk(i));
  if (lead != null) ads[lead] = "article_after_lead";
  if (words >= 300 && lead != null) {
    let last = paras.indexOf(lead);
    for (const slot of ["article_mid_1", "article_mid_2"]) {
      const pick = paras.slice(last + 4).find((i) => afterOk(i) && !ads[i]);
      if (pick == null) break;
      ads[pick] = slot; last = paras.indexOf(pick);
    }
  }
  const target = Math.floor(blocks.length * 0.4);
  const readNextAt = paras.filter((i) => i >= Math.max(1, target - 2) && !ads[i] && blocks[i + 1]?.type !== "widget").sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0] ?? null;
  return { ads, readNextAt: blocks.length >= 6 ? readNextAt : null };
}

function LiveBlog({ post }) {
  const live = isLive(post);
  const { data: updates = [] } = useQuery({ queryKey: ["live-blog", post.id], queryFn: () => fetchLiveUpdates(post.id), refetchInterval: live ? 20000 : false, staleTime: 10000 });
  if (!updates.length) return null;
  const sorted = [...updates.filter((u) => u.is_pinned), ...updates.filter((u) => !u.is_pinned)];
  return <section aria-label="Live updates" className="sn-w"><h2 className="sn-w-title">{live ? "Live updates" : "As it happened"}</h2>
    {sorted.map((u) => <article key={u.id} id={`update-${u.id}`} style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
      <div style={{ display: "flex", gap: 8, fontSize: 12, color: "var(--mute)" }}>{u.minute_label && <strong style={{ color: "var(--lime)" }}>{u.minute_label}</strong>}{u.is_pinned && <span><Pin size={11} /> Pinned</span>}<time style={{ marginLeft: "auto" }} dateTime={u.created_at}>{fmtTime(u.created_at)}</time></div>
      {u.headline && <h3 style={{ fontSize: 16, fontWeight: 800, margin: "4px 0" }}>{u.headline}</h3>}
      <p style={{ whiteSpace: "pre-line", margin: 0 }}>{u.body}</p>
      {u.image_url && <img src={u.image_url} alt={u.headline || "Live update photo"} loading="lazy" style={{ marginTop: 8, borderRadius: 12, maxHeight: 380, width: "100%", objectFit: "cover" }} />}
    </article>)}
  </section>;
}

function useScrollDepth(postId) {
  const sent = useRef(new Set());
  useEffect(() => {
    if (!postId) return undefined;
    sent.current = new Set();
    const on = () => {
      const h = document.documentElement; const max = h.scrollHeight - h.clientHeight; if (max <= 0) return;
      const pct = (h.scrollTop / max) * 100;
      for (const mark of [25, 50, 75, 100]) if (pct >= mark - 1 && !sent.current.has(mark)) { sent.current.add(mark); trackCustomEvent("news_scroll_depth", { post: postId, depth: mark }); }
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [postId]);
}

function buildSchema({ post, url, image, author, section, sectionUrl, competition, bundle }) {
  const person = author && !author.is_house;
  const authorNode = person ? { "@type": "Person", name: author.display_name, url: `${SITE}${authorHref(author.slug)}`, ...(author.x_handle ? { sameAs: [`https://x.com/${author.x_handle}`] } : {}) } : { "@type": "Organization", name: HOUSE_AUTHOR.display_name, url: `${SITE}${authorHref(HOUSE_AUTHOR.slug)}` };
  const description = post.seo_description || post.subtitle || post.excerpt || clampText(plain(post.content), 155);
  const crumbs = [{ name: "SKOR News", item: NEWS_URL }, { name: section, item: sectionUrl }, ...(competition ? [{ name: displayName(competition.name, competition.display_name), item: `${SITE}${competitionHref(competition)}` }] : []), { name: post.title, item: url }];
  const graph = [{
    "@type": isLive(post) ? "LiveBlogPosting" : "NewsArticle", "@id": `${url}#article`, headline: clampText(post.title, 110), description,
    image: image ? [image] : [PUBLISHER_LOGO], datePublished: publishedAt(post), dateModified: post.updated_at || publishedAt(post), author: [authorNode],
    publisher: { "@type": "NewsMediaOrganization", name: "SKOR Africa", url: SITE, sameAs: SAME_AS, logo: { "@type": "ImageObject", url: PUBLISHER_LOGO, width: 512, height: 512 } },
    mainEntityOfPage: { "@type": "WebPage", "@id": url }, articleSection: section, keywords: (post.tags || []).join(", ") || undefined,
    wordCount: wordCount(post.content), inLanguage: "en", isAccessibleForFree: true,
  }, { "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.item })) }];
  const m = bundle?.match;
  if (m?.home && m?.away) {
    const time = /^\d{2}:\d{2}/.test(m.time || "") && !/^00:00/.test(m.time) ? `T${m.time.slice(0, 5)}:00+01:00` : "";
    graph.push({ "@type": "SportsEvent", "@id": `${SITE}${matchHref(m)}#event`, name: `${m.home} vs ${m.away}`, url: `${SITE}${matchHref(m)}`, startDate: m.date ? `${m.date}${time}` : undefined, sport: "Football",
      eventStatus: "https://schema.org/EventScheduled", location: m.venue && !/a[\s-]?side/i.test(m.venue) ? { "@type": "Place", name: m.venue } : undefined,
      homeTeam: { "@type": "SportsTeam", name: m.home }, awayTeam: { "@type": "SportsTeam", name: m.away }, superEvent: bundle.competition?.name ? { "@type": "SportsEvent", name: bundle.competition.name } : undefined });
    graph[0].about = { "@id": `${SITE}${matchHref(m)}#event` };
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export default function NewsArticle({ preview = false, slugOverride = null }) {
  const params = useParams();
  const slug = slugOverride || params.slug;
  const initial = !preview && (initialArticle?.post?.slug || initialArticle?.post?.id) === slug ? initialArticle : null;
  const { data: desk, isLoading: deskLoading } = useQuery({ queryKey: ["newsroom-my-role"], enabled: preview, retry: false, queryFn: () => getMyNewsroomRole().catch(() => null) });
  const { data: post, isLoading } = useQuery({
    queryKey: [preview ? "newsroom-story-preview" : "news-post", slug], enabled: Boolean(slug && (!preview || desk?.role)), initialData: initial?.post,
    queryFn: async () => {
      const by = (column) => { const r = supabase.from("blog_posts").select("*").eq(column, slug); return (preview ? r : r.ilike("status", "published").or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)).maybeSingle(); };
      const first = await by(preview ? "id" : "slug"); if (first.error) throw first.error; if (first.data) return first.data;
      const second = await by(preview ? "slug" : "id"); if (second.error) throw second.error; return second.data || null;
    },
  });
  const { data: redirect } = useQuery({ queryKey: ["news-redirect", slug], enabled: !preview && !isLoading && post === null, queryFn: async () => (await supabase.from("news_redirects").select("to_path").eq("from_path", `${NEWS}/${slug}`).maybeSingle()).data?.to_path || null });
  const { data: author } = useQuery({ queryKey: ["newsroom-author", authorSlugOf(post)], enabled: Boolean(post), staleTime: 600000, initialData: initial?.author || undefined,
    queryFn: async () => { const { data } = await supabase.from("newsroom_authors").select("*").eq("slug", authorSlugOf(post)).maybeSingle(); return data || { ...HOUSE_AUTHOR, display_name: authorName(post) }; } });
  const { data: competition } = useQuery({ queryKey: ["news-comp", post?.competition_id], enabled: !!post?.competition_id, staleTime: 600000, queryFn: async () => (await supabase.from("competitions").select("id,name,display_name,slug,logo_url").eq("id", post.competition_id).maybeSingle()).data || null });
  const { data: pool = [] } = useQuery({ queryKey: ["news-pool"], staleTime: 60000, enabled: !!post, queryFn: () => fetchNewsPool(400) });
  const { data: bundle } = useMatchBundle(post?.match_id);
  const { data: mini } = useMatchMini(post?.match_id);
  useScrollDepth(post?.id);

  useEffect(() => {
    if (preview || !post?.id) return;
    const key = `skor-news-view:${post.id}`;
    (async () => {
      try {
        if (sessionStorage.getItem(key) === "1" || viewsInFlight.has(post.id)) return;
        viewsInFlight.add(post.id);
        const { error } = await supabase.rpc("record_newsroom_view", { p_post_id: post.id }); if (error) throw error;
        sessionStorage.setItem(key, "1");
      } catch { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } } finally { viewsInFlight.delete(post.id); }
    })();
  }, [post?.id, preview]);

  const published = post && String(post.status || "").toLowerCase() === "published";
  const secSlug = post ? sectionSlugFor(post) : null;
  const section = post ? sectionLabelFor(post) : "News";
  const sectionUrl = `${SITE}${sectionHref(secSlug)}`;
  const cover = post ? imageOf(post) : "";
  const image = cover.startsWith("https://") ? cover : undefined;
  const path = post ? newsHref(post) : NEWS;
  const url = `${SITE}${path}`;
  const report = post ? isMatchReport(post) : false;
  const schema = useMemo(() => (post && published && !preview ? buildSchema({ post, url, image, author, section, sectionUrl, competition, bundle }) : undefined), [post, published, preview, url, image, author, section, sectionUrl, competition, bundle]);
  usePageMeta({
    title: post ? `${clampText(post.seo_title || post.title, 60)} | SKOR News` : undefined,
    description: post ? clampText(post.seo_description || post.subtitle || post.excerpt || plain(post.content), 155) : undefined,
    image, imageAlt: post ? altOf(post) : undefined, url, canonical: url, type: "article", keywords: post?.seo_keywords,
    robots: preview || (!isLoading && !post) ? "noindex,nofollow" : undefined, structuredData: schema,
  });

  const words = post ? wordCount(post.content) : 0;
  const allBlocks = useMemo(() => (post?.content ? storyBlocks(sanitizeHtml(post.content, { scrollTables: true })) : []), [post?.content]);
  const blocks = useMemo(() => allBlocks.filter((b) => b.type !== "source"), [allBlocks]);
  const sources = allBlocks.filter((b) => b.type === "source").map((b) => b.text.replace(/^\s*(sources?|credits?)\s*:\s*/i, ""));
  const plan = useMemo(() => planInserts(blocks, words), [blocks, words]);
  const next = post ? readNext(post, pool) : null;

  if (isLoading || (preview && deskLoading)) return <NewsShell anchorAd={false}><NewsLoading /></NewsShell>;
  if (redirect) { if (typeof window !== "undefined") window.location.replace(redirect); return null; }
  if (!post || (preview && !desk?.role)) return <NewsShell anchorAd={false}><NewsNotFound what="story" /></NewsShell>;

  const tags = (Array.isArray(post.tags) ? post.tags : String(post.tags || "").split(",")).map((t) => String(t).trim()).filter(Boolean);
  const updated = post.updated_at && publishedAt(post) && new Date(post.updated_at) - new Date(publishedAt(post)) > 30 * 60000;
  const compName = competition ? displayName(competition.name, competition.display_name) : null;
  const latest = pool.filter((p) => p.id !== post.id).slice(0, 6);
  const more = competition ? pool.filter((p) => p.id !== post.id && p.competition_id === competition.id).slice(0, 6) : [];
  const coverIsLogo = isLogoCover(post, cover);
  const hasPotmCode = blocks.some((b) => b.type === "widget" && b.name === "potm");
  const featuredPlayer = bundle?.ratings?.[0]?.tp_id;
  const adCtx = { competitionId: post.competition_id || null, tournamentId: post.tournament_id || null, matchId: post.match_id || null };

  const body = [];
  blocks.forEach((b, i) => {
    body.push(b.type === "widget" ? <Widget key={`w${i}`} name={b.name} attrs={b.attrs} /> : <div key={`b${i}`} className="sn-body-block" dangerouslySetInnerHTML={{ __html: b.html }} />);
    if (plan.ads[i]) body.push(<NewsAdSlot key={`ad${i}`} slot={plan.ads[i]} {...adCtx} />);
    if (plan.readNextAt === i && next) body.push(<Link key="rn" to={newsHref(next)} className="sn-readnext" onClick={() => trackCustomEvent("news_read_next_click", { from: post.id, to: next.id })}>{imageOf(next) && <img {...responsiveImage(imageOf(next), "96px")} alt="" loading="lazy" width="96" height="64" />}<div><span>READ NEXT</span><strong>{next.title}</strong></div></Link>);
  });

  return <NewsShell active={sectionHref(secSlug)} anchorAd={false}>
    <div className="sn-wrap is-wide"><div className="sn-article-grid">
      <aside className="sn-rail" aria-label="Match and latest stories"><div className="sn-rail-inner">
        {post.match_id && <MatchCardWidget id={post.match_id} compact />}
        {featuredPlayer && <PlayerCardWidget id={featuredPlayer} />}
        {latest.length > 0 && <div className="sn-panel"><h3>Latest</h3>{latest.map((p) => <Link key={p.id} to={newsHref(p)} style={{ display: "block", padding: "8px 0", borderTop: "1px solid var(--line)", fontSize: 14, fontWeight: 700, lineHeight: 1.35 }}>{p.title}<span style={{ display: "block", fontSize: 11, fontWeight: 400, color: "var(--mute)", marginTop: 2 }}>{timeAgo(publishedAt(p))}</span></Link>)}</div>}
        <NewsAdSlot slot="left_rail" {...adCtx} />
      </div></aside>

      <article className="sn-article" style={{ minWidth: 0 }}>
        <nav aria-label="Breadcrumb"><ol className="sn-crumbs"><li><Link to={NEWS}>SKOR News</Link></li><li>›<Link to={sectionHref(secSlug)}>{section}</Link></li>{competition && <li>›<Link to={competitionHref(competition)}>{compName}</Link></li>}</ol></nav>
        <Link to={sectionHref(secSlug)} className="sn-kicker">{post.is_breaking ? "Breaking · " : ""}{compName && report ? compName : section}</Link>
        {!published && <span className="sn-kicker" style={{ marginLeft: 10, color: "#ffd970" }}>{post.status || "Draft"} · not public{post.review_flag ? ` · ${post.review_flag}` : ""}</span>}
        <h1 className="sn-h1">{post.title}</h1>
        {(post.subtitle || post.excerpt) && <p className="sn-stand">{post.subtitle || post.excerpt}</p>}
        <div className="sn-byline">
          <Link to={authorHref(author?.slug || authorSlugOf(post))} className="sn-byline-who">{author?.photo_url ? <img src={author.photo_url} alt="" width="40" height="40" /> : <span className="sn-avatar">{(author?.display_name || authorName(post))[0]}</span>}<span><strong>{author?.display_name || authorName(post)}</strong><small>{author?.role_title || "SKOR Africa"}</small></span></Link>
          <span className="sn-updated"><time dateTime={publishedAt(post)}>{fmtDate(publishedAt(post), { day: "numeric", month: "short", year: "numeric" })}, {fmtTime(publishedAt(post))}</time>{updated && <> · Updated <time dateTime={post.updated_at}>{fmtDate(post.updated_at, { day: "numeric", month: "short" })}, {fmtTime(post.updated_at)}</time></>} · {readingTime(post)} min read</span>
          <div style={{ marginLeft: "auto" }}><ShareBar post={post} url={url} path={path} /></div>
        </div>
        {post.match_id && mini && (report || coverIsLogo) ? <figure className="sn-hero-fig is-match"><MatchVisual m={mini} size="hero" /></figure>
          : cover ? <figure className={`sn-hero-fig ${coverIsLogo ? "is-logo" : ""}`}><div className="sn-hero-frame" style={{ "--sn-bg": `url("${String(cover).replace(/"/g, "%22")}")` }}><img {...responsiveImage(cover, "(max-width: 800px) 100vw, 760px")} alt={altOf(post)} width="1024" height="576" loading="eager" fetchPriority="high" decoding="async" /></div>{(post.cover_image_alt || post.cover_image_credit) && !coverIsLogo && <figcaption>{post.cover_image_alt}{post.cover_image_credit ? <span> · Photo: {post.cover_image_credit}</span> : ""}</figcaption>}</figure> : null}
        {post.correction_note && <aside className="sn-correction"><strong>Correction{post.corrected_at ? ` · ${fmtDate(post.corrected_at)}` : ""}:</strong> {post.correction_note}</aside>}
        {post.youtube_video_id && <div style={{ aspectRatio: "16/9", marginTop: 20, borderRadius: 16, overflow: "hidden" }}><iframe title={`${post.title} video`} src={`https://www.youtube-nocookie.com/embed/${post.youtube_video_id}?rel=0`} style={{ width: "100%", height: "100%", border: 0 }} loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>}
        {post.is_live_blog && <LiveBlog post={post} />}
        <div className="sn-body">{body}</div>
        {(sources.length > 0 || (post.source_name && post.source_type && post.source_type !== "skor_original" && post.source_type !== "verified_match_news")) && <aside className="sn-sources" aria-label="Sources"><h2>Sources</h2><ul>{sources.map((t, i) => <li key={i}>{t}</li>)}{post.source_name && post.source_type !== "skor_original" && post.source_type !== "verified_match_news" && <li>{post.source_url ? <a href={post.source_url} target="_blank" rel="noopener noreferrer">{post.source_name}</a> : post.source_name}</li>}</ul></aside>}
        {post.report_id && <ReportEmbed reportId={post.report_id} />}
        {post.match_id && !hasPotmCode && <PotmWidget id={post.match_id} />}
        <NewsAdSlot slot="article_end" {...adCtx} />
        {tags.length > 0 && <nav className="sn-tags" aria-label="Tags">{tags.map((t) => <Link key={t} to={tagHref(t)}>{t}</Link>)}</nav>}
        <WhatsAppJoin />
        <p className="sn-edlinks"><Link to="/editorial-policy">Editorial standards</Link> · <Link to="/editorial-policy#corrections">Corrections</Link> · <Link to="/report-error">Report an error</Link>{post.match_id ? <> · <Link to={`${NEWS}/how-skor-ratings-work`}>How SKOR Ratings work</Link></> : null}</p>
        {author && !author.is_house && <div className="sn-profile sn-authorbox"><Link to={authorHref(author.slug)} className="sn-authorbox-pic">{author.photo_url ? <img src={author.photo_url} alt={author.display_name} width="72" height="72" loading="lazy" /> : <span className="sn-avatar">{author.display_name[0]}</span>}</Link><div><Link to={authorHref(author.slug)}><strong>{author.display_name}</strong></Link>{author.bio && <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--soft)" }}>{author.bio}</p>}</div></div>}
        <div className="sn-panel" style={{ marginTop: 20 }}><h3>The SKOR News briefing</h3><NewsletterSignup source="news_article" /></div>
      </article>

      <aside className="sn-rail" aria-label="Advertisement"><div className="sn-rail-inner"><NewsAdSlot slot="rail_top" {...adCtx} /><NewsAdSlot slot="rail_sticky" {...adCtx} /></div></aside>
    </div>

    {more.length > 0 && <section className="sn-block" style={{ marginTop: 0 }}><div className="sn-block-head"><h2>More from {compName}</h2><Link to={competitionHref(competition)} className="sn-see">See all →</Link></div><div className="sn-grid is-3">{more.map((p) => <NewsCard key={p.id} post={p} />)}</div></section>}
    </div>
  </NewsShell>;
}
