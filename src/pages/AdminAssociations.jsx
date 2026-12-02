import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Plus, Target } from "lucide-react";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { addAssociationStaff, createAssociation, listAssociations } from "@/lib/refereeService";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";

/** /admin/associations: SKOR admins create referees' associations and appoint their first admin. */
export default function AdminAssociations() {
  const qc = useQueryClient();
  usePageMeta({ title: "Referees' associations | SKOR admin", description: "Associations admin.", robots: "noindex, nofollow" });
  const { data = [], isLoading } = useQuery({ queryKey: ["assoc-list"], queryFn: listAssociations });
  const [f, setF] = useState({ name: "", short_name: "", state: "", email: "", phone: "", admin_email: "" });
  const [staff, setStaff] = useState({}), [busy, setBusy] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["assoc-list"] });
  const create = async (e) => {
    e.preventDefault(); setBusy("new");
    try { await createAssociation(f); toast.success(`${f.name} created${f.admin_email ? ` and ${f.admin_email} invited as admin` : ""}`); setF({ name: "", short_name: "", state: "", email: "", phone: "", admin_email: "" }); refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  const addAdmin = async (a) => {
    const s = staff[a.id] || {};
    if (!s.email) return;
    setBusy(a.id);
    try { await addAssociationStaff(a.id, s.email, s.role || "admin"); toast.success(`${s.email} added to ${a.short_name || a.name}`); setStaff({ ...staff, [a.id]: {} }); refresh(); } catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">SKOR admin</p><h1 className="font-heading text-4xl">Referees' associations</h1></div>
        <Link to="/admin/competition-leads" className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold"><Target className="h-4 w-4" />Competition leads</Link></header>
      <form onSubmit={create} className="grid gap-3 rounded-2xl border border-primary/30 bg-card p-5 sm:grid-cols-3">
        <h2 className="flex items-center gap-2 font-heading text-2xl sm:col-span-3"><Plus className="h-5 w-5 text-primary" />New association</h2>
        <label className="text-xs font-bold sm:col-span-2">Full name<input required minLength={3} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Referees Association of Nigeria, Oyo State Council" className={field} /></label>
        <label className="text-xs font-bold">Short name<input value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} placeholder="RAN Oyo" className={field} /></label>
        <label className="text-xs font-bold">State<input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold">Association email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold">Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={field} /></label>
        <label className="text-xs font-bold sm:col-span-2">First admin's email (chairman or secretary)<input type="email" value={f.admin_email} onChange={(e) => setF({ ...f, admin_email: e.target.value })} className={field} /></label>
        <button disabled={busy === "new"} className="min-h-11 self-end rounded-xl bg-primary px-5 font-black text-black">{busy === "new" ? "Creating…" : "Create"}</button>
      </form>
      {isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : data.length ? (
        <div className="space-y-3">{data.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
            <Building2 className="h-6 w-6 text-primary" />
            <div className="min-w-[200px] flex-1"><p className="font-black">{a.name}</p><p className="text-xs text-muted-foreground">{[a.short_name, a.state, `${a.members} members`].filter(Boolean).join(" · ")}</p></div>
            <input type="email" value={staff[a.id]?.email || ""} onChange={(e) => setStaff({ ...staff, [a.id]: { ...staff[a.id], email: e.target.value } })} placeholder="Add officer by email" className="min-h-10 rounded-xl border border-border bg-background px-3 text-xs" />
            <select value={staff[a.id]?.role || "admin"} onChange={(e) => setStaff({ ...staff, [a.id]: { ...staff[a.id], role: e.target.value } })} className="min-h-10 rounded-xl border border-border bg-background px-2 text-xs"><option value="admin">Admin</option><option value="secretary">Secretary</option><option value="assessor">Assessor</option></select>
            <button type="button" disabled={busy === a.id} onClick={() => addAdmin(a)} className="min-h-10 rounded-xl border border-border px-3 text-xs font-bold">Add</button>
            <Link to={`/association/${a.id}`} className="min-h-10 rounded-xl bg-primary px-3 py-2.5 text-xs font-black text-black">Open workspace</Link>
          </div>))}</div>) : <p className="text-center text-sm text-muted-foreground">No associations yet. Create your pilot association above.</p>}
    </div>
  );
}
