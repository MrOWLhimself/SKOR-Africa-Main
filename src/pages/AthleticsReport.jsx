import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { skor } from "@/api/skorClient";
import SkorMark from "@/components/brand/SkorMark";

const LIME = "#BFFE00";
const fmtDate = (d) => { if (!d) return ""; const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }); };
const wind = (w) => (w == null ? "" : `${w > 0 ? "+" : ""}${Number(w).toFixed(1)}`);

/** SKOR Africa branded athletics start lists and results. /athletics/report?id=TOURNAMENT&mode=results|startlist[&event=ID] */
export default function AthleticsReport() {
  const q = new URLSearchParams(window.location.search);
  const id = q.get("id"); const onlyEvent = q.get("event");
  const [mode, setMode] = useState(q.get("mode") === "startlist" ? "startlist" : "results");
  const { data, isLoading } = useQuery({
    queryKey: ["athletics-report", id], enabled: !!id, refetchInterval: 30000,
    queryFn: async () => {
      const [tournaments, events, rounds, entries, points] = await Promise.all([
        skor.entities.Tournament.filter({ id }), skor.entities.AthleticsEvent.filter({ tournament_id: id }, "sort_order", 300),
        skor.entities.AthleticsRound.filter({ tournament_id: id }, "round_number", 600), skor.entities.AthleticsEntry.filter({ tournament_id: id }, "position", 5000),
        skor.entities.ChampionshipPointsLog.filter({ tournament_id: id }, "position", 3000),
      ]);
      return { tournament: tournaments[0], events, rounds, entries, points };
    },
  });
  const url = `https://skor.africa/athletics?id=${encodeURIComponent(id || "")}`;
  const [qr, setQr] = useState(null);
  useEffect(() => { let on = true; import("qrcode").then((Q) => Q.toDataURL(url, { margin: 0, width: 160 })).then((u) => on && setQr(u)).catch(() => {}); return () => { on = false; }; }, [url]);
  const medals = useMemo(() => {
    const t = {};
    for (const p of data?.points || []) {
      const k = p.team_id || p.team_name || "—"; t[k] = t[k] || { team: p.team_name || "Unattached", gold: 0, silver: 0, bronze: 0, points: 0 };
      t[k].points += Number(p.points_earned || 0); if (p.position === 1) t[k].gold += 1; if (p.position === 2) t[k].silver += 1; if (p.position === 3) t[k].bronze += 1;
    }
    return Object.values(t).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || b.points - a.points);
  }, [data?.points]);
  if (!id) return <p className="p-8">Missing meet.</p>;
  if (isLoading || !data) return <p className="p-8">Loading...</p>;
  const { tournament: t, events, rounds, entries } = data;
  const evs = events.filter((e) => !onlyEvent || e.id === onlyEvent);
  const th = "border border-black px-1.5 py-0.5 text-left font-black";
  const td = "border border-black px-1.5 py-0.5";
  return (
    <div className="min-h-screen bg-white text-black">
      <style>{"@media print { @page { size: A4 portrait; margin: 8mm } nav, .no-print { display: none !important } body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } .ev { break-inside: avoid } }"}</style>
      <div className="no-print flex flex-wrap justify-end gap-2 p-4">
        {[["results", "Results"], ["startlist", "Start lists"]].map(([k, l]) => <button key={k} type="button" onClick={() => setMode(k)} className={`min-h-11 rounded-xl px-4 text-sm font-bold ${mode === k ? "bg-black text-white" : "border border-black"}`}>{l}</button>)}
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-4 text-sm font-bold text-white"><Printer className="h-4 w-4" />Print or save as PDF</button>
      </div>
      <div className="mx-auto max-w-[1000px] px-4 pb-6 print:px-0">
        <div className="h-1.5 w-full" style={{ background: LIME }} />
        <header className="grid grid-cols-[190px_1fr_180px] items-start gap-4 pt-3">
          <div className="flex flex-col gap-2"><div className="flex items-center gap-2"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#080d0a]"><SkorMark size={36} /></span><span className="leading-tight"><span className="block whitespace-nowrap text-[15px] font-black">SKÔR AFRICA</span><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-black/60">Official statistics</span></span></div>{t?.logo_url && <img src={t.logo_url} alt="" className="h-14 w-14 object-contain" />}</div>
          <div className="text-center"><h1 className="text-[22px] font-black uppercase leading-tight">{t?.name || "Athletics meet"}</h1><p className="text-[11px] font-semibold uppercase">{[t?.location_city, fmtDate(t?.start_date)].filter(Boolean).join(", ")}</p></div>
          <div className="text-right text-[11px]"><p className="text-[18px] font-black leading-tight">{mode === "results" ? "Results" : "Start lists"}</p><p className="mt-2">Generated: {new Date().toLocaleString("en-GB")}</p></div>
        </header>

        {evs.map((e) => {
          const rs = rounds.filter((r) => r.event_id === e.id).sort((a, b) => Number(a.round_number) - Number(b.round_number) || String(a.round_name).localeCompare(String(b.round_name)));
          if (!rs.length) return null;
          const field = e.result_type !== "time";
          return (
            <section key={e.id} className="ev mt-5">
              <h2 className="border-b-2 border-black pb-0.5 text-[15px] font-black uppercase">{e.event_name} <span className="text-[11px] font-semibold normal-case text-black/70">{[e.gender, e.age_group, e.scheduled_date && fmtDate(e.scheduled_date), e.scheduled_time].filter(Boolean).join(" · ")}</span></h2>
              {rs.map((r) => {
                const es = entries.filter((x) => x.round_id === r.id);
                const sorted = mode === "startlist" ? [...es].sort((a, b) => (a.lane_number ?? 99) - (b.lane_number ?? 99) || (a.bib_number ?? 0) - (b.bib_number ?? 0)) : [...es].sort((a, b) => (a.special_code ? 1 : 0) - (b.special_code ? 1 : 0) || (a.position ?? 999) - (b.position ?? 999));
                return (
                  <div key={r.id} className="mt-2">
                    <p className="text-[12px] font-bold">{r.round_name}{r.wind_reading != null && mode === "results" ? ` · wind ${wind(r.wind_reading)} m/s` : ""}{r.scheduled_time ? ` · ${r.scheduled_time}` : ""}{mode === "results" && r.status !== "completed" ? " · provisional" : ""}</p>
                    {sorted.length ? (
                      <table className="mt-1 w-full border-collapse text-[11px]">
                        <thead><tr>{mode === "results" && <th className={th}>Pos</th>}{!field && <th className={th}>Lane</th>}<th className={th}>Bib</th><th className={th}>Name</th><th className={th}>Team</th>{mode === "results" && <><th className={th}>Mark</th>{e.wind_required && <th className={th}>Wind</th>}<th className={th}>Notes</th>{r.is_final && <th className={th}>Pts</th>}</>}</tr></thead>
                        <tbody>
                          {sorted.map((x) => (
                            <tr key={x.id}>
                              {mode === "results" && <td className={`${td} font-bold`}>{x.special_code ? "" : x.position ?? ""}</td>}
                              {!field && <td className={td}>{x.lane_number ?? ""}</td>}
                              <td className={td}>{x.bib_number ?? ""}</td>
                              <td className={`${td} uppercase`}>{x.athlete_name}</td>
                              <td className={td}>{x.team_name || ""}</td>
                              {mode === "results" && <>
                                <td className={`${td} font-bold tabular-nums`}>{x.special_code || x.result_display || ""}</td>
                                {e.wind_required && <td className={`${td} tabular-nums`}>{wind(x.wind_reading)}{x.wind_reading > 2 ? " w" : ""}</td>}
                                <td className={td}>{[x.qualified_for_next ? (x.description === "q" ? "q" : "Q") : null, x.is_meet_record ? "MR" : null, x.is_personal_best ? "PB" : null].filter(Boolean).join(" ")}</td>
                                {r.is_final && <td className={td}>{x.championship_points || ""}</td>}
                              </>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : <p className="text-[11px] text-black/60">No athletes entered yet.</p>}
                  </div>
                );
              })}
            </section>
          );
        })}

        {mode === "results" && !onlyEvent && medals.length > 0 && (
          <section className="ev mt-6">
            <h2 className="border-b-2 border-black pb-0.5 text-[15px] font-black uppercase">Medal table and points</h2>
            <table className="mt-2 w-full border-collapse text-[12px]">
              <thead><tr><th className={th}>#</th><th className={th}>Team</th><th className={th}>Gold</th><th className={th}>Silver</th><th className={th}>Bronze</th><th className={th}>Total</th><th className={th}>Points</th></tr></thead>
              <tbody>{medals.map((m, i) => <tr key={m.team}><td className={td}>{i + 1}</td><td className={`${td} font-bold`}>{m.team}</td><td className={td}>{m.gold}</td><td className={td}>{m.silver}</td><td className={td}>{m.bronze}</td><td className={td}>{m.gold + m.silver + m.bronze}</td><td className={td}>{m.points}</td></tr>)}</tbody>
            </table>
          </section>
        )}
        <p className="mt-4 text-[10px] text-black/70">Q qualified by place · q qualified on time / mark · MR meet record · PB personal best · w wind above +2.0 m/s (not valid for records) · DNS did not start · DNF did not finish · DQ disqualified · NM no mark</p>
        <footer className="mt-4 flex items-center justify-between gap-4 border-t-4 pt-2" style={{ borderColor: LIME }}>
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#080d0a]"><SkorMark size={24} /></span><p className="text-[10px] leading-tight"><b>Official statistics powered by SKOR Africa</b><br />Live results and athlete profiles at <b>skor.africa</b></p></div>
          <div className="flex items-center gap-2 text-right text-[9px] text-black/70"><span>Scan for live results</span>{qr && <img src={qr} alt="QR code to live results" className="h-14 w-14" />}</div>
        </footer>
      </div>
    </div>
  );
}
