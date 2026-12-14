// Shared Newsroom helpers: canonical sections, story formatting, desk roles and data calls.
import { supabase } from "@/lib/supabase";
import { skor } from "@/api/skorClient";

export const SITE = "https://skor.africa";
export const HOUSE_AUTHOR = { slug: "skor-africa-newsroom", display_name: "SKOR Africa Newsroom", is_house: true };
export const PUBLISHER_LOGO = `${SITE}/icon-512.png`;

// Canonical sections, kept in step with private.newsroom_section() in the database.
export const SECTIONS = [
  "News", "Match Reports", "Football", "Campus Sports", "Grassroots", "Features", "Interviews",
  "Clubs", "Data & Records", "Basketball", "Athletics", "Transfers", "Women's Sport", "International", "GATIG", "WAUG",
];
export const MATCH_SOURCES = ["verified_match_news", "verified_match_data", "official_data"];

export const slugify = (v) => String(v || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const sectionSlug = (s) => slugify(s);
export const sectionFromSlug = (slug) => SECTIONS.find((s) => sectionSlug(s) === slug) || null;

export function sectionOf(p = {}) {
  const raw = `${p.newsroom_section || ""} ${p.category || ""}`;
  if (MATCH_SOURCES.includes(String(p.source_type || "").toLowerCase()) || /match report/i.test(raw)) return "Match Reports";
  if (SECTIONS.includes(p.newsroom_section)) return p.newsroom_section;
  const rules = [[/gatig/i, "GATIG"], [/waug/i, "WAUG"], [/(campus|university|varsity|nuga)/i, "Campus Sports"], [/grassroots/i, "Grassroots"], [/basketball/i, "Basketball"], [/athletics/i, "Athletics"], [/interview/i, "Interviews"], [/(feature|spotlight|athlete stor|profile)/i, "Features"], [/club/i, "Clubs"], [/(data|record|stat)/i, "Data & Records"], [/international/i, "International"], [/transfer/i, "Transfers"], [/women/i, "Women's Sport"], [/football/i, "Football"]];
  for (const [re, s] of rules) if (re.test(raw)) return s;
  return "News";
}

export const isMatchReport = (p) => sectionOf(p) === "Match Reports";
export const imageOf = (p) => p?.cover_image || p?.cover_image_url || "";
export const altOf = (p) => p?.cover_image_alt || p?.title || "";
export const hrefOf = (p) => `/blog/${p?.slug || p?.id}`;
export const publishedAt = (p) => p?.published_at || p?.created_at;
export const authorName = (p) => {
  const a = String(p?.author || p?.author_name || "").trim();
  return !a || /^sk[oô]r africa( newsroom| match centre)?$/i.test(a) ? HOUSE_AUTHOR.display_name : a;
};
export const authorSlugOf = (p) => p?.author_slug || HOUSE_AUTHOR.slug;
// Small numbers make a page look empty; show reads only once a story has real reach.
export const showViews = (p) => Number(p?.view_count || 0) >= 50;
export const isBreaking = (p, now = Date.now()) => Boolean(p?.is_breaking) && (!p?.breaking_until || new Date(p.breaking_until).getTime() > now) && now - new Date(publishedAt(p) || 0).getTime() < 3 * 86400000;
export const isLive = (p) => Boolean(p?.is_live_blog) && !p?.live_blog_ended_at;
export const wordCount = (html) => String(html || "").replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
export const readingTime = (p) => p?.reading_time || Math.max(1, Math.round(wordCount(p?.content) / 220));

export function timeAgo(value, now = Date.now()) {
  if (!value) return "";
  const diff = Math.max(0, now - new Date(value).getTime());
  const m = Math.round(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export const fmtDate = (v, opts = { day: "numeric", month: "long", year: "numeric" }) => (v ? new Date(v).toLocaleDateString("en-GB", { ...opts, timeZone: "Africa/Lagos" }) : "");
export const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }) : "");

export const LIST_COLUMNS = "id,slug,title,subtitle,excerpt,cover_image,cover_image_url,cover_image_alt,newsroom_section,category,source_type,source_name,author,author_name,author_slug,reading_time,view_count,published_at,created_at,updated_at,is_featured,featured_rank,is_trending,is_breaking,breaking_until,is_live_blog,live_blog_ended_at,competition_id,tournament_id,match_id,tags,game_id,status,report_id";

export async function fetchStories({ section, competitionId, authorSlug, limit = 150 } = {}) {
  let q = supabase.from("blog_posts").select(LIST_COLUMNS).ilike("status", "published").not("slug", "is", null);
  if (section) q = q.eq("newsroom_section", section);
  if (competitionId) q = q.eq("competition_id", competitionId);
  if (authorSlug) q = authorSlug === HOUSE_AUTHOR.slug ? q.or(`author_slug.eq.${authorSlug},author_slug.is.null`) : q.eq("author_slug", authorSlug);
  const { data, error } = await q.order("published_at", { ascending: false, nullsFirst: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchMatchesById(ids = []) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const out = {};
  for (let i = 0; i < list.length; i += 100) {
    const { data } = await supabase.from("matches").select("id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,home_penalty_score,away_penalty_score,status,match_date,match_time,round_name,group_name,venue,man_of_match_name,tournament_id,competition_id").in("id", list.slice(i, i + 100));
    for (const m of data || []) out[m.id] = m;
  }
  return out;
}

export async function fetchCompetitions(ids = []) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const { data } = await supabase.from("competitions").select("id,name,slug,logo_url").in("id", list.slice(0, 200));
  return Object.fromEntries((data || []).map((c) => [c.id, c]));
}

export async function fetchAuthors() {
  const { data } = await supabase.from("newsroom_authors").select("*").order("is_house", { ascending: false });
  return data || [];
}

// ── Desk (staff) calls ─────────────────────────────────────────────────────────
const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message || "The newsroom request failed");
  return data;
};
export const getMyNewsroomRole = () => rpc("newsroom_my_role");
export const listNewsroomStaff = () => rpc("newsroom_staff_list");
export const setNewsroomStaff = (email, role, authorSlug) => rpc("newsroom_staff_set", { p_email: email, p_role: role || null, p_author_slug: authorSlug || null });
export const saveNewsroomAuthor = (data) => rpc("newsroom_author_save", { p_data: data });
export const saveLiveUpdate = (postId, data, id = null) => rpc("newsroom_live_update", { p_post_id: postId, p_data: data, p_id: id, p_delete: false });
export const deleteLiveUpdate = (postId, id) => rpc("newsroom_live_update", { p_post_id: postId, p_data: {}, p_id: id, p_delete: true });

export async function fetchLiveUpdates(postId) {
  const { data, error } = await supabase.from("blog_live_updates").select("*").eq("post_id", postId).order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  return data || [];
}

// WAUG stories keep their own guarded desk; everything else goes through the role-checked save.
export async function saveStory(id, post, socialOptions) {
  if (post?.game_id) {
    const res = await skor.functions.invoke("saveNewsroomPost", { id: id || null, post });
    return res?.post || res?.data?.post || res?.data || res;
  }
  if (socialOptions !== undefined) return rpc("newsroom_save_social_post", { p_id: id || null, p_post: post, p_options: socialOptions });
  return rpc("newsroom_save_post", { p_id: id || null, p_post: post });
}
export async function deleteStory(post) {
  if (post?.game_id) return skor.functions.invoke("deleteNewsroomPost", { id: post.id });
  return rpc("newsroom_delete_post", { p_id: post.id });
}

// Rebuild generated match reports (longer copy, context) in small batches.
export async function rebuildMatchReports(onProgress) {
  let offset = 0, ok = 0, failed = 0, total = 0;
  for (let guard = 0; guard < 60; guard++) {
    const { data, error } = await supabase.functions.invoke("publish-match-report-v2", { body: { rebuild_all: true, offset, limit: 8 } });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || "Report rebuild failed");
    const r = data.data;
    total = r.total; offset = r.next_offset;
    ok += r.results.filter((x) => x.ok).length; failed += r.results.filter((x) => !x.ok).length;
    onProgress?.({ done: offset, total, ok, failed });
    if (r.done || !r.results.length) break;
  }
  return { total, ok, failed };
}

// ── Editorial checks (shown in the editor; required checks block publishing) ─────
export function editorialChecks(form) {
  const words = wordCount(form.content);
  const report = isMatchReport(form);
  const desc = (form.seo_description || form.excerpt || "").trim();
  const tags = Array.isArray(form.tags) ? form.tags : String(form.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
  return [
    { key: "title", label: "Headline of 20 to 110 characters", ok: (form.title || "").trim().length >= 20 && (form.title || "").trim().length <= 110, required: true },
    { key: "excerpt", label: "Summary of at least 80 characters", ok: desc.length >= 80, required: true },
    { key: "image", label: "Cover image", ok: Boolean(form.cover_image || form.cover_image_url), required: true },
    { key: "alt", label: "Image description (alt text)", ok: !(form.cover_image || form.cover_image_url) || (form.cover_image_alt || "").trim().length >= 8, required: true },
    { key: "words", label: report ? "At least 150 words" : "At least 300 words", ok: words >= (report ? 150 : 300), required: true },
    { key: "section", label: "Newsroom section", ok: SECTIONS.includes(form.newsroom_section), required: true },
    { key: "tags", label: "Two or more tags", ok: tags.length >= 2, required: false },
    { key: "seo_title", label: "SEO title under 65 characters", ok: (form.seo_title || form.title || "").length <= 65, required: false },
    { key: "links", label: "Linked to a competition, club, player or match", ok: Boolean(form.competition_id || form.club_id || form.player_id || form.match_id), required: false },
    { key: "credit", label: "Photo credit", ok: !(form.cover_image || form.cover_image_url) || Boolean((form.cover_image_credit || "").trim()), required: false },
  ];
}
