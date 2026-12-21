import MediaLibrary from '@/components/media/MediaLibrary';
import NewsroomSocial, { ShareToSocialDialog } from '@/components/newsroom/NewsroomSocial';
import React, { useState, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { useNewsroomDesk, canPublish } from "@/components/newsroom/NewsroomDeskGate";
import NewsroomStaffPanel from "@/components/newsroom/NewsroomStaffPanel";
import { saveStory, deleteStory, rebuildMatchReports, sectionOf } from "@/lib/newsroom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Newspaper,
  Plus,
  Search,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  BarChart3,
  FileText,
  Globe,
  Calendar,
  Star,
  TrendingUp,
  ExternalLink,
  Zap,
  Users,
  ClipboardCheck,
  RefreshCw,
  Instagram,
} from "lucide-react";
import NewsroomPostEditor from "@/components/newsroom/NewsroomPostEditor";
import { clubPlatformService } from "@/lib/clubPlatformService";
import { toast } from "sonner";

const STATUS_COLORS = {
  Published: "bg-green-500/15 text-green-400 border-green-500/20",
  Draft: "bg-zinc-500/15 text-zinc-400 border-zinc-500/20",
  Scheduled: "bg-blue-500/15 text-blue-400 border-blue-500/20",
  Review: "bg-yellow-500/15 text-yellow-400 border-yellow-500/20",
  Archived: "bg-red-500/15 text-red-400 border-red-500/20",
};

const ARTICLE_TYPES = [
  "News",
  "Match Report",
  "Player Feature",
  "Transfer News",
  "Interview",
  "Announcement",
  "Editorial",
  "Competition Update",
  "Press Release",
  "Sponsor Story",
];

const NAV_ITEMS = [
  { id: "all", label: "All Posts", icon: FileText },
  { id: "published", label: "Published", icon: Globe },
  { id: "drafts", label: "Drafts", icon: Pencil },
  { id: "review", label: "In review", icon: ClipboardCheck },
  { id: "scheduled", label: "Scheduled", icon: Calendar },
  { id: "match-reports", label: "Match Reports", icon: Zap },
  { id: "player-features", label: "Player Features", icon: Star },
  { id: "club-submissions", label: "Club Submissions", icon: Newspaper },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "media", label: "Media library", icon: FileText },
  { id: "social", label: "Social publishing", icon: Globe },
  { id: "staff", label: "Team & authors", icon: Users, publisherOnly: true },
];
const st = (p) => { const v = String(p?.status || "Draft").toLowerCase(); return v.charAt(0).toUpperCase() + v.slice(1); };

function getPostViews(post, viewsBySlug) {
  return Math.max(
    Number(post?.view_count || 0),
    Number(viewsBySlug[post?.slug] || 0),
    Number(viewsBySlug[post?.id] || 0),
  );
}

export default function AdminNewsroom() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeSection, setActiveSection] = useState(() => searchParams.has("social_session") || searchParams.get("section") === "social" || searchParams.has("social_error") ? "social" : searchParams.get("section") === "media" ? "media" : "all");
  const [search, setSearch] = useState("");
  const [sharePost, setSharePost] = useState(null);
  const [editingPost, setEditingPost] = useState(null); // null = list, {} = new, {...post} = edit
  const qc = useQueryClient();
  const desk = useNewsroomDesk();
  const role = desk?.role;
  const [rebuild, setRebuild] = useState(null);

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["admin-newsroom-posts"],
    queryFn: () =>
      supabase.from("blog_posts").select("*").order("created_at", { ascending: false }).limit(400).then(({ data, error }) => { if (error) throw error; return data || []; }),
  });

  const {
    data: pageViews = [],
    isLoading: pageViewsLoading,
    isError: pageViewsError,
  } = useQuery({
    queryKey: ["newsroom-pv"],
    queryFn: () => skor.entities.PageView.list("-created_date", 5000),
    enabled: activeSection === "analytics",
  });

  const { data: clubSubmissions = [], isLoading: submissionsLoading } =
    useQuery({
      queryKey: ["club-newsroom-submissions"],
      queryFn: () => clubPlatformService.newsroomQueue(),
      enabled: activeSection === "club-submissions",
    });

  const reviewSubmission = useMutation({
    mutationFn: ({ id, decision, note }) =>
      clubPlatformService.reviewNews(id, decision, note),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["club-newsroom-submissions"] });
      qc.invalidateQueries({ queryKey: ["admin-newsroom-posts"] });
      toast.success(
        variables.decision === "approved"
          ? "Club story published"
          : "Club story returned to the club",
      );
    },
    onError: (error) =>
      toast.error(error?.message || "The newsroom decision could not be saved"),
  });

  const viewsBySlug = useMemo(() => {
    const m = {};
    pageViews.forEach((v) => {
      const path = v.page_path || "";
      const match = path.match(/\/blog\/([^?#]+)/);
      if (match) {
        const key = decodeURIComponent(match[1]).replace(/\/$/, "");
        m[key] = (m[key] || 0) + 1;
      }
    });
    return m;
  }, [pageViews]);

  const filteredPosts = useMemo(() => {
    let list = posts;
    if (activeSection === "published")
      list = list.filter((p) => st(p) === "Published");
    else if (activeSection === "drafts")
      list = list.filter((p) => st(p) === "Draft");
    else if (activeSection === "review")
      list = list.filter((p) => st(p) === "Review");
    else if (activeSection === "scheduled")
      list = list.filter((p) => st(p) === "Scheduled");
    else if (activeSection === "match-reports")
      list = list.filter((p) => sectionOf(p) === "Match Reports");
    else if (activeSection === "player-features")
      list = list.filter((p) => p.category === "Player Feature");
    if (search)
      list = list.filter(
        (p) =>
          p.title?.toLowerCase().includes(search.toLowerCase()) ||
          p.excerpt?.toLowerCase().includes(search.toLowerCase()),
      );
    return list;
  }, [posts, activeSection, search]);

  const stats = useMemo(
    () => ({
      total: posts.length,
      published: posts.filter((p) => st(p) === "Published").length,
      drafts: posts.filter((p) => st(p) === "Draft").length,
      review: posts.filter((p) => st(p) === "Review").length,
      scheduled: posts.filter((p) => st(p) === "Scheduled").length,
      totalViews: posts.reduce(
        (total, post) => total + getPostViews(post, viewsBySlug),
        0,
      ),
    }),
    [posts, viewsBySlug],
  );

  const setStatus = async (post, status) => {
    try {
      await saveStory(post.id, post.game_id ? { ...post, status, published_at: status === "Published" ? post.published_at || new Date().toISOString() : post.published_at } : { status });
      toast.success(status === "Published" ? "Story published" : status === "Draft" ? "Story moved to drafts" : `Story marked ${status.toLowerCase()}`);
    } catch (error) { toast.error(error?.message || "The story could not be updated"); }
    qc.invalidateQueries({ queryKey: ["admin-newsroom-posts"] });
  };
  const togglePublish = (post) => setStatus(post, st(post) === "Published" ? "Draft" : "Published");

  const handleDelete = async (post) => {
    if (!confirm("Delete this story permanently? This cannot be undone.")) return;
    try { await deleteStory(post); toast.success("Story deleted"); } catch (error) { toast.error(error?.message || "The story could not be deleted"); }
    qc.invalidateQueries({ queryKey: ["admin-newsroom-posts"] });
  };

  const runRebuild = async () => {
    if (!confirm("Rewrite every generated match report with the latest table, form and scorer data? Headlines may change; links stay the same.")) return;
    setRebuild({ done: 0, total: 0 });
    try {
      const r = await rebuildMatchReports(setRebuild);
      toast.success(`${r.ok} match reports refreshed${r.failed ? `, ${r.failed} skipped` : ""}`);
    } catch (error) { toast.error(error?.message || "Match reports could not be refreshed"); }
    setRebuild(null);
    qc.invalidateQueries({ queryKey: ["admin-newsroom-posts"] });
  };

  const handleSaved = (saved) => {
    qc.invalidateQueries({ queryKey: ["admin-newsroom-posts"] });
    // Live blogs stay open so the editor can start posting updates straight away.
    setEditingPost(saved?.id && saved.is_live_blog && !saved.live_blog_ended_at ? { ...saved } : null);
  };

  // Full-screen editor
  if (editingPost !== null) {
    return (
      <NewsroomPostEditor
        post={editingPost}
        onSaved={handleSaved}
        onCancel={() => setEditingPost(null)}
      />
    );
  }

  if (activeSection === "club-submissions") {
    return (
      <div className="min-h-screen bg-background">
        <NewsroomHeader
          activeSection={activeSection}
          setActiveSection={setActiveSection}
          onNew={() => setEditingPost({})}
          stats={stats}
          role={role}
          onRebuild={runRebuild}
          rebuild={rebuild}
        />
        <div className="mx-auto max-w-7xl space-y-4 px-6 py-8">
          <div>
            <h2 className="font-heading text-2xl">Club Newsroom Submissions</h2>
            <p className="text-sm text-muted-foreground">
              Review official club stories before they appear on SKOR Newsroom
              and the club public page.
            </p>
          </div>
          {submissionsLoading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-secondary" />
          ) : clubSubmissions.length ? (
            clubSubmissions.map((post) => (
              <article
                key={post.id}
                className="rounded-2xl border border-border bg-card p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                  {post.cover_image_url && (
                    <img
                      src={post.cover_image_url}
                      alt=""
                      className="h-28 w-full rounded-xl object-cover lg:w-44"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{post.club_name || "Club"}</Badge>
                      <Badge variant="outline">
                        {post.club_submission_status}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-xl font-bold">{post.title}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {post.excerpt || post.content?.slice(0, 240)}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={reviewSubmission.isPending}
                        onClick={() =>
                          reviewSubmission.mutate({
                            id: post.id,
                            decision: "approved",
                            note: "Approved by SKOR Newsroom",
                          })
                        }
                      >
                        Approve and publish
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewSubmission.isPending}
                        onClick={() =>
                          reviewSubmission.mutate({
                            id: post.id,
                            decision: "changes_requested",
                            note:
                              window.prompt("What should the club change?") ||
                              "Changes requested by SKOR Newsroom",
                          })
                        }
                      >
                        Request changes
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={reviewSubmission.isPending}
                        onClick={() =>
                          reviewSubmission.mutate({
                            id: post.id,
                            decision: "rejected",
                            note:
                              window.prompt("Reason for rejection") ||
                              "Not approved for publication",
                          })
                        }
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingPost({ ...post })}
                      >
                        Open editor
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-14 text-center text-muted-foreground">
              No club stories are waiting for review.
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeSection === "staff" && role === "publisher") {
    return (
      <div className="min-h-screen bg-background">
        <NewsroomHeader activeSection={activeSection} setActiveSection={setActiveSection} onNew={() => setEditingPost({})} stats={stats} role={role} onRebuild={runRebuild} rebuild={rebuild} />
        <div className="mx-auto max-w-7xl px-6 py-8"><NewsroomStaffPanel /></div>
      </div>
    );
  }

  if (activeSection === "media") return <div className="min-h-screen bg-background"><NewsroomHeader activeSection={activeSection} setActiveSection={setActiveSection} onNew={() => setEditingPost({})} stats={stats} role={role} onRebuild={runRebuild} rebuild={rebuild} /><div className="mx-auto max-w-7xl px-6 py-8"><MediaLibrary /></div></div>;
  if (activeSection === "social") return <div className="min-h-screen bg-background"><NewsroomHeader activeSection={activeSection} setActiveSection={setActiveSection} onNew={() => setEditingPost({})} stats={stats} role={role} onRebuild={runRebuild} rebuild={rebuild} /><div className="mx-auto max-w-7xl px-6 py-8"><NewsroomSocial /></div></div>;

  // Analytics section
  if (activeSection === "analytics") {
    const topPosts = posts
      .map((post) => ({
        slug: post.slug || post.id,
        views: getPostViews(post, viewsBySlug),
        post,
      }))
      .filter((item) => item.views > 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, 20);

    return (
      <div className="min-h-screen bg-background">
        <NewsroomHeader
          activeSection={activeSection}
          setActiveSection={setActiveSection}
          onNew={() => setEditingPost({})}
          stats={stats}
          role={role}
          onRebuild={runRebuild}
          rebuild={rebuild}
        />
        <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard label="Total Posts" value={stats.total} icon={FileText} />
            <StatCard
              label="Published"
              value={stats.published}
              icon={Globe}
              color="green"
            />
            <StatCard
              label="Blog Views"
              value={stats.totalViews}
              icon={Eye}
              color="blue"
            />
            <StatCard label="Drafts" value={stats.drafts} icon={Pencil} />
          </div>
          <div className="rounded-xl border border-border bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
            Article totals include every successful newsroom view. Detailed
            visitor analytics only includes visitors who accepted analytics
            cookies.
            {pageViewsLoading && (
              <span className="ml-2 text-foreground">
                Loading visitor details…
              </span>
            )}
            {pageViewsError && (
              <span className="ml-2 text-amber-400">
                Visitor details are unavailable, but article totals are still
                accurate.
              </span>
            )}
          </div>
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              <h3 className="font-heading text-lg">Top Articles by Views</h3>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-secondary/40">
                <tr>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    #
                  </th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Article
                  </th>
                  <th className="text-right px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Views
                  </th>
                  <th className="text-right px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {topPosts.map((item, i) => (
                  <tr
                    key={item.slug}
                    className="hover:bg-secondary/20 transition-colors"
                  >
                    <td className="px-6 py-3 text-muted-foreground font-mono text-xs">
                      {i + 1}
                    </td>
                    <td className="px-6 py-3">
                      <p className="font-medium">
                        {item.post?.title || item.slug}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        /news/{item.slug}
                      </p>
                    </td>
                    <td className="px-6 py-3 text-right font-heading text-lg text-primary">
                      {item.views}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <a
                        href={`/news/${item.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-muted-foreground hover:text-primary transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </td>
                  </tr>
                ))}
                {topPosts.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-12 text-center text-muted-foreground"
                    >
                      No blog traffic tracked yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <NewsroomHeader
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        onNew={() => setEditingPost({})}
        stats={stats}
        role={role}
        onRebuild={runRebuild}
        rebuild={rebuild}
      />

      {/* Toolbar */}
      <div className="border-b border-border bg-card/50">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search articles..."
              className="pl-9 h-8 bg-secondary border-border text-sm"
            />
          </div>
          <span className="text-xs text-muted-foreground">
            {filteredPosts.length} article
            {filteredPosts.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* Posts table */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-secondary animate-pulse"
              />
            ))}
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="text-center py-24">
            <Newspaper className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <p className="font-heading text-2xl mb-2">No Articles</p>
            <p className="text-muted-foreground text-sm mb-6">
              {search
                ? "No articles match your search."
                : "Create your first article to get started."}
            </p>
            {!search && (
              <Button
                onClick={() => setEditingPost({})}
                className="bg-primary text-primary-foreground gap-2"
              >
                <Plus className="w-4 h-4" /> Create First Article
              </Button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-border overflow-hidden bg-card">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 border-b border-border">
                <tr>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Article
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">
                    Type
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Status
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden lg:table-cell">
                    Views
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden lg:table-cell">
                    Date
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {filteredPosts.map((post) => {
                  const views = getPostViews(post, viewsBySlug);
                  const when = post.published_at || post.created_at;
                  const date = when
                    ? new Date(when).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";
                  return (
                    <tr
                      key={post.id}
                      className="hover:bg-secondary/20 transition-colors group"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {post.cover_image && (
                            <div className="w-12 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-secondary hidden sm:block">
                              <img
                                src={post.cover_image}
                                alt=""
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-sm truncate max-w-[280px] lg:max-w-[420px]">
                              {post.title}
                            </p>
                            {post.excerpt && (
                              <p className="text-xs text-muted-foreground truncate max-w-[280px] lg:max-w-[420px] mt-0.5">
                                {post.excerpt}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <Badge
                          variant="outline"
                          className="text-[10px] whitespace-nowrap"
                        >
                          {sectionOf(post)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_COLORS[st(post)] || STATUS_COLORS.Draft}`}
                        >
                          {st(post)}
                        </span>
                        {post.is_breaking && <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-black text-white">BREAKING</span>}
                        {post.is_live_blog && <span className="ml-1 rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-black text-red-300">LIVE</span>}
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-sm font-medium text-primary">
                          {views > 0 ? (
                            views.toLocaleString()
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell text-xs text-muted-foreground">
                        {date}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                          {st(post) === "Review" && canPublish(role) && <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setStatus(post, "Draft")} title="Return to the writer">Return</Button>}
                          {canPublish(role) && <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => togglePublish(post)}
                            title={
                              st(post) === "Published"
                                ? "Unpublish"
                                : "Publish"
                            }
                          >
                            {st(post) === "Published" ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-primary" />
                            )}
                          </Button>}
                          {(

                            <a
                              href={`/news/${post.slug || post.id}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                          )}
                          {role === "publisher" && st(post) === "Published" && <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 hover:text-pink-400"
                            onClick={() => setSharePost(post)}
                            title="Share to Instagram"
                            aria-label="Share to Instagram"
                          >
                            <Instagram className="w-3.5 h-3.5" />
                          </Button>}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => setEditingPost({ ...post })}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          {role === "publisher" && <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 hover:text-destructive"
                            onClick={() => handleDelete(post)}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ShareToSocialDialog post={sharePost} open={!!sharePost} onClose={() => setSharePost(null)} />
    </div>
  );
}

function NewsroomHeader({ activeSection, setActiveSection, onNew, stats, role, onRebuild, rebuild }) {
  return (
    <div className="border-b border-border bg-card">
      <div className="max-w-7xl mx-auto px-6 py-5">
        <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Newspaper className="w-5 h-5 text-primary" />
              <h1 className="font-heading text-2xl tracking-wide">
                NEWSROOM CMS
              </h1>
              <span className="text-xs bg-primary/15 text-primary border border-primary/25 rounded-full px-2 py-0.5 font-semibold">
                PRO
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {stats.published} live · {stats.review} in review · {stats.drafts} drafts · {stats.scheduled} scheduled
              {role && <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">You: {role}</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          {canPublish(role) && <Button variant="outline" onClick={onRebuild} disabled={!!rebuild} className="gap-2" title="Rewrite generated match reports with table, form and scorer context">
            <RefreshCw className={`w-4 h-4 ${rebuild ? "animate-spin" : ""}`} /> {rebuild ? `Refreshing ${rebuild.done}/${rebuild.total || "…"}` : "Refresh match reports"}
          </Button>}
          <Button
            onClick={onNew}
            className="bg-primary text-primary-foreground gap-2 shadow-lg"
          >
            <Plus className="w-4 h-4" /> Write Article
          </Button>
          </div>
        </div>
        {/* Nav tabs */}
        <div className="flex gap-1 overflow-x-auto no-scrollbar -mb-px">
          {NAV_ITEMS.filter((item) => !item.publisherOnly || role === "publisher").map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${
                activeSection === item.id
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon: Icon, color }) {
  const colorMap = { green: "text-green-400", blue: "text-blue-400" };
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {label}
        </p>
        <Icon className="w-4 h-4 text-muted-foreground" />
      </div>
      <p
        className={`font-heading text-3xl ${color ? colorMap[color] : "text-foreground"}`}
      >
        {Number(value || 0).toLocaleString()}
      </p>
    </div>
  );
}
