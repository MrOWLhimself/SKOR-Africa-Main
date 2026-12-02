import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Download, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { coachCv, roleLabel } from "@/lib/coach";
import { usePageMeta } from "@/hooks/usePageMeta";

const n = (v) => Number(v || 0);
const ord = (k) => `${k}${["th", "st", "nd", "rd"][(k % 100 > 10 && k % 100 < 14) ? 0 : (k % 10 < 4 ? k % 10 : 0)]}`;

/** Public coach CV: record at every team coached on SKOR. Printable. */
export default function CoachCV() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["coach-cv", id], queryFn: () => coachCv(id), retry: false });
  const p = data?.profile || {}, teams = data?.teams || [];
  const tot = teams.reduce((a, t) => ({ p: a.p + n(t.p), w: a.w + n(t.w), d: a.d + n(t.d), l: a.l + n(t.l), gf: a.gf + n(t.gf), ga: a.ga + n(t.ga) }), { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
  usePageMeta(data ? { title: `${p.name}, coach | SKOR Africa`, description: `${p.name}: ${tot.p} matches coached on SKOR Africa, ${tot.w} won, ${tot.d} drawn, ${tot.l} lost.`, type: "profile" } : { title: "Coach | SKOR Africa" });
  if (isLoading) return <main className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></main>;
  if (error) return <main className="grid min-h-[60vh] place-items-center px-4 text-sm font-bold">{error.message === "This profile is private" ? "This coach's profile is private." : "Coach not found."}</main>;
  const share = async () => { const url = window.location.href; try { if (navigator.share) await navigator.share({ title: `${p.name}, coach`, url }); else { await navigator.clipboard.writeText(url); toast.success("Link copied"); } } catch { /* cancelled */ } };
  const winRate = tot.p ? Math.round((100 * tot.w) / tot.p) : null;
  return (
    <main className="min-h-screen bg-zinc-200 px-3 py-4 text-zinc-900 print:bg-white print:p-0">
      <style>{"@media print { @page { size: A4; margin: 12mm; } body * { visibility: hidden !important; } #coach-cv, #coach-cv * { visibility: visible !important; } #coach-cv { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none !important; } }"}</style>
      <div className="mx-auto mb-3 flex max-w-[820px] gap-2 print:hidden">
        {p.is_owner && <Link to="/coach" className="inline-flex min-h-11 items-center rounded-xl bg-white px-3 text-sm font-bold shadow-sm">My coach page</Link>}
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold shadow-sm"><Share2 className="h-4 w-4" />Share</button>
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white shadow-sm"><Download className="h-4 w-4" />Download PDF</button>
        </div>
      </div>
      <article id="coach-cv" className="mx-auto max-w-[820px] rounded-xl bg-white p-5 shadow-lg sm:p-8">
        <header className="flex gap-4">
          <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-zinc-100 text-3xl font-black text-zinc-400">{p.photo ? <img src={p.photo} alt={p.name} className="h-full w-full object-cover" /> : String(p.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-zinc-500">Coach CV</p>
            <h1 className="text-2xl font-black sm:text-3xl">{p.name}{p.verified && <BadgeCheck className="ml-1.5 inline h-6 w-6 text-emerald-600" aria-label="Verified" />}</h1>
            <p className="mt-1 text-sm font-bold">{[p.license && `Licence: ${p.license}`, p.experience ? `${p.experience} years coaching` : null, p.formation && `Prefers ${p.formation}`].filter(Boolean).join(" · ")}</p>
            <p className="text-sm text-zinc-600">{[p.association, p.state, p.country].filter(Boolean).join(" · ")}</p>
            {p.specialties && <p className="mt-1 text-sm text-zinc-600">Strengths: {p.specialties}</p>}
          </div>
        </header>
        <section className="mt-6"><h2 className="border-b-2 border-zinc-900 pb-1 text-xs font-black uppercase tracking-[.18em]">Record on SKOR</h2>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">{[["Matches", tot.p], ["Won", tot.w], ["Drawn", tot.d], ["Lost", tot.l], ["Goals for", tot.gf], ["Win rate", winRate == null ? "—" : `${winRate}%`]].map(([l, v]) => (
            <div key={l} className="rounded-lg border border-zinc-200 py-2 text-center"><p className="text-xl font-black">{v}</p><p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{l}</p></div>))}</div>
        </section>
        {p.bio && <section className="mt-6"><h2 className="border-b-2 border-zinc-900 pb-1 text-xs font-black uppercase tracking-[.18em]">Profile</h2><p className="mt-2 whitespace-pre-line text-sm text-zinc-700">{p.bio}</p></section>}
        <section className="mt-6"><h2 className="border-b-2 border-zinc-900 pb-1 text-xs font-black uppercase tracking-[.18em]">Teams coached</h2>
          {teams.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No teams linked yet.</p> : <div className="overflow-x-auto">
            <table className="mt-2 w-full min-w-[520px] text-left text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5 pr-2">Team</th><th className="pr-2">Competition</th><th className="pr-2">Role</th><th className="px-1 text-right">P</th><th className="px-1 text-right">W</th><th className="px-1 text-right">D</th><th className="px-1 text-right">L</th><th className="px-1 text-right">GF-GA</th><th className="pl-1 text-right">Finish</th></tr></thead>
              <tbody>{teams.map((t, i) => <tr key={i} className="border-t border-zinc-200"><td className="py-1.5 pr-2 font-bold">{t.team}{t.current ? " ·" : ""}{t.current && <span className="text-emerald-700"> now</span>}</td><td className="pr-2">{t.tournament}</td><td className="pr-2">{roleLabel(t.role)}</td>
                <td className="px-1 text-right">{n(t.p)}</td><td className="px-1 text-right">{n(t.w)}</td><td className="px-1 text-right">{n(t.d)}</td><td className="px-1 text-right">{n(t.l)}</td><td className="px-1 text-right">{n(t.gf)}-{n(t.ga)}</td><td className="pl-1 text-right">{t.position ? ord(t.position) : "—"}</td></tr>)}</tbody>
            </table></div>}
        </section>
        <footer className="mt-8 border-t border-zinc-200 pt-3 text-[10px] text-zinc-500">Built from SKOR Africa match records. Records count every completed match of each team while it is listed here. Contact details are never shown.</footer>
      </article>
    </main>
  );
}
