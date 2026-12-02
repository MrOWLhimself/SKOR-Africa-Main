import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Newspaper, Eye, Share2, FileText } from "lucide-react";

const Card = ({ label, value, icon: Icon }) => <div className="rounded-xl border border-border/50 bg-card p-4"><div className="flex justify-between mb-2"><p className="text-xs uppercase text-muted-foreground">{label}</p>{Icon && <Icon className="w-4 h-4 text-primary" />}</div><p className="font-heading text-3xl">{Number(value || 0).toLocaleString()}</p></div>;

export default function AdminNewsroom() {
  const { data: posts = [] } = useQuery({ queryKey: ["newsroom-posts"], queryFn: () => skor.entities.BlogPost.list("-created_date", 1000).catch(() => []) });
  const { data: reports = [] } = useQuery({ queryKey: ["newsroom-ai-reports"], queryFn: () => skor.entities.AIReport.list("-created_date", 1000).catch(() => []) });
  const { data: pageViews = [] } = useQuery({ queryKey: ["newsroom-pageviews"], queryFn: () => skor.entities.PageView.list("-created_date", 10000).catch(() => []) });
  const { data: events = [] } = useQuery({ queryKey: ["newsroom-events"], queryFn: () => skor.entities.AnalyticsEvent.list("-created_at", 10000).catch(() => []) });

  const blogViews = pageViews.filter((v) => (v.page_path || v.page || "").includes("/blog"));
  const shares = events.filter((e) => e.event_type === "share" && (e.page_path || "").includes("/blog"));
  const byCategory = useMemo(() => posts.reduce((acc, p) => { const key = p.category || "Uncategorized"; acc[key] = (acc[key] || 0) + 1; return acc; }, {}), [posts]);
  const topPosts = Object.entries(blogViews.reduce((acc, v) => { const key = v.page_path || v.page || "/blog"; acc[key] = (acc[key] || 0) + 1; return acc; }, {})).map(([page, views]) => ({ page, views })).sort((a, b) => b.views - a.views).slice(0, 10);

  return <div className="space-y-6">
    <div><h2 className="font-heading text-2xl flex items-center gap-2"><Newspaper className="w-6 h-6 text-primary" /> Skôr Newsroom Upgrade</h2><p className="text-sm text-muted-foreground">Control the sports media layer: blog posts, AI reports, article views, shares, and publishing pipeline.</p></div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Card label="Posts" value={posts.length} icon={Newspaper} /><Card label="Published" value={posts.filter((p) => p.status === "Published").length} icon={FileText} /><Card label="Blog Views" value={blogViews.length} icon={Eye} /><Card label="Shares" value={shares.length} icon={Share2} /></div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6"><div className="rounded-xl border border-border/50 bg-card p-5"><h3 className="font-heading text-xl mb-3">Content Categories</h3><div className="flex flex-wrap gap-2">{Object.entries(byCategory).map(([cat, count]) => <Badge key={cat} variant="outline">{cat}: {count}</Badge>)}{Object.keys(byCategory).length === 0 && <p className="text-sm text-muted-foreground">No content yet.</p>}</div></div><div className="rounded-xl border border-border/50 bg-card p-5"><h3 className="font-heading text-xl mb-3">AI Report Pipeline</h3><p className="text-sm text-muted-foreground">Drafts: {reports.filter((r) => r.status === "draft").length}</p><p className="text-sm text-muted-foreground">Published: {reports.filter((r) => r.status === "published").length}</p></div></div>
    <div className="rounded-xl border border-border/50 bg-card overflow-hidden"><div className="p-4 border-b border-border/50"><h3 className="font-heading text-xl">Top News Pages</h3></div><table className="w-full text-sm"><thead className="bg-secondary text-muted-foreground"><tr><th className="p-3 text-left">Page</th><th className="p-3 text-right">Views</th></tr></thead><tbody>{topPosts.map((p) => <tr key={p.page} className="border-t border-border/40"><td className="p-3">{p.page}</td><td className="p-3 text-right">{p.views}</td></tr>)}{topPosts.length === 0 && <tr><td colSpan="2" className="p-8 text-center text-muted-foreground">No blog traffic yet.</td></tr>}</tbody></table></div>
  </div>;
}
