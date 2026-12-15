import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, Download, Eye, FileText, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { formatBytes, getReport, listPublishedReports, reportDownloadUrl, reportFileUrl, reportTypeLabel, trackReport } from "@/lib/reports";
import PdfViewer from "@/components/reports/PdfViewer";
import ReportCard from "@/components/reports/ReportCard";
import PageNotFound from "@/lib/PageNotFound";

const longDate = (v) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

export default function ReportViewer() {
  const { slug } = useParams();
  const { data: report, isLoading, isError } = useQuery({ queryKey: ["report", slug], queryFn: () => getReport(slug) });
  const { data: more = [] } = useQuery({
    queryKey: ["reports-more", report?.competition_id],
    queryFn: () => listPublishedReports({ competitionId: report.competition_id, limit: 8 }),
    enabled: !!report?.competition_id,
  });
  const url = reportFileUrl(report?.file_path);
  const cover = reportFileUrl(report?.cover_path);
  const comp = report?.competition;
  const fileName = `${(report?.slug || "report")}.pdf`;
  const downloadUrl = reportDownloadUrl(report?.file_path, fileName);

  usePageMeta(report ? {
    title: `${report.title} | ${comp?.name ? comp.name + " | " : ""}SKOR Reports`,
    description: report.summary || `${reportTypeLabel(report.report_type)} for ${comp?.name || "the competition"}. Read it on SKOR Africa or download the PDF.`,
    canonical: `/news/reports/${report.slug}`,
    image: cover || comp?.logo_url,
    robots: report.status === "published" ? undefined : "noindex,nofollow",
    structuredData: {
      "@context": "https://schema.org", "@type": "Report", name: report.title, description: report.summary || undefined,
      datePublished: report.published_at || undefined, encodingFormat: "application/pdf", url: `https://skor.africa/reports/${report.slug}`,
      publisher: { "@type": "Organization", name: "SKOR Africa", url: "https://skor.africa" },
      about: comp ? { "@type": "SportsEvent", name: comp.name, url: `https://skor.africa/competition/${comp.slug || comp.id}` } : undefined,
      associatedMedia: url ? { "@type": "MediaObject", contentUrl: url, encodingFormat: "application/pdf" } : undefined,
    },
  } : {});

  useEffect(() => { if (report?.status === "published") trackReport(report.id, "view"); }, [report?.id, report?.status]);

  if (isLoading) return <main className="grid min-h-screen place-items-center bg-[#07110D]"><Loader2 className="h-7 w-7 animate-spin text-[#BFFE00]" /></main>;
  if (isError || !report) return <PageNotFound />;

  const share = async () => {
    const link = `https://skor.africa/reports/${report.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: report.title, text: report.summary || report.title, url: link });
      else { await navigator.clipboard.writeText(link); toast.success("Link copied"); }
    } catch { /* cancelled */ }
  };
  const download = () => trackReport(report.id, "download");
  const others = more.filter((r) => r.id !== report.id).slice(0, 4);

  return (
    <main className="min-h-screen bg-[#07110D] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -left-32 top-0 h-[380px] w-[380px] rounded-full bg-[#BFFE00]/[.07] blur-[120px]" />
        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 pb-10 pt-8 sm:px-6 lg:grid-cols-[1fr_280px] lg:items-end lg:pt-12">
          <div className="min-w-0">
            <Link to="/news/reports" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.18em] text-white/45 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />All reports</Link>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#BFFE00] px-3 py-1 text-[10px] font-black uppercase tracking-[.2em] text-[#07110D]">{reportTypeLabel(report.report_type)}</span>
              {report.season_label && <span className="rounded-full border border-white/15 px-3 py-1 text-[10px] font-black uppercase tracking-[.2em] text-white/60">{report.season_label}</span>}
              {report.status === "draft" && <span className="rounded-full bg-amber-400 px-3 py-1 text-[10px] font-black uppercase tracking-[.2em] text-black">Draft: only organisers can see this</span>}
            </div>
            <h1 className="mt-4 font-['Bebas_Neue',Impact,sans-serif] text-[clamp(44px,7.5vw,96px)] leading-[.88]">{report.title}</h1>
            {comp && (
              <Link to={`/competition/${comp.slug || comp.id}`} className="mt-5 inline-flex items-center gap-3 rounded-full border border-white/10 bg-white/[.03] py-1.5 pl-1.5 pr-4 hover:border-[#BFFE00]/40">
                {comp.logo_url ? <img src={comp.logo_url} alt="" className="h-8 w-8 rounded-full bg-white/10 object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10"><FileText className="h-4 w-4" /></span>}
                <span className="text-sm font-bold">{comp.name}</span>
              </Link>
            )}
            {report.summary && <p className="mt-5 max-w-3xl whitespace-pre-line text-base leading-7 text-white/65">{report.summary}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/45">
              {report.published_at && <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />Published {longDate(report.published_at)}</span>}
              {report.page_count ? <span>{report.page_count} pages</span> : null}
              {report.file_size ? <span>PDF · {formatBytes(report.file_size)}</span> : null}
              {report.view_count > 0 && <span className="inline-flex items-center gap-1.5"><Eye className="h-3.5 w-3.5" />{report.view_count.toLocaleString()} reads</span>}
              {report.download_count > 0 && <span className="inline-flex items-center gap-1.5"><Download className="h-3.5 w-3.5" />{report.download_count.toLocaleString()} downloads</span>}
            </div>
          </div>
          <div className="flex gap-3 lg:flex-col">
            <a href={downloadUrl} download={fileName} onClick={download} className="inline-flex min-h-12 flex-[1.4] items-center whitespace-nowrap justify-center gap-2 rounded-full bg-[#BFFE00] px-5 text-sm font-black uppercase tracking-wider text-[#07110D] shadow-[0_12px_40px_-12px_rgba(191,254,0,.6)] hover:brightness-110"><Download className="h-4 w-4" />Download PDF</a>
            <button type="button" onClick={share} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full border border-white/15 px-5 text-sm font-bold text-white/85 hover:border-white/40"><Share2 className="h-4 w-4" />Share</button>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-5xl px-2 py-8 sm:px-6">
        <PdfViewer url={url} downloadUrl={downloadUrl} fileName={fileName} onDownload={download} initialPages={report.page_count} />
      </section>
      {others.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6">
          <h2 className="mb-6 font-['Bebas_Neue',Impact,sans-serif] text-4xl">More from {comp?.name || "this competition"}</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-4">{others.map((r) => <ReportCard key={r.id} report={r} compact />)}</div>
        </section>
      )}
    </main>
  );
}
