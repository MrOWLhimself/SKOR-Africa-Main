import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildSetBox } from "@/lib/setSportBox";
import SetSportBoxScore from "@/components/setsport/SetSportBoxScore";
import SkorMark from "@/components/brand/SkorMark";

const LIME = "#BFFE00";
const fmtDate = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }); };
const stamp = (d) => d.toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const hm = (ms) => { if (!(ms > 0)) return ""; const m = Math.round(ms / 60000); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const OFFICIAL_LABELS = [["referee_1", "1st Referee"], ["referee_2", "2nd Referee"], ["chair_umpire", "Umpire"], ["scorer", "Scorer"], ["assistant_scorer", "Assistant Scorer"], ["line_judges", "Line Judges"], ["supervisor", "Supervisor"], ["commissioner", "Commissioner"]];

/** SKOR Africa branded match report for volleyball, tennis, table tennis, badminton, squash. /sport/report?id=MATCH */
export default function SetSportReport() {
  const id = new URLSearchParams(window.location.search).get("id");
  const { data: feed, isLoading, error } = useQuery({
    queryKey: ["sp-report", id], enabled: !!id, refetchInterval: 15000,
    queryFn: async () => { const { data, error: e } = await supabase.rpc("skor_point_feed", { p_match_id: id }); if (e) throw e; return data; },
  });
  const box = useMemo(() => (feed?.session ? buildSetBox(feed) : null), [feed]);
  const url = `https://skor.africa/matches/${encodeURIComponent(id || "")}`;
  const [qr, setQr] = useState(null);
  useEffect(() => { let on = true; import("qrcode").then((Q) => Q.toDataURL(url, { margin: 0, width: 160 })).then((u) => on && setQr(u)).catch(() => {}); return () => { on = false; }; }, [url]);
  useEffect(() => { if (feed?.match) document.title = `${feed.match.home_team_name} v ${feed.match.away_team_name} · Match Report · SKOR Africa`; }, [feed?.match]);
  if (!id) return <p className="p-8">Missing match.</p>;
  if (isLoading) return <p className="p-8">Loading report...</p>;
  if (error || !feed || !box) return <p className="p-8">Report not available yet. The match has not started in the stat console.</p>;
  const m = feed.match, info = feed.session?.info || {}, comp = feed.competition || {};
  const final = box.decided || /completed/i.test(m.status || "");
  const officials = OFFICIAL_LABELS.filter(([k]) => info[k]).map(([k, l]) => [l, info[k]]);
  const title = box.kind === "volleyball" ? "Volleyball Match Report" : box.kind === "tennis" ? "Tennis Match Report" : `${m.sport} Match Report`;
  return (
    <div className="min-h-screen bg-white text-black">
      <style>{"@media print { @page { size: A4 portrait; margin: 8mm } nav, footer.site, .no-print { display: none !important } body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } }"}</style>
      <div className="no-print flex justify-end p-4"><button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-4 text-sm font-bold text-white"><Printer className="h-4 w-4" />Print or save as PDF</button></div>
      <div className="mx-auto max-w-[1100px] px-4 pb-6 print:px-0">
        <div className="h-1.5 w-full" style={{ background: LIME }} />
        <header className="grid grid-cols-[190px_1fr_220px] items-start gap-4 pt-3">
          <div className="flex flex-col items-start gap-2">
            <div className="flex items-center gap-2"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#080d0a]"><SkorMark size={36} /></span><span className="leading-tight"><span className="block whitespace-nowrap text-[15px] font-black tracking-wide">SKÔR AFRICA</span><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-black/60">Official statistics</span></span></div>
            {comp.logo_url && <img src={comp.logo_url} alt="" className="h-16 w-16 object-contain" />}
          </div>
          <div className="text-center">
            <h1 className="text-[22px] font-black uppercase leading-tight">{comp.name || m.sport} ({final ? "FINAL" : "LIVE"})</h1>
            <p className="text-[11px] font-semibold uppercase">{[m.venue, fmtDate(m.match_date)].filter(Boolean).join(", ")}{m.match_time ? ` Start time: ${String(m.match_time).slice(0, 5)}` : ""}</p>
            {m.round && <p className="text-[11px] uppercase text-black/70">{m.round}</p>}
            <p className="mt-3 text-[20px] uppercase">{m.home_team_name} <b>{box.setsWon.home}</b> – <b>{box.setsWon.away}</b> {m.away_team_name}</p>
            {box.sets.some((x) => x.done) && <p className="text-[12px]">({box.sets.filter((x) => x.done).map((x) => `${x.home}-${x.away}${x.tb ? `(${Math.min(x.tb.home, x.tb.away)})` : ""}`).join(", ")})</p>}
          </div>
          <div className="text-right text-[11px]">
            <p className="text-[20px] font-black leading-tight">{title}</p>
            {info.game_no && <p className="mt-2">Match No.: {info.game_no}</p>}
            {hm(m.finished_at && m.started_at ? new Date(m.finished_at) - new Date(m.started_at) : box.duration) && <p>Match Duration: {hm(m.finished_at && m.started_at ? new Date(m.finished_at) - new Date(m.started_at) : box.duration)}</p>}
            <p>Best of {feed.session.best_of} · {box.totalRallies} rallies</p>
            <p>Report Generated: {stamp(new Date())}</p>
          </div>
        </header>
        {officials.length > 0 && <p className="mt-2 text-right text-[12px]">{officials.map(([k, v]) => <span key={k} className="ml-3"><b>{k}:</b> {String(v).toUpperCase()}</span>)}</p>}
        <div className="mt-4"><SetSportBoxScore box={box} paper /></div>
        <footer className="mt-4 flex items-center justify-between gap-4 border-t-4 pt-2" style={{ borderColor: LIME }}>
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#080d0a]"><SkorMark size={24} /></span><p className="text-[10px] leading-tight"><b>Official statistics powered by SKOR Africa</b><br />Live scores, box scores and player profiles at <b>skor.africa</b></p></div>
          <div className="flex items-center gap-2 text-right text-[9px] leading-tight text-black/70"><span>Scan for the live match page<br />{url.replace("https://", "")}</span>{qr && <img src={qr} alt="QR code to the match page" className="h-14 w-14" />}</div>
        </footer>
      </div>
    </div>
  );
}
