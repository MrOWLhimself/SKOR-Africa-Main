import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import TieBox from "@/components/ties/TieBox";
import SkorMark from "@/components/brand/SkorMark";

const LIME = "#BFFE00";
const fmtDate = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }); };

/** SKOR Africa branded team tie report. /sport/tie-report?id=MATCH */
export default function TieReport() {
  const id = new URLSearchParams(window.location.search).get("id");
  const { data: feed, isLoading } = useQuery({ queryKey: ["tie-report", id], enabled: !!id, refetchInterval: 20000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_tie_feed", { p_match_id: id }); if (error) throw error; return data; } });
  const url = `https://skor.africa/matches/${encodeURIComponent(id || "")}`;
  const [qr, setQr] = useState(null);
  useEffect(() => { let on = true; import("qrcode").then((Q) => Q.toDataURL(url, { margin: 0, width: 160 })).then((u) => on && setQr(u)).catch(() => {}); return () => { on = false; }; }, [url]);
  if (isLoading) return <p className="p-8">Loading report...</p>;
  if (!feed?.tie) return <p className="p-8">This fixture is not set up as a team tie.</p>;
  const m = feed.match, comp = feed.competition || {};
  const final = /completed/i.test(m.status || "");
  return (
    <div className="min-h-screen bg-white text-black">
      <style>{"@media print { @page { size: A4 portrait; margin: 8mm } nav, .no-print { display: none !important } body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } }"}</style>
      <div className="no-print flex justify-end p-4"><button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-4 text-sm font-bold text-white"><Printer className="h-4 w-4" />Print or save as PDF</button></div>
      <div className="mx-auto max-w-[1100px] px-4 pb-6 print:px-0">
        <div className="h-1.5 w-full" style={{ background: LIME }} />
        <header className="grid grid-cols-[190px_1fr_200px] items-start gap-4 pt-3">
          <div className="flex items-center gap-2"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#080d0a]"><SkorMark size={36} /></span><span className="leading-tight"><span className="block whitespace-nowrap text-[15px] font-black">SKÔR AFRICA</span><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-black/60">Official statistics</span></span></div>
          <div className="text-center">
            <h1 className="text-[22px] font-black uppercase leading-tight">{comp.name || m.sport} ({final ? "FINAL" : "LIVE"})</h1>
            <p className="text-[11px] font-semibold uppercase">{[m.venue, fmtDate(m.match_date), m.round].filter(Boolean).join(", ")}</p>
            <p className="mt-3 text-[20px] uppercase">{m.home_team_name} <b>{m.home_score ?? 0}</b> – <b>{m.away_score ?? 0}</b> {m.away_team_name}</p>
          </div>
          <div className="text-right text-[11px]"><p className="text-[18px] font-black leading-tight">{m.sport} Team Tie</p><p className="mt-2">Report generated: {new Date().toLocaleString("en-GB")}</p></div>
        </header>
        <div className="mt-4"><TieBox feed={feed} paper /></div>
        <footer className="mt-4 flex items-center justify-between gap-4 border-t-4 pt-2" style={{ borderColor: LIME }}>
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#080d0a]"><SkorMark size={24} /></span><p className="text-[10px] leading-tight"><b>Official statistics powered by SKOR Africa</b><br />Live scores and player profiles at <b>skor.africa</b></p></div>
          <div className="flex items-center gap-2 text-right text-[9px] text-black/70"><span>Scan for the live match page</span>{qr && <img src={qr} alt="QR code to the match page" className="h-14 w-14" />}</div>
        </footer>
      </div>
    </div>
  );
}
