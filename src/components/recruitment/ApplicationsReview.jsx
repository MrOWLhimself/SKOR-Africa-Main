import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { listApplications, reviewApplication } from "@/lib/applications";

const LABELS = {
  beats: "Wants to cover", competitions: "Competitions", experience: "Experience", samples: "Writing samples", bio: "Bio",
  x_handle: "X", faculty: "Faculty / department", level: "Level", campus_competitions: "Campus competitions",
  involvement: "Role in campus sport", motivation: "Why", socials: "Socials",
};
const STATUS_STYLE = { new: "bg-sky-500/15 text-sky-600", shortlisted: "bg-amber-500/15 text-amber-600", approved: "bg-emerald-500/15 text-emerald-600", declined: "bg-muted text-muted-foreground" };
const FILTERS = [["open", "To review"], ["approved", "Approved"], ["declined", "Declined"], ["all", "All"]];

function Links({ text }) {
  return <span className="whitespace-pre-wrap break-words">{String(text).split(/(\s+)/).map((part, i) => /^https?:\/\/\S+$/.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer noopener" className="text-primary underline">{part}</a> : part)}</span>;
}

function Card({ app, kind, onDone }) {
  const [note, setNote] = useState(app.review_note || "");
  const [busy, setBusy] = useState(false);
  const act = async (status) => {
    setBusy(true);
    try {
      const r = await reviewApplication(app.id, status, note);
      toast.success(status === "approved" && kind === "writer" ? `Approved. Writer access and author page /newsroom/author/${r.author_slug} are ready.` : `Marked ${status}`);
      onDone();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const open = ["new", "shortlisted"].includes(app.status);
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{app.full_name} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${STATUS_STYLE[app.status]}`}>{app.status}</span></p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <a href={`mailto:${app.email}`} className="underline">{app.email}</a>
            {app.phone && <> · <a href={`https://wa.me/${app.phone.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer" className="underline">{app.phone}</a></>}
            {[app.institution, app.city, app.country_code].filter(Boolean).map((x) => ` · ${x}`)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Applied {new Date(app.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            {kind === "writer" && <> · {app.has_account ? "Has a SKOR account" : "No SKOR account yet: ask them to sign up with this email before approving"}</>}
            {app.author_slug && <> · <a href={`/newsroom/author/${app.author_slug}`} className="underline">author page</a></>}
          </p>
        </div>
      </div>
      <dl className="mt-3 grid gap-2 text-sm">
        {Object.entries(app.details || {}).map(([k, v]) => <div key={k}><dt className="text-xs font-bold text-muted-foreground">{LABELS[k] || k}</dt><dd><Links text={v} /></dd></div>)}
      </dl>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Private note (optional)" className="mt-3 w-full rounded-md border border-border bg-secondary px-3 py-2 text-sm" />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || app.status === "approved"} onClick={() => act("approved")}>{kind === "writer" ? "Approve and give writer access" : "Approve"}</Button>
        {open && app.status !== "shortlisted" && <Button size="sm" variant="outline" disabled={busy} onClick={() => act("shortlisted")}>Shortlist</Button>}
        {app.status !== "declined" && <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => act("declined")}>Decline</Button>}
        {!open && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act("new")}>Reopen</Button>}
      </div>
    </article>
  );
}

// Review list for Write for SKOR (kind="writer") or Campus Rep (kind="campus_rep") applications.
export default function ApplicationsReview({ kind, title, intro }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("open");
  const { data = [], isLoading, error } = useQuery({ queryKey: ["skor-applications", kind], queryFn: () => listApplications(kind) });
  const rows = data.filter((a) => filter === "all" || (filter === "open" ? ["new", "shortlisted"].includes(a.status) : a.status === filter));
  const waiting = data.filter((a) => ["new", "shortlisted"].includes(a.status)).length;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-heading text-2xl">{title} {waiting > 0 && <span className="ml-1 rounded-full bg-primary px-2 py-0.5 align-middle text-xs font-black text-primary-foreground">{waiting}</span>}</h2>
        {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{FILTERS.map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs font-bold ${filter === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>)}</div>
      {isLoading ? <div className="h-32 animate-pulse rounded-2xl bg-secondary" />
        : error ? <p className="text-sm text-destructive">{error.message}</p>
        : rows.length ? rows.map((a) => <Card key={a.id} app={a} kind={kind} onDone={() => { qc.invalidateQueries({ queryKey: ["skor-applications", kind] }); qc.invalidateQueries({ queryKey: ["newsroom-staff"] }); qc.invalidateQueries({ queryKey: ["newsroom-authors"] }); }} />)
        : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No applications here.</p>}
    </section>
  );
}
