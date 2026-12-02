import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Wand2, FileText, Newspaper } from "lucide-react";
import { buildMatchReport, buildTournamentReport } from "@/lib/sportsReports";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

const Box = ({ children, className = "" }) => <div className={`rounded-xl border border-border/50 bg-card p-5 ${className}`}>{children}</div>;

export default function AdminAIReports() {
  const queryClient = useQueryClient();
  const [reportType, setReportType] = useState("match_report");
  const [sourceId, setSourceId] = useState("");
  const [preview, setPreview] = useState(null);

  const { data: reports = [] } = useQuery({ queryKey: ["ai-reports"], queryFn: () => skor.entities.AIReport.list("-created_date", 50).catch(() => []) });
  const { data: matches = [] } = useQuery({ queryKey: ["ai-report-matches"], queryFn: () => skor.entities.Match.list("-created_date", 100).catch(() => []) });
  const { data: tournaments = [] } = useQuery({ queryKey: ["ai-report-tournaments"], queryFn: () => skor.entities.Tournament.list("-created_date", 100).catch(() => []) });

  const sourceOptions = reportType === "match_report" ? matches : tournaments;
  const selectedSource = sourceOptions.find((item) => item.id === sourceId);

  const generate = useMutation({
    mutationFn: async () => {
      if (!selectedSource) throw new Error("Select a match or tournament first");

      if (reportType === "match_report") {
        const events = await skor.entities.MatchEvent.filter({ match_id: sourceId }, "minute", 500).catch(() => []);
        return buildMatchReport(selectedSource, events);
      }

      const [matchRows, playerRows] = await Promise.all([
        skor.entities.Match.filter({ tournament_id: sourceId }, "", 1000).catch(() => []),
        skor.entities.TournamentPlayer.filter({ tournament_id: sourceId }, "", 1000).catch(() => []),
      ]);
      return buildTournamentReport(selectedSource, matchRows, playerRows);
    },
    onSuccess: (draft) => setPreview(draft),
  });

  const saveDraft = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error("Generate a report first");
      return skor.entities.AIReport.create({
        report_type: reportType,
        source_type: reportType === "match_report" ? "match" : "tournament",
        source_id: sourceId,
        title: preview.title,
        excerpt: preview.excerpt,
        content: preview.content,
        status: "draft",
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai-reports"] }),
  });

  const publishToBlog = useMutation({
    mutationFn: async (report) => {
      const slug = (report.title || "skor-report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const post = await skor.entities.BlogPost.create({
        title: report.title,
        slug,
        excerpt: report.excerpt,
        content: report.content,
        category: report.report_type === "match_report" ? "Tournament" : "News",
        status: "Published",
        tags: ["Skor Africa", "Sports Report", "Tournament"],
      });
      await skor.entities.AIReport.update(report.id, { status: "published", published_blog_post_id: post.id });
      return post;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai-reports"] }),
  });

  const stats = useMemo(() => ({ total: reports.length, drafts: reports.filter((r) => r.status === "draft").length, published: reports.filter((r) => r.status === "published").length }), [reports]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl flex items-center gap-2"><Wand2 className="w-6 h-6 text-primary" /> AI Match Report Generator</h2>
        <p className="text-sm text-muted-foreground">Generate editable match reports, tournament recaps, and newsroom drafts from real Skôr match data.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Box><p className="text-xs text-muted-foreground">Total Reports</p><p className="font-heading text-3xl">{stats.total}</p></Box>
        <Box><p className="text-xs text-muted-foreground">Drafts</p><p className="font-heading text-3xl">{stats.drafts}</p></Box>
        <Box><p className="text-xs text-muted-foreground">Published</p><p className="font-heading text-3xl">{stats.published}</p></Box>
      </div>

      <Box>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <select className="bg-secondary rounded-lg px-3 py-2" value={reportType} onChange={(e) => { setReportType(e.target.value); setSourceId(""); setPreview(null); }}>
            <option value="match_report">Match Report</option>
            <option value="tournament_report">Tournament Report</option>
          </select>
          <select className="bg-secondary rounded-lg px-3 py-2 md:col-span-2" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">Select source</option>
            {sourceOptions.map((item) => <option key={item.id} value={item.id}>{item.name || item.title || `${item.home_team_name || "Home"} vs ${item.away_team_name || "Away"}`}</option>)}
          </select>
        </div>
        <Button onClick={() => generate.mutate()} disabled={!sourceId || generate.isPending} className="gap-2"><Wand2 className="w-4 h-4" /> Generate Draft</Button>
      </Box>

      {preview && (
        <Box>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h3 className="font-heading text-xl">{preview.title}</h3>
            <Button onClick={() => saveDraft.mutate()} disabled={saveDraft.isPending}>Save Draft</Button>
          </div>
          <p className="text-sm text-muted-foreground mb-4">{preview.excerpt}</p>
          <div className="prose prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeHtml(preview.content) }} />
        </Box>
      )}

      <Box>
        <h3 className="font-heading text-xl mb-3 flex items-center gap-2"><FileText className="w-5 h-5" /> Saved Reports</h3>
        <div className="space-y-2">
          {reports.map((report) => (
            <div key={report.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-secondary">
              <div>
                <p className="font-semibold">{report.title}</p>
                <p className="text-xs text-muted-foreground">{report.report_type} • {report.status}</p>
              </div>
              <div className="flex gap-2">
                <Badge variant="outline">{report.status}</Badge>
                {report.status !== "published" && <Button size="sm" variant="outline" onClick={() => publishToBlog.mutate(report)}><Newspaper className="w-4 h-4 mr-1" /> Publish</Button>}
              </div>
            </div>
          ))}
          {reports.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">No AI reports yet.</p>}
        </div>
      </Box>
    </div>
  );
}