import React from "react";
import { Link } from "react-router-dom";
import { FileText } from "lucide-react";
import { formatBytes, reportFileUrl, reportTypeLabel } from "@/lib/reports";

const dateLabel = (v) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

// Cover-led card. Without an uploaded cover it shows a typographic cover in the SKOR style.
export default function ReportCard({ report, compact = false, hideCompetition = false }) {
  const cover = reportFileUrl(report.cover_path);
  const comp = report.competition;
  return (
    <Link to={`/news/reports/${report.slug}`} className="group block min-w-0 focus:outline-none">
      <div className="relative overflow-hidden rounded-[18px] border border-white/10 bg-[#0d1512] shadow-[0_24px_60px_-30px_rgba(0,0,0,.9)] transition duration-300 group-hover:-translate-y-1 group-hover:border-[#BFFE00]/40 group-focus-visible:ring-2 group-focus-visible:ring-[#BFFE00]" style={{ aspectRatio: "3 / 4" }}>
        {cover ? (
          <img src={cover} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full flex-col justify-between bg-[linear-gradient(150deg,#13201a_0%,#0a100d_55%,#1a2a10_100%)] p-5">
            <div className="flex items-center gap-2">
              {comp?.logo_url ? <img src={comp.logo_url} alt="" className="h-9 w-9 rounded-full bg-white/10 object-cover" /> : <FileText className="h-8 w-8 text-[#BFFE00]" />}
              <span className="text-[10px] font-black uppercase tracking-[.2em] text-white/50">SKOR Reports</span>
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.22em] text-[#BFFE00]">{reportTypeLabel(report.report_type)}</p>
              <p className="mt-2 font-['Bebas_Neue',Impact,sans-serif] text-[clamp(28px,4vw,40px)] leading-[.92] text-white">{report.title}</p>
            </div>
            <div className="h-1 w-14 rounded-full bg-[#BFFE00]" />
          </div>
        )}
        {report.status === "draft" && <span className="absolute left-3 top-3 rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-black">Draft</span>}
        <span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white/80 backdrop-blur">PDF{report.page_count ? ` · ${report.page_count} pages` : ""}</span>
      </div>
      <div className="mt-3 px-1">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]/90">{(!hideCompetition && comp?.name) || reportTypeLabel(report.report_type)}</p>
        <h3 className={`mt-1 font-bold leading-snug text-white group-hover:text-[#BFFE00] ${compact ? "text-sm" : "text-base"}`}>{report.title}</h3>
        <p className="mt-1 text-xs text-white/40">{[report.season_label, dateLabel(report.published_at || report.created_at), formatBytes(report.file_size)].filter(Boolean).join(" · ")}</p>
      </div>
    </Link>
  );
}
