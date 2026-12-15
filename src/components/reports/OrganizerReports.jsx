import React, { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ExternalLink, FileUp, ImagePlus, Loader2, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteReport, formatBytes, inspectPdf, listManagedReports, MAX_REPORT_MB, REPORT_TYPES, reportFileUrl,
  reportTypeLabel, saveReport, uploadReportFile,
} from "@/lib/reports";

const field = "mt-1.5 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

function ReportForm({ competitions, report, onClose, onSaved }) {
  const editing = !!report;
  const [compId, setCompId] = useState(report?.competition_id || competitions[0]?.id || "");
  const [title, setTitle] = useState(report?.title || "");
  const [type, setType] = useState(report?.report_type || "technical");
  const [season, setSeason] = useState(report?.season_label || "");
  const [summary, setSummary] = useState(report?.summary || "");
  const [pdf, setPdf] = useState(null);
  const [meta, setMeta] = useState({ pages: report?.page_count || null, cover: null });
  const [coverFile, setCoverFile] = useState(null);
  const [busy, setBusy] = useState("");
  const pdfInput = useRef(null);
  const coverInput = useRef(null);
  const coverPreview = useMemo(() => {
    const f = coverFile || meta.cover;
    return f ? URL.createObjectURL(f) : reportFileUrl(report?.cover_path);
  }, [coverFile, meta.cover, report?.cover_path]);

  const pickPdf = async (file) => {
    if (!file) return;
    if (file.size > MAX_REPORT_MB * 1048576) { toast.error(`The PDF is larger than ${MAX_REPORT_MB} MB`); return; }
    setPdf(file);
    if (!title) setTitle(file.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim());
    setBusy("Reading the PDF");
    try { setMeta(await inspectPdf(file)); } catch { setMeta({ pages: null, cover: null }); toast.error("That file does not look like a valid PDF"); setPdf(null); }
    finally { setBusy(""); }
  };

  const submit = async (status) => {
    if (!compId) { toast.error("Choose the competition"); return; }
    if (title.trim().length < 4) { toast.error("Give the report a title"); return; }
    if (!editing && !pdf) { toast.error("Choose the report PDF"); return; }
    try {
      let file_path = report?.file_path; let file_size = report?.file_size; let cover_path = report?.cover_path || null;
      if (pdf) { setBusy("Uploading the PDF"); file_path = await uploadReportFile(compId, pdf, "pdf"); file_size = pdf.size; }
      const cover = coverFile || (pdf ? meta.cover : null);
      if (cover) { setBusy("Uploading the cover"); cover_path = await uploadReportFile(compId, cover, "image"); }
      setBusy(status === "published" ? "Publishing" : "Saving");
      const row = await saveReport({
        id: report?.id, competition_id: compId, title: title.trim(), report_type: type, season_label: season.trim(),
        summary: summary.trim(), file_path, file_size, page_count: meta.pages || report?.page_count, cover_path, status,
      });
      toast.success(status === "published" ? "Report published" : "Draft saved");
      onSaved(row);
    } catch (e) { toast.error(e?.message || "Could not save the report"); }
    finally { setBusy(""); }
  };

  return (
    <div className="rounded-2xl border border-primary/30 bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div><h3 className="font-heading text-2xl">{editing ? "Edit report" : "Publish a report"}</h3><p className="text-xs text-muted-foreground">PDF up to {MAX_REPORT_MB} MB. Anyone can read it on SKOR and download it once published.</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-secondary"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-[200px_1fr]">
        <div>
          <button type="button" onClick={() => pdfInput.current?.click()} className="relative block w-full overflow-hidden rounded-xl border-2 border-dashed border-border bg-secondary/30 text-center hover:border-primary/60" style={{ aspectRatio: "3 / 4" }}>
            {coverPreview ? <img src={coverPreview} alt="Report cover" className="h-full w-full object-cover object-top" /> : (
              <span className="flex h-full flex-col items-center justify-center gap-2 p-4 text-sm text-muted-foreground"><FileUp className="h-8 w-8 text-primary" />{editing ? "Replace the PDF" : "Choose the PDF"}</span>
            )}
          </button>
          <input ref={pdfInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => pickPdf(e.target.files?.[0])} />
          <p className="mt-2 truncate text-xs text-muted-foreground">{pdf ? `${pdf.name} · ${formatBytes(pdf.size)}${meta.pages ? ` · ${meta.pages} pages` : ""}` : editing ? `Current PDF${report.page_count ? ` · ${report.page_count} pages` : ""}` : "The first page becomes the cover."}</p>
          <button type="button" onClick={() => coverInput.current?.click()} className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"><ImagePlus className="h-3.5 w-3.5" />Use a different cover image</button>
          <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setCoverFile(e.target.files?.[0] || null)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold sm:col-span-2">Competition
            <select className={field} value={compId} onChange={(e) => setCompId(e.target.value)} disabled={editing}>{competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
          <label className="text-xs font-bold sm:col-span-2">Title<input className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="IHFL 6.0 Technical Report" /></label>
          <label className="text-xs font-bold">Type<select className={field} value={type} onChange={(e) => setType(e.target.value)}>{REPORT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-xs font-bold">Season or edition<input className={field} value={season} onChange={(e) => setSeason(e.target.value)} maxLength={60} placeholder="2026 season" /></label>
          <label className="text-xs font-bold sm:col-span-2">Summary<textarea className={`${field} min-h-28 py-2`} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={2000} placeholder="What the report covers: results, standards, awards, recommendations." /></label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button type="button" disabled={!!busy} onClick={() => submit("published")}>{busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{busy}</> : editing && report.status === "published" ? "Save changes" : "Publish"}</Button>
            {!(editing && report.status === "published") && <Button type="button" variant="outline" disabled={!!busy} onClick={() => submit("draft")}>Save as draft</Button>}
            {editing && report.status === "published" && <Button type="button" variant="outline" disabled={!!busy} onClick={() => submit("draft")}>Unpublish</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OrganizerReports({ competitions = [] }) {
  const qc = useQueryClient();
  const ids = competitions.map((c) => c.id).filter(Boolean);
  const [form, setForm] = useState(null); // null | "new" | report
  const { data: reports = [], isLoading, isError, refetch } = useQuery({ queryKey: ["organizer-reports", ids.join(",")], queryFn: () => listManagedReports(ids), enabled: ids.length > 0 });
  const names = Object.fromEntries(competitions.map((c) => [c.id, c.name]));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["organizer-reports"] }); qc.invalidateQueries({ queryKey: ["reports-library"] }); };
  const remove = async (r) => {
    if (!window.confirm(`Delete "${r.title}"? The PDF is removed from SKOR.`)) return;
    try { await deleteReport(r.id); toast.success("Report deleted"); refresh(); } catch (e) { toast.error(e?.message || "Could not delete the report"); }
  };

  if (!competitions.length) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Reports are published per competition. Once a competition is linked to your organiser account you can publish its reports here.</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div><h2 className="font-heading text-2xl">Competition reports</h2><p className="text-sm text-muted-foreground">Upload technical reports, season reviews and awards reports. Fans read them on your competition page and in <Link to="/news/reports" className="text-primary underline">SKOR Reports</Link>, and can download the PDF.</p></div>
        {form === null && <Button type="button" onClick={() => setForm("new")} className="gap-2"><FileUp className="h-4 w-4" />Publish a report</Button>}
      </div>
      {form !== null && <ReportForm competitions={competitions} report={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); refresh(); }} />}
      {isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading your reports...</p>
        : isError ? <p role="alert" className="text-sm">Reports could not load. <button type="button" className="underline" onClick={() => refetch()}>Retry</button></p>
        : reports.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No reports yet.</p>
        : (
          <ul className="space-y-2">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
                <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md bg-secondary">{r.cover_path && <img src={reportFileUrl(r.cover_path)} alt="" className="h-full w-full object-cover object-top" />}</div>
                <div className="min-w-[180px] flex-1">
                  <p className="font-semibold leading-snug">{r.title}</p>
                  <p className="text-xs text-muted-foreground">{[names[r.competition_id], reportTypeLabel(r.report_type), r.page_count ? `${r.page_count} pages` : "", r.status === "published" ? `${r.view_count} reads · ${r.download_count} downloads` : ""].filter(Boolean).join(" · ")}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${r.status === "published" ? "bg-primary/15 text-primary" : "bg-amber-400/15 text-amber-400"}`}>{r.status}</span>
                <div className="flex items-center">
                  <Link to={`/news/reports/${r.slug}`} className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Open ${r.title}`}><ExternalLink className="h-4 w-4" /></Link>
                  <button type="button" onClick={() => setForm(r)} className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Edit ${r.title}`}><Pencil className="h-4 w-4" /></button>
                  <button type="button" onClick={() => remove(r)} className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400" aria-label={`Delete ${r.title}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
