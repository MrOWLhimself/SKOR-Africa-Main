import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_TYPES, checkDocumentFile, myVerification, requestVerification } from "@/lib/playerVerification";

const input = "mt-1 min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900";

/** Shown to the player on their own CV: ask for the Verified badge, or see where the request stands. */
export default function RequestVerification({ profileId, defaultName }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ legalName: defaultName || "", dateOfBirth: "", documentType: "national_id", file: null });
  const { data: req, isLoading } = useQuery({ queryKey: ["my-verification", profileId], queryFn: () => myVerification(profileId), enabled: !!profileId });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  if (isLoading) return null;
  if (req?.status === "pending") {
    return <Box><Clock className="h-5 w-5 shrink-0 text-amber-600" /><div><p className="font-bold">Verification requested</p><p className="text-sm text-zinc-600">SKOR is checking your document. Your CV shows the Verified badge once it is approved.</p></div></Box>;
  }

  const submit = async (e) => {
    e.preventDefault();
    try { checkDocumentFile(form.file); } catch (err) { toast.error(err.message); return; }
    setBusy(true);
    try {
      await requestVerification({ profileId, ...form });
      toast.success("Verification request sent");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["my-verification", profileId] });
    } catch (err) { toast.error(err.message || "Could not send the request"); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto mb-3 max-w-[820px] rounded-xl border border-emerald-600/30 bg-emerald-50 p-4 text-zinc-900 print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        <BadgeCheck className="h-6 w-6 shrink-0 text-emerald-600" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">Get the Verified badge on your CV</p>
          <p className="text-sm text-zinc-600">Scouts trust verified players more. Upload an ID once; SKOR checks your name and age, then deletes the document.</p>
          {req?.status === "rejected" && <p className="mt-1 text-sm font-bold text-red-700">Your last request was not approved: {req.reason}</p>}
        </div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white">{req?.status === "rejected" ? "Try again" : "Request verification"}</button>}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">Full name as on the document<input value={form.legalName} onChange={(e) => set("legalName", e.target.value)} required className={input} /></label>
          <label className="text-sm font-bold">Date of birth<input type="date" value={form.dateOfBirth} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("dateOfBirth", e.target.value)} required className={input} /></label>
          <label className="text-sm font-bold">Document<select value={form.documentType} onChange={(e) => set("documentType", e.target.value)} className={input}>{DOCUMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="text-sm font-bold">Photo or scan (JPG, PNG or PDF, up to 5 MB)
            <span className={`${input} flex cursor-pointer items-center gap-2`}><Upload className="h-4 w-4" /><span className="truncate font-normal">{form.file ? form.file.name : "Choose file"}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => set("file", e.target.files?.[0] || null)} /></span>
          </label>
          <p className="text-xs text-zinc-600 sm:col-span-2">Only SKOR admins can see the document. It is deleted as soon as your request is decided. Your date of birth is never printed on the CV; only your age is.</p>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Send for verification</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-bold">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

function Box({ children }) {
  return <div className="mx-auto mb-3 flex max-w-[820px] items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-50 p-4 text-zinc-900 print:hidden">{children}</div>;
}
