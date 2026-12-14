import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { SportStaticPage } from "@/components/static/SportStaticPage";
import { usePageMeta } from "@/hooks/usePageMeta";
import { submitApplication } from "@/lib/applications";

export const fieldClass = "mt-1 w-full rounded-xl border border-white/10 bg-[#101611] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-[#BFFE00]/60 focus:outline-none";
export const labelClass = "block text-xs text-white/50";

export function Field({ label, required, children }) {
  return <label className={labelClass}>{label}{required ? " *" : ""}{children}</label>;
}

// Shared layout for the Write for SKOR and Campus Reps pages: the role description, then the form.
export default function RecruitmentPage({ copy, kind, initial, renderFields, formTitle, aside }) {
  usePageMeta({ title: copy.metaTitle, description: copy.description, url: `https://skor.africa${copy.path}` });
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.website) return; // spam trap
    setBusy(true);
    try { await submitApplication(kind, form); setDone(true); setForm(initial); }
    catch (err) { setError(err.message || "Your application could not be sent. Please try again."); }
    finally { setBusy(false); }
  };

  return (
    <SportStaticPage eyebrow={copy.eyebrow} title={copy.title} intro={copy.intro}>
      <div className="grid gap-12 lg:grid-cols-[1fr_440px]">
        <div className="space-y-10">
          <a href="#apply" className="inline-flex rounded-full bg-[#BFFE00] px-5 py-3 text-sm font-black text-black lg:hidden">Apply now</a>
          {copy.sections.map((s) => (
            <section key={s.heading}>
              <h2 className="font-heading text-3xl uppercase tracking-wide">{s.heading}</h2>
              {s.paragraphs?.map((p) => <p key={p} className="mt-3 leading-7 text-white/62">{p}</p>)}
              {s.list && (
                <ul className="mt-4 space-y-2.5 text-[15px] leading-7 text-white/62">
                  {s.list.map((item) => <li key={item} className="flex gap-3"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#BFFE00]" /><span>{item}</span></li>)}
                </ul>
              )}
            </section>
          ))}
          {aside}
        </div>

        <div id="apply" className="scroll-mt-24">
          <form onSubmit={submit} className="rounded-[1.7rem] border border-white/10 bg-white/[.025] p-6 lg:sticky lg:top-24">
            <h2 className="font-heading text-3xl uppercase">{formTitle}</h2>
            {done ? (
              <div className="mt-5 flex gap-3 rounded-xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-4 text-sm leading-6 text-white/80">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#BFFE00]" />
                <div><p className="font-bold text-white">Application received.</p><p>The SKOR team will review it and reply by email.</p>
                  <button type="button" onClick={() => setDone(false)} className="mt-2 text-xs font-bold text-[#BFFE00]">Send another application</button></div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {renderFields(form, set)}
                <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.website} onChange={(e) => set("website", e.target.value)} />
                {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
                <button disabled={busy} className="w-full rounded-full bg-[#BFFE00] px-5 py-3 text-sm font-black text-black disabled:opacity-60">{busy ? "Sending…" : "Send application"}</button>
                <p className="text-[11px] leading-5 text-white/40">We use your details only to review your application and contact you about it.</p>
              </div>
            )}
          </form>
        </div>
      </div>
    </SportStaticPage>
  );
}
