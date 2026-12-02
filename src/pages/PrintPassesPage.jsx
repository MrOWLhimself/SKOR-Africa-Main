import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Download, Loader2, Printer, RefreshCw } from "lucide-react";
import { origin, reissuePass, teamPasses } from "@/lib/matchday";
import { passUrl } from "@/lib/matchdayRules";
import { QrImage } from "@/components/matchday/QrBits";
import CompetitionPassShare, { CompetitionPassDownload, downloadAllPassCards } from "@/components/player/CompetitionPassShare";

/** Printable player passes (credit-card size, 8 per A4 page) with photo and a personal verification QR. */
export default function PrintPassesPage() {
  const [params] = useSearchParams();
  const tournamentId = params.get("tournament");
  const teamId = params.get("team");
  const [onlyEligible, setOnlyEligible] = useState(false);
  const { data = [], isLoading, error } = useQuery({ queryKey: ["team-passes", tournamentId, teamId], queryFn: () => teamPasses(tournamentId, teamId), enabled: !!tournamentId });
  const qc = useQueryClient();
  const reissue = async (p) => {
    if (!window.confirm(`Issue a new pass for ${p.name}? The old card will stop working at the gate.`)) return;
    try { await reissuePass(p.id); toast.success("New pass issued. Print it now."); qc.invalidateQueries({ queryKey: ["team-passes", tournamentId, teamId] }); }
    catch (e) { toast.error(e.message); }
  };
  const [zipping, setZipping] = useState(null);
  const downloadAll = async () => {
    const withPhoto = passes.filter((p) => p.photo_url);
    const skipped = passes.length - withPhoto.length;
    if (!withPhoto.length) { toast.error("None of these players has a photo yet. Add photos before downloading cards."); return; }
    const comp = String(withPhoto[0]?.competition || "competition").replace(/\W+/g, "-");
    const team = teamId && withPhoto[0]?.team ? `-${String(withPhoto[0].team).replace(/\W+/g, "-")}` : "";
    setZipping([0, withPhoto.length]);
    try {
      await downloadAllPassCards(withPhoto, `${comp}${team}-competition-cards.zip`, (d, t) => setZipping([d, t]));
      toast.success(`${withPhoto.length} competition cards downloaded${skipped ? `. ${skipped} player${skipped > 1 ? "s" : ""} without a photo skipped.` : ""}`);
    }
    catch (e) { toast.error(e.message || "Could not create the cards"); } finally { setZipping(null); }
  };
  const passes = useMemo(() => data.filter((p) => !onlyEligible || p.eligibility?.verdict !== "deny"), [data, onlyEligible]);
  const noPhoto = data.filter((p) => !p.photo_url).length;
  if (!tournamentId) return <p className="p-10 text-center">Open this page from your club or competition dashboard.</p>;
  return (
    <div className="min-h-screen bg-neutral-100 px-4 py-6 text-black print:bg-white print:p-0">
      <style>{"@page{size:A4;margin:10mm}@media print{.no-print{display:none!important}.pass{break-inside:avoid}}"}</style>
      <div className="no-print mx-auto mb-5 flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <div><button type="button" onClick={() => window.history.back()} className="inline-flex items-center gap-1.5 text-sm text-black/60"><ArrowLeft className="h-4 w-4" />Back</button><h1 className="mt-1 text-2xl font-black">Player passes &amp; competition cards</h1><p className="text-sm text-black/60">{data.length} players{noPhoto ? ` · ${noPhoto} without a photo` : ""}. Each QR is unique to the player and is checked live at the gate.</p></div>
        <div className="flex items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyEligible} onChange={(e) => setOnlyEligible(e.target.checked)} />Eligible players only</label><button type="button" onClick={downloadAll} disabled={!!zipping || !passes.length} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-black/20 bg-white px-4 text-sm font-black disabled:opacity-50">{zipping ? <><Loader2 className="h-4 w-4 animate-spin" />Making cards {zipping[0]}/{zipping[1]}</> : <><Download className="h-4 w-4" />Download all cards (.zip)</>}</button><button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-5 text-sm font-black text-white"><Printer className="h-4 w-4" />Print</button></div>
      </div>
      {isLoading ? <Loader2 className="mx-auto mt-20 h-6 w-6 animate-spin" /> : error ? <p className="text-center">{error.message}</p> : (
        <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-[4mm]">
          {passes.map((p) => (
            <div key={p.id} className="pass flex h-[54mm] w-full overflow-hidden rounded-xl border border-black/20 bg-white" style={{ maxWidth: "86mm" }}>
              <div className="flex w-[26mm] shrink-0 flex-col items-center justify-between bg-[#071008] p-[2mm] text-white">
                <p className="text-[6pt] font-black tracking-[.2em] text-[#BFFE00]">SKOR</p>
                {p.photo_url ? <img src={p.photo_url} alt="" className="h-[26mm] w-[22mm] rounded object-cover" /> : <div className="grid h-[26mm] w-[22mm] place-items-center rounded bg-white/10 text-[16pt] font-black">{p.jersey ?? "?"}</div>}
                <p className="text-[14pt] font-black leading-none">{p.jersey != null ? `#${p.jersey}` : ""}</p>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between p-[2.5mm]">
                <div className="min-w-0">
                  <p className="truncate text-[6.5pt] font-bold uppercase text-black/55">{p.competition}</p>
                  <p className="mt-[1mm] text-[10pt] font-black leading-tight">{p.name}</p>
                  <p className="truncate text-[7.5pt] font-semibold text-black/70">{p.team}</p>
                  {p.position && <p className="text-[6.5pt] text-black/55">{p.position}</p>}
                </div>
                <div className="flex items-end justify-between gap-1">
                  <div><p className="font-mono text-[7pt] font-bold tracking-wider">{p.pass_code}</p><p className="text-[5.5pt] text-black/50">Scan to verify · skor.africa</p>{p.eligibility?.verdict === "deny" && <p className="no-print text-[6pt] font-bold text-red-600">Not eligible</p>}<button type="button" onClick={() => reissue(p)} className="no-print mt-[1mm] inline-flex items-center gap-1 text-[6.5pt] font-bold text-black/60 underline"><RefreshCw className="h-2.5 w-2.5" />Reissue (lost card)</button>{p.photo_url ? <span className="no-print mt-[1mm] flex gap-2"><CompetitionPassDownload pass={p} className="text-[6.5pt] font-bold text-black/60 underline" /><CompetitionPassShare pass={p} label="Share" className="!min-h-0 !gap-1 !border-0 !p-0 !text-[6.5pt] !text-black/60 underline [&_svg]:!h-2.5 [&_svg]:!w-2.5" /></span> : <span className="no-print mt-[1mm] block text-[6.5pt] font-bold text-amber-700">No photo: card locked until a photo is added</span>}</div>
                  <QrImage value={passUrl(origin(), p.pass_code)} size={74} className="!rounded-none !p-0" alt={`Pass QR for ${p.name}`} />
                </div>
              </div>
            </div>
          ))}
          {passes.length === 0 && <p className="text-center">No players to print.</p>}
        </div>
      )}
      <p className="no-print mx-auto mt-6 max-w-4xl text-xs text-black/50">Lost a pass? Tap “Reissue” on that card: the old card stops working at the gate and you print the new one. “Download card” saves a competition card image (photo, team, QR, competition colours) for that player; “Download all cards” saves every card in one ZIP to send to players or print. <Link className="underline" to="/club-manager-dashboard">Club hub</Link></p>
    </div>
  );
}
