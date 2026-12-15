import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, FileText } from "lucide-react";
import { formatBytes, getReportById, reportDownloadUrl, reportFileUrl, reportTypeLabel, trackReport } from "@/lib/reports";

// The official report attached to a newsroom story: cover, title and two actions. The PDF stays on its own
// page (/news/reports/<slug>), so reads and downloads are counted in one place.
export default function ReportEmbed({ reportId, className = "" }) {
  const { data: report } = useQuery({ queryKey: ["report-by-id", reportId], enabled: !!reportId, staleTime: 600000, queryFn: () => getReportById(reportId).catch(() => null) });
  if (!report) return null;
  const cover = reportFileUrl(report.cover_path);
  const fileName = `${report.slug}.pdf`;
  const meta = ["PDF", report.page_count ? `${report.page_count} pages` : "", formatBytes(report.file_size), report.season_label].filter(Boolean).join(" · ");
  return (
    <aside aria-label="Official report" className={`not-prose overflow-hidden rounded-2xl border border-black/10 bg-[#0b120e] text-white shadow-[0_30px_60px_-35px_rgba(0,0,0,.7)] ${className}`}>
      <div className="grid gap-0 sm:grid-cols-[170px_1fr]">
        <Link to={`/news/reports/${report.slug}`} className="relative block bg-[#13201a] sm:min-h-full" style={{ aspectRatio: "3 / 4" }} aria-label={`Read ${report.title}`}>
          {cover ? <img src={cover} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" />
            : <span className="absolute inset-0 grid place-items-center"><FileText className="h-12 w-12 text-[#BFFE00]" /></span>}
        </Link>
        <div className="flex flex-col justify-center gap-3 p-5 sm:p-6">
          <p className="text-[10px] font-black uppercase tracking-[.22em] text-[#BFFE00]">Official {reportTypeLabel(report.report_type).toLowerCase()}</p>
          <h3 className="text-xl font-black leading-tight sm:text-2xl">{report.title}</h3>
          {report.competition?.name && <p className="text-sm text-white/60">Published by {report.competition.name} on SKOR Africa</p>}
          <p className="text-xs text-white/40">{meta}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Link to={`/news/reports/${report.slug}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#BFFE00] px-5 text-sm font-black text-[#07110D] hover:brightness-110"><BookOpen className="h-4 w-4" />Read the report</Link>
            <a href={reportDownloadUrl(report.file_path, fileName)} download={fileName} onClick={() => trackReport(report.id, "download")} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-5 text-sm font-bold text-white/85 hover:border-white/50"><Download className="h-4 w-4" />Download PDF</a>
          </div>
        </div>
      </div>
    </aside>
  );
}
