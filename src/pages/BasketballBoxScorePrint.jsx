import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildBox } from "@/lib/basketballBox";
import FibaBoxScore from "@/components/basketball/FibaBoxScore";
import SkorMark from "@/components/brand/SkorMark";

const LIME = "#BFFE00";
const fmtDate = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }); };
const fmtStamp = (d) => d.toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const duration = (a, b) => { if (!a) return ""; const ms = (b ? new Date(b) : new Date()) - new Date(a); if (!(ms > 0)) return ""; const m = Math.round(ms / 60000); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** SKOR Africa branded FIBA box score report (print / save as PDF). /basketball/box-score?id=MATCH */
export default function BasketballBoxScorePrint() {
  const id = new URLSearchParams(window.location.search).get("id");
  const { data: feed, isLoading, error } = useQuery({
    queryKey: ["bbx-print", id], enabled: !!id, refetchInterval: 15000,
    queryFn: async () => { const { data, error: e } = await supabase.rpc("skor_bbx_feed", { p_match_id: id }); if (e) throw e; return data; },
  });
  const box = useMemo(() => (feed ? buildBox(feed, { nowPeriod: feed.clock?.period, nowClock: feed.clock?.seconds }) : null), [feed]);
  const matchUrl = `https://skor.africa/basketball/game?id=${encodeURIComponent(id || "")}`;
  const [qr, setQr] = useState(null);
  useEffect(() => { let on = true; import("qrcode").then((Q) => Q.toDataURL(matchUrl, { margin: 0, width: 160 })).then((u) => on && setQr(u)).catch(() => {}); return () => { on = false; }; }, [matchUrl]);
  useEffect(() => { if (feed?.match) document.title = `${feed.match.home_team_name} v ${feed.match.away_team_name} · FIBA Box Score · SKOR Africa`; }, [feed?.match]);

  if (!id) return <p className="p-8">Missing match.</p>;
  if (isLoading) return <p className="p-8">Loading box score...</p>;
  if (error || !feed || !box) return <p className="p-8">Box score not available.</p>;
  const m = feed.match, info = feed.info || {}, comp = feed.competition || {};
  const final = /completed/i.test(m.status || "");
  const umpires = [info.umpire_1, info.umpire_2].filter(Boolean).map((x) => x.toUpperCase()).join(" , ");
  const table = [["Commissioner", info.commissioner], ["Scorer", info.scorer], ["Assistant scorer", info.assistant_scorer], ["Timekeeper", info.timekeeper], ["Shot clock", info.shot_clock_operator]].filter(([, v]) => v);
  return (
    <div className="min-h-screen bg-white text-black">
      <style>{"@media print { @page { size: A4 portrait; margin: 8mm } nav, footer.site, .no-print { display: none !important } body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } }"}</style>
      <div className="no-print flex justify-end gap-2 p-4"><button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-4 text-sm font-bold text-white"><Printer className="h-4 w-4" />Print or save as PDF</button></div>
      <div className="mx-auto max-w-[1100px] px-4 pb-6 print:px-0">
        <div className="h-1.5 w-full" style={{ background: LIME }} />
        <header className="grid grid-cols-[190px_1fr_220px] items-start gap-4 pt-3">
          <div className="flex flex-col items-start gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#080d0a]"><SkorMark size={36} /></span>
              <span className="leading-tight"><span className="block whitespace-nowrap text-[15px] font-black tracking-wide">SKÔR AFRICA</span><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-black/60">Official statistics</span></span>
            </div>
            {comp.logo_url && <img src={comp.logo_url} alt="" className="h-16 w-16 object-contain" />}
          </div>
          <div className="text-center">
            <h1 className="text-[22px] font-black uppercase leading-tight">{comp.name || "Basketball"} ({final ? "FINAL" : "LIVE"})</h1>
            <p className="text-[11px] font-semibold uppercase">{[m.venue, fmtDate(m.match_date)].filter(Boolean).join(", ")}{m.match_time ? ` Start time: ${String(m.match_time).slice(0, 5)}` : ""}</p>
            {m.round && <p className="text-[11px] uppercase text-black/70">{m.round}</p>}
            <p className="mt-3 text-[20px] uppercase">{m.home_team_name} <b>{box.score.home}</b> – <b>{box.score.away}</b> {m.away_team_name}</p>
            <p className="text-[12px]">({box.periods.map((p) => `${p.home}-${p.away}`).join(", ")})</p>
          </div>
          <div className="text-right text-[11px]">
            <p className="text-[20px] font-black leading-tight">{box.x3 ? "FIBA 3x3 Box Score" : "FIBA Box Score"}</p>
            {info.game_no && <p className="mt-2">Game No.: {info.game_no}</p>}
            {duration(m.started_at, m.finished_at) && <p>Game Duration: {duration(m.started_at, m.finished_at)}</p>}
            <p>Report Generated: {fmtStamp(new Date())}</p>
          </div>
        </header>
        {(info.crew_chief || umpires || table.length > 0) && (
          <div className="mt-2 text-right text-[12px]">
            {(info.crew_chief || umpires) && <p>{info.crew_chief && <><b>Crew Chief:</b> {info.crew_chief.toUpperCase()} </>}{umpires && <><b>Umpire(s):</b> {umpires}</>}</p>}
            {table.length > 0 && <p className="text-[11px]">{table.map(([k, v]) => <span key={k} className="ml-3"><b>{k}:</b> {v.toUpperCase()}</span>)}</p>}
          </div>
        )}
        <div className="mt-4"><FibaBoxScore box={box} paper /></div>
        <footer className="mt-4 flex items-center justify-between gap-4 border-t-4 pt-2" style={{ borderColor: LIME }}>
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#080d0a]"><SkorMark size={24} /></span>
            <p className="text-[10px] leading-tight"><b>Official statistics powered by SKOR Africa</b><br />Live scores, box scores and player profiles at <b>skor.africa</b></p>
          </div>
          <div className="flex items-center gap-2 text-right text-[9px] leading-tight text-black/70">
            <span>Scan for the live match page<br />{matchUrl.replace("https://", "")}</span>
            {qr && <img src={qr} alt="QR code to the match page" className="h-14 w-14" />}
          </div>
        </footer>
      </div>
    </div>
  );
}
