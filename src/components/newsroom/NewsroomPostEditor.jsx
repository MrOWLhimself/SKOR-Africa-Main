import { MediaLibraryPicker } from '@/components/media/MediaLibrary';
import { StorySocialOptions } from './NewsroomSocial';
import React, { useState, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { SECTIONS, editorialChecks, fetchAuthors, saveStory, wordCount as countWords } from "@/lib/newsroom";
import { useNewsroomDesk, canPublish } from "@/components/newsroom/NewsroomDeskGate";
import NewsroomLiveBlogPanel from "@/components/newsroom/NewsroomLiveBlogPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  X, ArrowLeft, Save, Globe, Eye, Image as ImageIcon,
  Zap, Clock, Tag, Search, Twitter, AlertCircle, CheckCircle2, Maximize2, Minimize2, Send, CalendarClock, Radio
} from "lucide-react";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { RESERVED } from "@/lib/news";
import NewsroomArticleEditor from "./NewsroomArticleEditor";
import { toast } from "sonner";

// ── Constants ─────────────────────────────────────────────────────────────────

const CATEGORIES = [
  "News", "Match Report", "Player Feature", "Transfer News", "Interview",
  "Announcement", "Editorial", "Competition Update", "Press Release",
  "Sponsor Story", "Campus Football", "Grassroots", "Women’s Sports", "Basketball", "Athletics",
  "GATIG", "International Sports", "Rankings", "Club News"
];

const STATUSES = ["Draft", "Review", "Scheduled", "Published", "Archived"];
const normStatus = (v) => { const x = String(v || "Draft").toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };
const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); if (Number.isNaN(d.getTime())) return ""; const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

const EMPTY_POST = {
  title: "", subtitle: "", slug: "", excerpt: "", content: "",
  cover_image: "", cover_image_alt: "", cover_image_credit: "", category: "News", status: "Draft",
  tags: "", author_slug: "",
  seo_title: "", seo_description: "", seo_keywords: "",
  featured_competition: "", featured_player: "", featured_club: "",
  newsroom_section: "News", source_type: "skor_original", source_name: "", source_url: "",
  competition_id: "", match_id: "", club_id: "", player_id: "", report_id: "", published_at: "",
  is_breaking: false, breaking_until: "", is_live_blog: false, live_blog_ended_at: "", correction_note: "",
  youtube_url: "", youtube_video_id: "",
  is_featured: false, is_trending: false, featured_rank: "", game_id: "",
  is_pinned: false, pinned_until: "", priority: "normal",
};

function generateSlug(title) {
  return title.toLowerCase().trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 80);
}

function getYouTubeVideoId(value) {
  try { const u = new URL(value); return u.searchParams.get("v") || u.pathname.split("/").filter(Boolean).pop() || ""; } catch { return ""; }
}

function calcReadingTime(html) {
  return Math.max(1, Math.round(countWords(html) / 200));
}

function seoScore(post) {
  let score = 0;
  if (post.title?.length >= 20) score += 20;
  if (post.seo_description?.length >= 80 || post.excerpt?.length >= 80) score += 20;
  if (post.cover_image) score += 20;
  // tags may arrive as a real array (from the database) or a comma-separated
  // string (from the editor's own form state) -- handle both so this never
  // throws regardless of which shape it's given.
  const tagCount = Array.isArray(post.tags)
    ? post.tags.length
    : (post.tags?.split(",").filter(t => t.trim()).length || 0);
  if (tagCount >= 2) score += 15;
  if (post.slug) score += 10;
  if (post.author) score += 5;
  if (post.subtitle) score += 10;
  return score;
}

// tags is stored in the database as a real array column, but this editor's
// UI works with a single comma-separated text input. Normalize once here
// when loading a post, and convert back to an array once at save time,
// so every .split(",") call in the rest of this file can safely assume
// form.tags is always a string.
function tagsArrayToString(tags) {
  if (Array.isArray(tags)) return tags.join(", ");
  return tags || "";
}

function tagsStringToArray(tags) {
  if (Array.isArray(tags)) return tags;
  return (tags || "").split(",").map(t => t.trim()).filter(Boolean);
}

// ── Main Editor ───────────────────────────────────────────────────────────────

export default function NewsroomPostEditor({ post, onSaved, onCancel }) {
  const backupKey = `skor-newsroom-draft:${post?.id || "new"}`;
  const [form, setForm] = useState(() => {
    const initial = { ...EMPTY_POST, ...Object.fromEntries(Object.entries(post || {}).map(([k, v]) => [k, v ?? EMPTY_POST[k] ?? v])), status: normStatus(post?.status), tags: tagsArrayToString(post?.tags) };
    try {
      const saved = window.localStorage.getItem(backupKey);
      return saved ? { ...initial, ...JSON.parse(saved) } : initial;
    } catch { return initial; }
  });
  const [coverLibrary,setCoverLibrary]=useState(false);
  const [socialOptions, setSocialOptions] = useState({});
  const [socialReady, setSocialReady] = useState(!post?.id);
  const [activeTab, setActiveTab] = useState("write");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const desk = useNewsroomDesk();
  const role = desk?.role || "writer";
  const editorRole = canPublish(role);
  const [gate, setGate] = useState(null);
  const { data: authors = [] } = useQuery({ queryKey: ["newsroom-authors"], queryFn: fetchAuthors, staleTime: 300000 });
  const { data: reportOptions = [] } = useQuery({ queryKey: ["newsroom-editor-reports"], staleTime: 300000, queryFn: async () => { const { data } = await supabase.from("report_documents").select("id,title,competition_id").eq("status", "published").order("published_at", { ascending: false }).limit(200); return data || []; } });
  const { data: competitions = [] } = useQuery({ queryKey: ["newsroom-editor-competitions"], staleTime: 600000, queryFn: async () => { const { data } = await supabase.from("competitions").select("id,name").order("name").limit(500); return data || []; } });
  useEffect(() => {
    if (!post?.id) return;
    let alive = true;
    supabase.from('social_post_options').select('options').eq('post_id', post.id).maybeSingle().then(({data,error}) => {
      if (!alive) return;
      if (error) { toast.error('Could not load social sharing preferences'); return; }
      setSocialOptions(data?.options || {}); setSocialReady(true);
    });
    return () => { alive = false; };
  }, [post?.id]);
  const writerLocked = role === "writer" && form.id && !["Draft", "Review"].includes(normStatus(form.status));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { window.localStorage.setItem(backupKey, JSON.stringify(form)); } catch { /* storage can be unavailable */ }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [backupKey, form]);

  const update = useCallback((field, value) => {
    setForm(prev => {
      const next = { ...prev, [field]: value };
      // Auto-slug from title (only for new posts)
      if (field === "title" && !post?.id) {
        next.slug = generateSlug(value);
      }
      return next;
    });
  }, [post?.id]);

  const checks = editorialChecks(form);
  const failing = checks.filter((c) => c.required && !c.ok);

  const handleSave = async (requested, { force = false } = {}) => {
    if (!form.title?.trim()) { toast.error("Add a headline before saving."); return; }
    if (RESERVED.has(generateSlug(form.slug || form.title))) { toast.error(`"${generateSlug(form.slug || form.title)}" is reserved for a SKOR News page. Choose another web address.`); setActiveTab("seo"); return; }
    let nextStatus = requested || normStatus(form.status) || "Draft";
    if (role === "writer" && !["Draft", "Review"].includes(nextStatus)) nextStatus = "Review";
    const goingLive = ["Published", "Scheduled"].includes(nextStatus);
    if ((goingLive || nextStatus === "Review") && failing.length && !force) { setGate({ status: nextStatus }); return; }
    if (nextStatus === "Scheduled" && !(form.published_at && new Date(form.published_at) > new Date())) { toast.error("Pick a future publish time to schedule this story."); setActiveTab("settings"); return; }

    setSaving(true);
    const cover = form.cover_image || form.cover_image_url || "";
    const payload = {
      title: form.title.trim(), subtitle: form.subtitle?.trim() || "", slug: generateSlug(form.slug || form.title),
      excerpt: form.excerpt?.trim() || "", content: form.content || "",
      cover_image: cover, cover_image_url: cover, cover_image_alt: form.cover_image_alt?.trim() || null, cover_image_credit: form.cover_image_credit?.trim() || null,
      category: form.category || "News", newsroom_section: form.newsroom_section || "News", status: nextStatus,
      tags: tagsStringToArray(form.tags), author_slug: form.author_slug || null,
      seo_title: form.seo_title?.trim() || "", seo_description: form.seo_description?.trim() || "", seo_keywords: form.seo_keywords?.trim() || "",
      featured_competition: form.featured_competition?.trim() || "", featured_player: form.featured_player?.trim() || "", featured_club: form.featured_club?.trim() || "",
      published_at: form.published_at ? new Date(form.published_at).toISOString() : (nextStatus === "Published" ? new Date().toISOString() : null),
      competition_id: form.competition_id || null, match_id: form.match_id?.trim() || null, club_id: form.club_id || null, player_id: form.player_id || null,
      // Only send the report link when this story's record carries it or the editor changed it, so saving a story
      // loaded without the column never clears a link.
      ...(post?.report_id !== undefined || form.report_id ? { report_id: form.report_id || null } : {}),
      source_type: form.source_type || "skor_original", source_name: form.source_name?.trim() || null, source_url: form.source_url?.trim() || null,
      youtube_url: form.youtube_url?.trim() || null, youtube_video_id: getYouTubeVideoId(form.youtube_url || "") || null,
      is_featured: Boolean(form.is_featured), is_trending: Boolean(form.is_trending),
      featured_rank: form.featured_rank === "" || form.featured_rank == null ? null : Number(form.featured_rank),
      is_breaking: Boolean(form.is_breaking), breaking_until: form.is_breaking && form.breaking_until ? new Date(form.breaking_until).toISOString() : null,
      is_live_blog: Boolean(form.is_live_blog), live_blog_ended_at: form.live_blog_ended_at || null,
      correction_note: form.correction_note?.trim() || null,
      ...(editorRole ? { is_pinned: Boolean(form.is_pinned), pinned_until: form.is_pinned && form.pinned_until ? new Date(form.pinned_until).toISOString() : null, priority: ["low", "normal", "high"].includes(form.priority) ? form.priority : "normal" } : {}),
      ...(form.game_id ? { game_id: form.game_id.trim(), author: form.author || "SKOR Africa", reading_time: calcReadingTime(form.content) } : {}),
    };

    try {
      if (editorRole && !form.game_id && !socialReady) throw new Error('Wait for social preferences to load before saving.');
      const saved = await saveStory(form.id || null, payload, editorRole && !form.game_id ? socialOptions : undefined);
      const savedPost = saved?.id ? saved : saved?.post || null;
      try { window.localStorage.removeItem(backupKey); } catch { /* storage can be unavailable */ }
      const finalStatus = normStatus(savedPost?.status || nextStatus);
      toast.success(finalStatus === "Published" ? "Story published." : finalStatus === "Scheduled" ? "Story scheduled." : finalStatus === "Review" ? "Sent to the editors for review." : "Draft saved.");
      setGate(null);
      onSaved(savedPost);
    } catch (error) {
      console.error("Newsroom post save failed", error);
      toast.error(/duplicate|unique|slug/i.test(error?.message || "") ? "That URL slug is already in use. Change the slug and try again." : (error?.message || "The story could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const res = await skor.integrations.Core.UploadFile({ file });
      const url = res?.file_url || res?.data?.file_url;
      if (url) update("cover_image", url);
    } catch (error) { toast.error(error.message || "Upload failed"); }
    finally { setUploading(false); }
  };

  const handleGenerateAI = async () => {
    if (!form.title) return;
    setAiLoading(true);
    const res = await skor.integrations.Core.InvokeLLM({
      prompt: `You are a professional sports journalist for SKÔR Africa, a football platform covering Nigerian and African grassroots football. Write a complete, engaging sports article for the following:

Title: "${form.title}"
Article Type: ${form.category}
${form.excerpt ? `Context: ${form.excerpt}` : ""}

Write a full article with:
- A compelling opening paragraph
- 3-5 body paragraphs with sports journalism style
- Match/player context if relevant
- A strong closing paragraph

Use HTML formatting: <h2> for subheadings, <p> for paragraphs, <strong> for emphasis, <blockquote> for quotes. Keep it professional and engaging. Aim for 400-600 words.`,
    });
    if (res) {
      const content = typeof res === "string" ? res : res.response || "";
      update("content", content);
    }
    setAiLoading(false);
  };

  const score = seoScore(form);
  const scoreColor = score >= 70 ? "text-green-400" : score >= 40 ? "text-yellow-400" : "text-red-400";

  const TABS = [
    { id: "write", label: "Write" },
    { id: "seo", label: "SEO & Preview" },
    ...(editorRole && !form.game_id ? [{ id: "social", label: "Social sharing" }] : []),
    { id: "settings", label: "Settings" },
    ...(form.is_live_blog ? [{ id: "live", label: "Live updates" }] : []),
  ];

  const wordCount = countWords(form.content);
  const charCount = (form.content?.replace(/<[^>]+>/g, "") || "").length;

  return (
    <div className={`bg-background flex flex-col ${isFullscreen ? "fixed inset-0 z-50" : "min-h-screen"}`}>
      {/* Top bar */}
      <div className="border-b border-border bg-card px-4 py-3 flex items-center gap-3 sticky top-0 z-40">
        {!isFullscreen && (
          <>
            <Button variant="ghost" size="sm" onClick={onCancel} className="gap-2 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <div className="h-5 w-px bg-border" />
          </>
        )}
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
          normStatus(form.status) === "Published" ? "bg-green-500/15 text-green-400 border-green-500/20" : normStatus(form.status) === "Review" ? "bg-yellow-500/15 text-yellow-400 border-yellow-500/20" : "bg-zinc-500/15 text-zinc-400 border-zinc-500/20"
        }`}>{normStatus(form.status) === "Review" ? "In review" : normStatus(form.status)}</span>
        {form.review_flag && <span className="text-xs font-bold px-2 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30" title="The report generator held this story for an editor">Needs editor: {String(form.review_flag).replace(/_/g, " ")}</span>}
        <button onClick={() => setActiveTab("seo")} className={`text-xs font-semibold ${failing.length ? "text-amber-400" : "text-green-400"}`}>{failing.length ? `${failing.length} checks to fix` : "Ready to publish"}</button>
        {form.is_breaking && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white">BREAKING</span>}
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          SEO: <span className={`font-bold ${scoreColor}`}>{score}/100</span>
        </span>
        {form.content && (
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="w-3 h-3" /> {calcReadingTime(form.content)} min read · {wordCount.toLocaleString()} words
          </span>
        )}
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost" size="sm"
            onClick={() => setIsFullscreen(f => !f)}
            className="text-muted-foreground hidden md:flex"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen editor"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleSave("Draft")} disabled={saving || writerLocked} className="gap-1.5">
            <Save className="w-3.5 h-3.5" /> Save draft
          </Button>
          {form.id && (
            <a href={`/news/preview/${encodeURIComponent(form.id)}`} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="gap-1.5"><Eye className="w-3.5 h-3.5" /> Preview</Button>
            </a>
          )}
          {!editorRole ? (
            <Button size="sm" onClick={() => handleSave("Review")} disabled={saving || !form.title || writerLocked} className="bg-primary text-primary-foreground gap-1.5">
              <Send className="w-3.5 h-3.5" /> {saving ? "Sending..." : "Send for review"}
            </Button>
          ) : form.published_at && new Date(form.published_at) > new Date() && normStatus(form.status) !== "Published" ? (
            <Button size="sm" onClick={() => handleSave("Scheduled")} disabled={saving || !form.title} className="bg-primary text-primary-foreground gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" /> {saving ? "Scheduling..." : "Schedule"}
            </Button>
          ) : (
            <Button size="sm" onClick={() => handleSave("Published")} disabled={saving || !form.title} className="bg-primary text-primary-foreground gap-1.5">
              <Globe className="w-3.5 h-3.5" /> {saving ? "Publishing..." : normStatus(form.status) === "Published" ? "Update" : "Publish"}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Main editor */}
        <div className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-4xl mx-auto px-6 py-8">
            {/* Tab switcher */}
            <div className="flex gap-1 border-b border-border mb-8">
              {TABS.map(t => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                    activeTab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >{t.label}</button>
              ))}
            </div>

            {/* ── WRITE TAB ── */}
            {activeTab === "write" && (
              <div className="space-y-6">
                {writerLocked && <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">This story is with the editors. Ask an editor to make further changes.</div>}
                {/* Section and type */}
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={SECTIONS.includes(form.newsroom_section) ? form.newsroom_section : "News"} onValueChange={v => update("newsroom_section", v)}>
                    <SelectTrigger className="h-7 w-auto bg-[#BFFE00] border-0 text-black text-xs font-black gap-1.5"><SelectValue /></SelectTrigger>
                    <SelectContent>{SECTIONS.map(c => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={form.category} onValueChange={v => update("category", v)}>
                    <SelectTrigger className="h-7 w-auto bg-primary/10 border-primary/20 text-primary text-xs font-bold gap-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map(c => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                {/* Title */}
                <div>
                  <textarea
                    value={form.title}
                    onChange={e => update("title", e.target.value)}
                    placeholder="Write your headline here..."
                    className="w-full bg-transparent border-none outline-none resize-none font-heading text-4xl md:text-5xl placeholder:text-muted-foreground/30 text-foreground leading-tight"
                    rows={2}
                  />
                </div>

                {/* Subtitle */}
                <textarea
                  value={form.subtitle || ""}
                  onChange={e => update("subtitle", e.target.value)}
                  placeholder="Standfirst: one or two sentences that tell the reader why this story matters..."
                  className="w-full bg-transparent border-none outline-none resize-none text-xl text-muted-foreground placeholder:text-muted-foreground/30 leading-relaxed"
                  rows={2}
                />

                {/* Author + Date row */}
                <div className="flex items-center gap-4 pb-4 border-b border-border/50 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">
                      {((authors.find(a => a.slug === (form.author_slug || desk?.author_slug))?.display_name) || "S")[0].toUpperCase()}
                    </div>
                    <select
                      value={form.author_slug || desk?.author_slug || "skor-africa-newsroom"}
                      onChange={e => update("author_slug", e.target.value)}
                      disabled={role === "writer"}
                      className="bg-transparent border-none outline-none text-sm font-medium text-foreground"
                      aria-label="Byline"
                    >
                      {(authors.length ? authors : [{ slug: "skor-africa-newsroom", display_name: "SKOR Africa Newsroom" }]).map(a => <option key={a.slug} value={a.slug} className="bg-background">{a.display_name}</option>)}
                    </select>
                  </div>
                  <span>·</span>
                  <span>{new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
                  {form.content && <><span>·</span><span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {calcReadingTime(form.content)} min read</span></>}
                </div>

                <Button type="button" variant="outline" onClick={()=>setCoverLibrary(true)}>Choose cover from media library</Button>
                <MediaLibraryPicker open={coverLibrary} onClose={()=>setCoverLibrary(false)} onSelect={item=>{update("cover_image",item.url);update("cover_image_alt",item.alt_text||"");update("cover_image_credit",item.credit||"");}}/>
                {/* Cover image */}
                <div>
                  {form.cover_image ? (
                    <div className="relative rounded-2xl overflow-hidden group">
                      <img src={form.cover_image} alt="Cover" className="w-full h-72 object-cover" />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all" />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => update("cover_image", "")}
                        className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> Remove
                      </Button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-52 rounded-2xl border-2 border-dashed border-border hover:border-primary/50 transition-colors cursor-pointer bg-secondary/30 group">
                      <ImageIcon className="w-8 h-8 text-muted-foreground mb-3 group-hover:text-primary transition-colors" />
                      <p className="text-sm font-medium text-muted-foreground group-hover:text-foreground">{uploading ? "Uploading..." : "Click to add cover image"}</p>
                      <p className="text-xs text-muted-foreground/60 mt-1">Recommended: 1200×630px</p>
                      <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} disabled={uploading} />
                    </label>
                  )}
                </div>

                {form.cover_image && <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
                  <div><Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Image description (alt text)</Label><Input value={form.cover_image_alt || ""} onChange={e => update("cover_image_alt", e.target.value)} maxLength={160} placeholder="What is in the photo? e.g. NASES captain lifts the trophy at Oye Campus" className="mt-2 bg-secondary border-border text-sm" /></div>
                  <div><Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Photo credit</Label><Input value={form.cover_image_credit || ""} onChange={e => update("cover_image_credit", e.target.value)} maxLength={80} placeholder="e.g. SKOR Media / A. Bello" className="mt-2 bg-secondary border-border text-sm" /></div>
                </div>}

                {/* Excerpt */}
                <div>
                  <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Article Excerpt</Label>
                  <Textarea
                    value={form.excerpt || ""}
                    onChange={e => update("excerpt", e.target.value)}
                    placeholder="A short compelling summary shown in article cards and social previews..."
                    className="mt-2 bg-secondary border-border resize-none h-20 text-sm"
                  />
                </div>

                {/* AI Generate button */}
                <div className="flex items-center justify-between">
                  <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Article Content</Label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleGenerateAI}
                    disabled={aiLoading || !form.title}
                    className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {aiLoading ? "Generating..." : "AI Generate"}
                  </Button>
                </div>

                {/* Rich text editor */}
                <div className="rounded-xl overflow-hidden border border-border quill-dark-wrapper">
                  <NewsroomArticleEditor
                    value={form.content || ""}
                    onChange={value => update("content", value)}
                    readOnly={writerLocked}
                  />
                  {/* Word count footer */}
                  <div className="flex items-center justify-between px-4 py-2 border-t border-border bg-secondary/30 text-xs text-muted-foreground">
                    <span>{wordCount.toLocaleString()} words · {charCount.toLocaleString()} characters</span>
                    <span>{calcReadingTime(form.content)} min read</span>
                  </div>
                </div>

                {/* Tags */}
                <div>
                  <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide flex items-center gap-1.5">
                    <Tag className="w-3 h-3" /> Tags
                  </Label>
                  <Input
                    value={form.tags || ""}
                    onChange={e => update("tags", e.target.value)}
                    placeholder="football, nigeria, campus, tournament, TASUED..."
                    className="mt-2 bg-secondary border-border text-sm"
                  />
                  {form.tags && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {form.tags.split(",").map(t => t.trim()).filter(Boolean).map(tag => (
                        <span key={tag} className="px-2 py-0.5 rounded-full text-xs bg-primary/10 text-primary border border-primary/20">#{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── SEO TAB ── */}
            {activeTab === "seo" && (
              <div className="space-y-6">
                {/* SEO Score */}
                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-sm">SEO Score</h3>
                    <span className={`font-heading text-2xl ${scoreColor}`}>{score}/100</span>
                  </div>
                  <div className="w-full h-2 bg-secondary rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${score >= 70 ? "bg-green-500" : score >= 40 ? "bg-yellow-500" : "bg-red-500"}`} style={{ width: `${score}%` }} />
                  </div>
                  <div className="mt-4 grid sm:grid-cols-2 gap-2 text-xs">
                    {checks.map((c) => (
                      <div key={c.key} className="flex items-center gap-2">
                        {c.ok ? <CheckCircle2 className="w-3.5 h-3.5 text-green-400 flex-shrink-0" /> : <AlertCircle className={`w-3.5 h-3.5 flex-shrink-0 ${c.required ? "text-amber-400" : "text-muted-foreground"}`} />}
                        <span className={c.ok ? "text-foreground" : c.required ? "text-amber-300" : "text-muted-foreground"}>{c.label}</span>
                        {c.required && !c.ok && <span className="text-[10px] font-bold text-amber-400">REQUIRED</span>}
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[11px] text-muted-foreground">Required checks must pass before a story is published or sent for review. {countWords(form.content).toLocaleString()} words so far.</p>
                </div>

                {/* SEO fields */}
                <div className="space-y-4">
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">SEO Title <span className="normal-case font-normal">(60 characters max)</span></Label>
                    <Input value={form.seo_title || ""} onChange={e => update("seo_title", e.target.value)} maxLength={60}
                      className="mt-2 bg-secondary border-border" placeholder="Defaults to article title" />
                    <p className={`text-xs mt-1 ${(form.seo_title || form.title || "").length > 60 ? "text-amber-400" : "text-muted-foreground/50"}`}>{(form.seo_title || form.title || "").length}/60{!form.seo_title && (form.title || "").length > 60 ? " (the headline is longer, so search results will cut it; write a shorter SEO title)" : ""}</p>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Meta Description <span className="normal-case font-normal">(155 characters max)</span></Label>
                    <Textarea value={form.seo_description || ""} onChange={e => update("seo_description", e.target.value)} maxLength={155}
                      className="mt-2 bg-secondary border-border resize-none h-24" placeholder="Defaults to excerpt" />
                    <p className={`text-xs mt-1 ${(form.seo_description || form.excerpt || "").length > 155 ? "text-amber-400" : "text-muted-foreground/50"}`}>{(form.seo_description || form.excerpt || "").length}/155</p>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Focus Keywords</Label>
                    <Input value={form.seo_keywords || ""} onChange={e => update("seo_keywords", e.target.value)}
                      className="mt-2 bg-secondary border-border" placeholder="e.g. TASUED football, campus cup" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">URL Slug</Label>
                    <div className="flex items-center mt-2 gap-2">
                      <span className="text-xs text-muted-foreground whitespace-nowrap">skor.africa/blog/</span>
                      <Input value={form.slug || ""} onChange={e => update("slug", e.target.value)}
                        className="bg-secondary border-border flex-1 font-mono text-sm" placeholder="url-slug" />
                    </div>
                  </div>
                </div>

                {/* Google preview */}
                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Search className="w-4 h-4 text-muted-foreground" />
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Google Search Preview</span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] text-blue-400 font-medium leading-tight">{form.seo_title || form.title || "Article Title"}</p>
                    <p className="text-[11px] text-green-500">skor.africa › blog › {form.slug || "article-slug"}</p>
                    <p className="text-[12px] text-muted-foreground/80 leading-relaxed line-clamp-2">{form.seo_description || form.excerpt || "Article description will appear here in Google search results..."}</p>
                  </div>
                </div>

                {/* Twitter/OG preview */}
                <div className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Twitter className="w-4 h-4 text-muted-foreground" />
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Social Card Preview</span>
                  </div>
                  <div className="border border-border/50 rounded-xl overflow-hidden">
                    {form.cover_image && <img src={form.cover_image} alt="" className="w-full h-36 object-cover" />}
                    <div className="p-3 bg-secondary/50">
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">skor.africa</p>
                      <p className="text-sm font-semibold leading-tight mt-0.5">{form.seo_title || form.title || "Article Title"}</p>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{form.seo_description || form.excerpt || "Description..."}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── SETTINGS TAB ── */}
            {activeTab === "social" && <StorySocialOptions value={socialOptions} onChange={setSocialOptions} post={form} />}
            {activeTab === "settings" && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Status</Label>
                    <Select value={normStatus(form.status)} onValueChange={v => update("status", v)}>
                      <SelectTrigger className="mt-2 bg-secondary border-border"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {STATUSES.filter(s => editorRole || ["Draft", "Review"].includes(s)).map(s => <SelectItem key={s} value={s}>{s === "Review" ? "In review" : s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Category</Label>
                    <Select value={form.category} onValueChange={v => update("category", v)}>
                      <SelectTrigger className="mt-2 bg-secondary border-border"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {editorRole && <div className="rounded-xl border border-border p-5 space-y-4">
                  <h3 className="text-sm font-semibold flex items-center gap-2"><CalendarClock className="w-4 h-4" /> Publishing</h3>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div><Label className="text-xs text-muted-foreground">Publish time (Lagos)</Label><Input type="datetime-local" value={toLocalInput(form.published_at)} onChange={e => update("published_at", e.target.value ? new Date(e.target.value).toISOString() : "")} className="mt-1.5 bg-secondary border-border" /><p className="mt-1 text-xs text-muted-foreground">Pick a future time and press Schedule. The story goes live automatically within five minutes of that time.</p></div>
                    <div className="space-y-2">
                      <label className="rounded-lg border border-red-500/30 p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.is_breaking)} onChange={e => update("is_breaking", e.target.checked)} /> <span className="font-bold text-red-400">Breaking news</span></label>
                      {form.is_breaking && <div><Label className="text-xs text-muted-foreground">Breaking banner ends</Label><Input type="datetime-local" value={toLocalInput(form.breaking_until)} onChange={e => update("breaking_until", e.target.value ? new Date(e.target.value).toISOString() : "")} className="mt-1.5 bg-secondary border-border" /><p className="mt-1 text-xs text-muted-foreground">Leave empty to keep the banner for up to three days.</p></div>}
                    </div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <label className="rounded-lg border border-border p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.is_live_blog)} onChange={e => update("is_live_blog", e.target.checked)} /> <Radio className="w-4 h-4 text-red-400" /> Live blog (minute-by-minute updates)</label>
                    {form.is_live_blog && <label className="rounded-lg border border-border p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.live_blog_ended_at)} onChange={e => update("live_blog_ended_at", e.target.checked ? new Date().toISOString() : "")} /> Coverage has ended</label>}
                  </div>
                  <div><Label className="text-xs text-muted-foreground">Correction note (shown at the top of the story)</Label><Textarea value={form.correction_note || ""} onChange={e => update("correction_note", e.target.value)} className="mt-1.5 bg-secondary border-border resize-none h-16 text-sm" placeholder="e.g. An earlier version gave the wrong scorer for the second goal." /></div>
                </div>}

                <div className="rounded-xl border border-border p-5 space-y-4">
                  <h3 className="text-sm font-semibold">Link to SKOR data</h3>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div><Label className="text-xs text-muted-foreground">Competition</Label><select value={form.competition_id || ""} onChange={e => update("competition_id", e.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm"><option value="">None</option>{competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><p className="mt-1 text-xs text-muted-foreground">Puts the story on that competition's news hub.</p></div>
                    <div><Label className="text-xs text-muted-foreground">Official report (optional)</Label><select value={form.report_id || ""} onChange={e => update("report_id", e.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm"><option value="">None</option>{reportOptions.filter(r => !form.competition_id || r.competition_id === form.competition_id || r.id === form.report_id).map(r => <option key={r.id} value={r.id}>{r.title}</option>)}</select><p className="mt-1 text-xs text-muted-foreground">Shows the report's cover with Read and Download at the end of the story.</p></div>
                    <div><Label className="text-xs text-muted-foreground">Match ID (optional)</Label><Input value={form.match_id || ""} onChange={e => update("match_id", e.target.value)} className="mt-1.5 bg-secondary border-border font-mono text-xs" placeholder="From the match page address" /><p className="mt-1 text-xs text-muted-foreground">Shows the live scorecard at the top of the story.</p></div>
                  </div>
                </div>

                <div className="rounded-xl border border-border p-5 space-y-4">
                  <h3 className="text-sm font-semibold">Distribution</h3>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div><Label className="text-xs text-muted-foreground">Newsroom section</Label><select value={SECTIONS.includes(form.newsroom_section) ? form.newsroom_section : "News"} onChange={e=>update("newsroom_section", e.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm">{SECTIONS.map(x => <option key={x} value={x}>{x}</option>)}</select></div>
                    <div><Label className="text-xs text-muted-foreground">Source Type</Label><Select value={form.source_type || "skor_original"} onValueChange={v=>update("source_type",v)}><SelectTrigger className="mt-1.5 bg-secondary border-border"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="skor_original">SKOR Original</SelectItem><SelectItem value="official_update">Official Update</SelectItem><SelectItem value="external_source">External Source</SelectItem><SelectItem value="press_release">Press Release</SelectItem></SelectContent></Select></div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-4"><div><Label className="text-xs text-muted-foreground">Source Name</Label><Input value={form.source_name || ""} onChange={e=>update("source_name",e.target.value)} className="mt-1.5 bg-secondary border-border" placeholder="e.g. GATIG Media Office"/></div><div><Label className="text-xs text-muted-foreground">Source URL</Label><Input value={form.source_url || ""} onChange={e=>update("source_url",e.target.value)} className="mt-1.5 bg-secondary border-border" placeholder="https://..."/></div></div>
                  <div><Label className="text-xs text-muted-foreground">YouTube video link</Label><Input value={form.youtube_url || ""} onChange={e=>update("youtube_url",e.target.value)} className="mt-1.5 bg-secondary border-border" placeholder="https://youtube.com/watch?v=..."/><p className="mt-1 text-xs text-muted-foreground">The video will play inside the published article.</p></div>
                  {editorRole && <div className="grid md:grid-cols-3 gap-3">
                    <label className="rounded-lg border border-border p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.is_featured)} onChange={e=>update("is_featured",e.target.checked)}/> Featured story</label>
                    <label className="rounded-lg border border-border p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.is_trending)} onChange={e=>update("is_trending",e.target.checked)}/> Trending</label>
                    <div><Input type="number" min="1" value={form.featured_rank ?? ""} onChange={e=>update("featured_rank",e.target.value)} className="bg-secondary border-border" placeholder="Featured rank"/></div>
                  </div>}
                  {editorRole && <div className="rounded-xl border border-border p-4 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">SKOR News hub placement</p>
                    <div className="grid md:grid-cols-3 gap-3">
                      <label className="rounded-lg border border-border p-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.is_pinned)} onChange={e=>update("is_pinned",e.target.checked)}/> Pin as hub hero</label>
                      <div><Label className="text-xs text-muted-foreground">Pinned until (optional)</Label><Input type="datetime-local" disabled={!form.is_pinned} value={form.pinned_until ? String(form.pinned_until).slice(0, 16) : ""} onChange={e=>update("pinned_until",e.target.value)} className="mt-1.5 bg-secondary border-border"/></div>
                      <div><Label className="text-xs text-muted-foreground">Priority</Label><Select value={form.priority || "normal"} onValueChange={v=>update("priority",v)}><SelectTrigger className="mt-1.5 bg-secondary border-border"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="high">High</SelectItem><SelectItem value="normal">Normal</SelectItem><SelectItem value="low">Low</SelectItem></SelectContent></Select></div>
                    </div>
                    <p className="text-xs text-muted-foreground">The hub hero is the pinned story. With nothing pinned, it is the newest high-priority story from the last 72 hours.</p>
                  </div>}
                  <div><Label className="text-xs text-muted-foreground">GATIG / Games ID (optional)</Label><Input value={form.game_id || ""} onChange={e=>update("game_id",e.target.value)} className="mt-1.5 bg-secondary border-border" placeholder="Connect article to a multi-sport Games record"/></div>
                </div>

                <div className="rounded-xl border border-border p-5 space-y-4">
                  <h3 className="text-sm font-semibold">Related Content Links</h3>
                  <div>
                    <Label className="text-xs text-muted-foreground">Featured Competition</Label>
                    <Input value={form.featured_competition || ""} onChange={e => update("featured_competition", e.target.value)}
                      className="mt-1.5 bg-secondary border-border text-sm" placeholder="e.g. TASUED SUG Cup" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Featured Player</Label>
                    <Input value={form.featured_player || ""} onChange={e => update("featured_player", e.target.value)}
                      className="mt-1.5 bg-secondary border-border text-sm" placeholder="e.g. Toheeb Enitan" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Featured Club</Label>
                    <Input value={form.featured_club || ""} onChange={e => update("featured_club", e.target.value)}
                      className="mt-1.5 bg-secondary border-border text-sm" placeholder="e.g. Computer Science FC" />
                  </div>
                </div>

                <div className="rounded-xl border border-border p-5">
                  <h3 className="text-sm font-semibold mb-3">Cover image</h3>
                  <ImageUploadOrUrl value={form.cover_image || ""} onChange={v => update("cover_image", v)} label="Cover image" />
                </div>

                {form.id && (
                  <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-5">
                    <h3 className="text-sm font-semibold text-destructive mb-2">Danger Zone</h3>
                    <p className="text-xs text-muted-foreground mb-3">Archiving hides this post from the public without deleting it.</p>
                    <Button variant="outline" size="sm" className="border-destructive/30 text-destructive hover:bg-destructive/10"
                      onClick={() => update("status", "Archived")}>Archive Post</Button>
                  </div>
                )}
              </div>
            )}
            {activeTab === "live" && form.is_live_blog && (form.id ? <NewsroomLiveBlogPanel postId={form.id} /> : <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Save the story once, then add live updates here.</p>)}
          </div>
        </div>
      </div>

      {gate && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onClick={() => setGate(null)}>
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6" onClick={e => e.stopPropagation()}>
          <h3 className="text-lg font-black">Fix these before {gate.status === "Review" ? "sending for review" : "publishing"}</h3>
          <ul className="mt-4 space-y-2">{failing.map(c => <li key={c.key} className="flex items-center gap-2 text-sm text-amber-300"><AlertCircle className="h-4 w-4" />{c.label}</li>)}</ul>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => { setGate(null); setActiveTab("seo"); }}>Review checklist</Button>
            {role === "publisher" && gate.status !== "Review" && <Button variant="destructive" onClick={() => handleSave(gate.status, { force: true })} disabled={saving}>Publish anyway</Button>}
          </div>
        </div>
      </div>}

      <style>{`
        .quill-dark-wrapper .ql-toolbar { background: #1a1a1a; border-color: hsl(0 0% 16%); padding: 10px 12px; flex-wrap: wrap; }
        .quill-dark-wrapper .ql-toolbar .ql-stroke { stroke: #aaa; }
        .quill-dark-wrapper .ql-toolbar .ql-fill { fill: #aaa; }
        .quill-dark-wrapper .ql-toolbar .ql-picker { color: #aaa; }
        .quill-dark-wrapper .ql-toolbar button:hover .ql-stroke,
        .quill-dark-wrapper .ql-toolbar .ql-active .ql-stroke { stroke: #BFFE00; }
        .quill-dark-wrapper .ql-toolbar button:hover .ql-fill,
        .quill-dark-wrapper .ql-toolbar .ql-active .ql-fill { fill: #BFFE00; }
        .quill-dark-wrapper .ql-toolbar button:hover, .quill-dark-wrapper .ql-toolbar .ql-active { color: #BFFE00; }
        .quill-dark-wrapper .ql-container { background: #0d0d0d; border-color: hsl(0 0% 16%); border-top: none; }
        .quill-dark-wrapper .ql-editor { min-height: 520px; font-size: 16px; line-height: 1.9; color: #f0f0f0; padding: 24px 28px; font-family: 'DM Sans', sans-serif; }
        .quill-dark-wrapper .ql-editor.ql-blank::before { color: #444; font-style: italic; font-size: 16px; left: 28px; }
        .quill-dark-wrapper .ql-editor h1 { color: #fff; font-size: 2em; font-weight: 700; margin: 1.2em 0 0.4em; }
        .quill-dark-wrapper .ql-editor h2 { color: #fff; font-size: 1.5em; font-weight: 700; margin: 1em 0 0.4em; }
        .quill-dark-wrapper .ql-editor h3 { color: #e0e0e0; font-size: 1.2em; font-weight: 600; margin: 0.8em 0 0.3em; }
        .quill-dark-wrapper .ql-editor h4 { color: #ccc; font-size: 1.1em; font-weight: 600; }
        .quill-dark-wrapper .ql-editor p { margin-bottom: 0.8em; }
        .quill-dark-wrapper .ql-editor blockquote { border-left: 4px solid #BFFE00; padding-left: 18px; margin: 1.2em 0; color: #aaa; font-style: italic; font-size: 1.05em; background: rgba(191,254,0,0.04); border-radius: 0 8px 8px 0; }
        .quill-dark-wrapper .ql-editor a { color: #BFFE00; text-decoration: underline; }
        .quill-dark-wrapper .ql-editor strong { color: #fff; }
        .quill-dark-wrapper .ql-editor ul, .quill-dark-wrapper .ql-editor ol { padding-left: 1.5em; margin-bottom: 0.8em; }
        .quill-dark-wrapper .ql-editor li { margin-bottom: 0.3em; }
        .quill-dark-wrapper .ql-editor pre { background: #1a1a1a; border: 1px solid #333; border-radius: 8px; padding: 14px 18px; color: #BFFE00; font-size: 14px; overflow-x: auto; }
        .quill-dark-wrapper .ql-editor code { background: #1a1a1a; color: #BFFE00; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
        .quill-dark-wrapper .ql-editor img { max-width: 100%; border-radius: 8px; margin: 1em 0; }
        .quill-dark-wrapper .ql-editor hr { border-color: #333; margin: 1.5em 0; }
        .quill-dark-wrapper .ql-picker-options { background: #1a1a1a; border-color: #333; border-radius: 8px; }
        .quill-dark-wrapper .ql-picker-item { color: #ccc; }
        .quill-dark-wrapper .ql-picker-item:hover { color: #BFFE00; }
        .quill-dark-wrapper .ql-picker-label:hover { color: #BFFE00; }
        .quill-dark-wrapper .ql-toolbar .ql-formats { margin-right: 10px; }
        .quill-dark-wrapper .ql-snow .ql-tooltip { background: #1a1a1a; border-color: #333; color: #fff; border-radius: 8px; }
        .quill-dark-wrapper .ql-snow .ql-tooltip input { background: #111; border-color: #444; color: #fff; border-radius: 6px; }
        .quill-dark-wrapper .ql-snow .ql-tooltip a { color: #BFFE00; }
      `}</style>
    </div>
  );
}
