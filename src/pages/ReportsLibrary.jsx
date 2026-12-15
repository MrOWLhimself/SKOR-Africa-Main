import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FileText, Search, Upload } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { listPublishedReports, REPORT_TYPES } from "@/lib/reports";
import ReportCard from "@/components/reports/ReportCard";

export default function ReportsLibrary() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const { data: reports = [], isLoading, isError, refetch } = useQuery({ queryKey: ["reports-library"], queryFn: () => listPublishedReports({ limit: 200 }) });
  usePageMeta({
    title: "Competition Reports | Technical reports and season reviews | SKOR Africa",
    description: "Read and download official competition reports on SKOR Africa: technical reports, season reviews, awards and statistics reports published by organisers.",
    canonical: "/news/reports",
  });
  const types = useMemo(() => REPORT_TYPES.filter(([k]) => reports.some((r) => r.report_type === k)), [reports]);
  const shown = reports.filter((r) => (type === "all" || r.report_type === type)
    && (!q.trim() || `${r.title} ${r.summary || ""} ${r.competition?.name || ""} ${r.season_label || ""}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <main className="min-h-screen bg-[#07110D] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[#BFFE00]/10 blur-[120px]" />
        <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-12 sm:px-6 sm:pt-16">
          <p className="text-xs font-black uppercase tracking-[.25em] text-[#BFFE00]">SKOR Reports</p>
          <h1 className="mt-3 font-['Bebas_Neue',Impact,sans-serif] text-[clamp(56px,10vw,120px)] leading-[.85]">The official record,<br />in full.</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/60 sm:text-lg">Technical reports, season reviews and awards reports from the competitions on SKOR. Read them here, page by page, or download the PDF.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <label className="flex min-h-12 min-w-[240px] flex-1 basis-full items-center sm:basis-auto gap-2 rounded-full border border-white/15 bg-white/[.04] px-4 sm:max-w-md">
              <Search className="h-4 w-4 shrink-0 text-white/40" /><span className="sr-only">Search reports</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by competition or title" className="w-full bg-transparent text-sm outline-none placeholder:text-white/35" />
            </label>
            <Link to="/organizer-hub?section=reports" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/15 px-5 text-sm font-bold text-white/80 hover:border-[#BFFE00]/50 hover:text-white"><Upload className="h-4 w-4" />Publish a report</Link>
          </div>
          {types.length > 1 && (
            <div className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {[["all", "All reports"], ...types].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setType(k)} aria-pressed={type === k}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${type === k ? "bg-[#BFFE00] text-[#07110D]" : "border border-white/15 text-white/60 hover:text-white"}`}>{l}</button>
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="animate-pulse rounded-[18px] bg-white/5" style={{ aspectRatio: "3 / 4" }} />)}</div>
        ) : isError ? (
          <div className="rounded-2xl border border-white/10 p-8 text-center text-white/60" role="alert">Reports could not load. <button type="button" className="font-bold text-[#BFFE00] underline" onClick={() => refetch()}>Try again</button></div>
        ) : shown.length ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4">{shown.map((r) => <ReportCard key={r.id} report={r} />)}</div>
        ) : (
          <div className="mx-auto max-w-md py-16 text-center">
            <FileText className="mx-auto h-10 w-10 text-white/25" />
            <p className="mt-4 text-lg font-bold">{reports.length ? "No report matches your search." : "Reports are on the way."}</p>
            <p className="mt-2 text-sm text-white/50">Organisers publish their competition reports here. Run a competition on SKOR? Publish yours from your organiser workspace.</p>
          </div>
        )}
      </section>
    </main>
  );
}
