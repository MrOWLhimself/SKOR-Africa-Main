import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Newspaper, Eye, Share2, FileText, PenLine, ArrowUpRight } from "lucide-react";
import { AdminStat, AdminCard, AdminEmpty } from "@/components/admin/AdminUi";

// Newsroom summary for the admin home. Posts carry their own view_count and
// share_count, so no page-view rows are downloaded here.
export default function AdminNewsroom() {
  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["admin-newsroom-summary"],
    queryFn: async () => {
      const { data, error } = await skor.supabase
        .from("blog_posts")
        .select("id,title,slug,status,category,newsroom_section,view_count,share_count,published_at,created_at,review_flag")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data || [];
    },
    staleTime: 120000,
  });

  const stats = useMemo(() => {
    const published = posts.filter((p) => String(p.status).toLowerCase() === "published");
    const weekAgo = Date.now() - 7 * 864e5;
    return {
      published: published.length,
      drafts: posts.filter((p) => String(p.status).toLowerCase() === "draft").length,
      week: published.filter((p) => new Date(p.published_at || p.created_at).getTime() > weekAgo).length,
      views: published.reduce((s, p) => s + (Number(p.view_count) || 0), 0),
      shares: published.reduce((s, p) => s + (Number(p.share_count) || 0), 0),
      top: [...published].sort((a, b) => (Number(b.view_count) || 0) - (Number(a.view_count) || 0)).slice(0, 10),
      sections: Object.entries(published.reduce((acc, p) => {
        const k = p.newsroom_section || p.category || "Other";
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {})).sort((a, b) => b[1] - a[1]),
    };
  }, [posts]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Published" value={stats.published} hint={`${stats.week} this week`} icon={Newspaper} loading={isLoading} />
        <AdminStat label="Drafts" value={stats.drafts} hint="Waiting to publish" icon={PenLine} loading={isLoading} />
        <AdminStat label="Article views" value={stats.views} hint="All published stories" icon={Eye} loading={isLoading} />
        <AdminStat label="Shares" value={stats.shares} hint="Share button taps" icon={Share2} loading={isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <AdminCard title="Most read" action={<Link to="/admin/newsroom" className="inline-flex items-center gap-1 text-xs font-bold text-primary">Open Newsroom <ArrowUpRight className="h-3.5 w-3.5" /></Link>} padded={false}>
          {stats.top.length === 0 ? <AdminEmpty icon={FileText} text="No published stories yet." /> : (
            <ol className="divide-y divide-border/50">
              {stats.top.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="w-5 text-right font-heading text-lg text-muted-foreground">{i + 1}</span>
                  <a href={`/news/${p.slug}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-semibold hover:text-primary">{p.title}</a>
                  <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{Number(p.view_count || 0).toLocaleString()} views</span>
                </li>
              ))}
            </ol>
          )}
        </AdminCard>
        <AdminCard title="By section">
          {stats.sections.length === 0 ? <AdminEmpty text="No sections yet." /> : (
            <div className="space-y-2.5">
              {stats.sections.slice(0, 10).map(([name, count]) => (
                <div key={name}>
                  <div className="mb-1 flex justify-between text-xs"><span className="font-semibold capitalize">{String(name).replace(/_/g, " ")}</span><span className="tabular-nums text-muted-foreground">{count}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (count / stats.sections[0][1]) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
