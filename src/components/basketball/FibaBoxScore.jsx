import React from "react";
import { fmtMinutes, pct } from "@/lib/basketballBox";

// FIBA-style box score tables. `paper` = black on white (report sheet); otherwise follows the site theme.

const ma = (m, a) => `${m}/${a}`;
const p1 = (m, a) => pct(m, a).toFixed(1);
const signed = (n) => (n > 0 ? `+${n}` : String(n));

export const shortName = (name = "") => {
  const w = String(name).replace(/\b(university|college|polytechnic|of|the)\b/gi, " ").trim().split(/\s+/).filter(Boolean);
  const base = String(name).trim().split(/\s+/).filter(Boolean);
  const pick = w.length > 1 ? w : base.length > 1 ? base : [w[0] || name];
  if (pick.length === 1) { const one = String(pick[0]); return (one.length <= 6 ? one : one.slice(0, 3)).toUpperCase() || "TEAM"; }
  return pick.map((x) => x[0]).join("").toUpperCase().slice(0, 4) || "TEAM";
};

function TeamTable({ team, paper, shot }) {
  const t = team.totals;
  const b = paper ? "border border-black" : "border-b border-border/40";
  const th = `px-1 py-0.5 text-center font-black ${paper ? "border border-black" : "border-b border-border/60 text-muted-foreground"}`;
  const td = `px-1 py-0.5 text-center tabular-nums ${b}`;
  const tdl = `px-1.5 py-0.5 text-left ${b}`;
  const head = (label, span = 1, rows = 1) => <th className={th} colSpan={span} rowSpan={rows}>{label}</th>;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className={`w-full min-w-[960px] border-collapse text-[11px] leading-tight ${paper ? "text-black" : ""}`}>
        <thead>
          <tr>
            {head("No", 1, 2)}<th className={th.replace("text-center", "text-left")} rowSpan={2}>Name</th>{head("Min", 1, 2)}
            {head("Field Goals", 2)}{head(shot?.head2 || "2 Points", 2)}{head(shot?.head3 || "3 Points", 2)}{head("Free Throws", 2)}{head("Rebounds", 3)}
            {head("AS", 1, 2)}{head("TO", 1, 2)}{head("ST", 1, 2)}{head("BS", 1, 2)}{head("Fouls", 2)}{head("+/-", 1, 2)}{head("EF", 1, 2)}{head("PTS", 1, 2)}
          </tr>
          <tr>{["M/A", "%", "M/A", "%", "M/A", "%", "M/A", "%", "OR", "DR", "TOT", "PF", "FD"].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {team.rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>{r.starter ? "*" : ""}{r.shirt ?? ""}</td>
              <td className={`${tdl} whitespace-nowrap uppercase`}>{r.name}{r.captain ? " (C)" : ""}{r.pf >= 5 ? " (FO)" : ""}</td>
              {r.dnp ? <><td className={td}>DNP</td><td className={td} colSpan={20} /></> : (
                <>
                  <td className={td}>{fmtMinutes(r.sec)}</td>
                  <td className={td}>{ma(r.fgm, r.fga)}</td><td className={td}>{p1(r.fgm, r.fga)}</td>
                  <td className={td}>{ma(r.p2m, r.p2a)}</td><td className={td}>{p1(r.p2m, r.p2a)}</td>
                  <td className={td}>{ma(r.p3m, r.p3a)}</td><td className={td}>{p1(r.p3m, r.p3a)}</td>
                  <td className={td}>{ma(r.ftm, r.fta)}</td><td className={td}>{p1(r.ftm, r.fta)}</td>
                  <td className={td}>{r.oreb}</td><td className={td}>{r.dreb}</td><td className={td}>{r.reb}</td>
                  <td className={td}>{r.ast}</td><td className={td}>{r.tov}</td><td className={td}>{r.stl}</td><td className={td}>{r.blk}</td>
                  <td className={td}>{r.pf}</td><td className={td}>{r.fd}</td><td className={td}>{signed(r.pm)}</td><td className={td}>{r.eff}</td>
                  <td className={`${td} font-bold`}>{r.pts}</td>
                </>
              )}
            </tr>
          ))}
          <tr>
            <td className={tdl} colSpan={2}>Team/Coach</td><td className={td} colSpan={9} />
            <td className={td}>{team.adv.treb_off}</td><td className={td}>{team.adv.treb_def}</td><td className={td}>{t.team_reb}</td>
            <td className={td} /><td className={td}>{t.team_tov}</td><td className={td} /><td className={td} />
            <td className={td}>{t.coach_pf}</td><td className={td} colSpan={4} />
          </tr>
          <tr className="font-bold">
            <td className={tdl} colSpan={2}>Totals</td><td className={td}>{fmtMinutes(t.sec)}</td>
            <td className={td}>{ma(t.fgm, t.fga)}</td><td className={td}>{p1(t.fgm, t.fga)}</td>
            <td className={td}>{ma(t.p2m, t.p2a)}</td><td className={td}>{p1(t.p2m, t.p2a)}</td>
            <td className={td}>{ma(t.p3m, t.p3a)}</td><td className={td}>{p1(t.p3m, t.p3a)}</td>
            <td className={td}>{ma(t.ftm, t.fta)}</td><td className={td}>{p1(t.ftm, t.fta)}</td>
            <td className={td}>{t.oreb}</td><td className={td}>{t.dreb}</td><td className={td}>{t.reb}</td>
            <td className={td}>{t.ast}</td><td className={td}>{t.tov}</td><td className={td}>{t.stl}</td><td className={td}>{t.blk}</td>
            <td className={td}>{t.pf + t.coach_pf}</td><td className={td}>{t.fd}</td><td className={td}>{signed(t.pm)}</td><td className={td}>{t.eff}</td><td className={td}>{t.pts}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Cumulative score at every 5 minutes, boxed per quarter (as on the FIBA sheet). */
export function ScoringIntervals({ box, short, paper }) {
  if (!box.intervals.length) return null;
  const groups = [];
  for (const i of box.intervals) { const g = groups.find((x) => x.period === i.period); if (g) g.items.push(i); else groups.push({ period: i.period, label: i.label.split(" ")[0], items: [i] }); }
  const cell = `h-6 min-w-9 px-1.5 text-center tabular-nums ${paper ? "border-2 border-black" : "border border-border/60"}`;
  return (
    <div className="min-w-0 overflow-x-auto">
      <div className="flex items-center gap-4 text-[12px]">
        <p className="shrink-0 font-black">Scoring by 5 minute intervals</p>
        <div className="flex flex-col gap-1 pt-4"><span className="h-6 font-semibold leading-6">{short.home}</span><span className="h-6 font-semibold leading-6">{short.away}</span></div>
        {groups.map((g) => (
          <div key={g.period} className="shrink-0">
            <p className="h-4 text-center text-[11px] font-black leading-4">{g.label}</p>
            {["home", "away"].map((s) => <div key={s} className="mt-1 flex">{g.items.map((i) => <span key={i.label} className={cell} style={{ lineHeight: "20px" }}>{i[s]}</span>)}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TeamComparison({ box, short, paper }) {
  const h = box.teams.home, a = box.teams.away;
  const td = `px-2 py-0.5 tabular-nums ${paper ? "border border-black" : "border-b border-border/40"}`;
  const paint = (t) => `${t.adv.paint.pts} (${t.adv.paint.m}/${t.adv.paint.a}) ${p1(t.adv.paint.m, t.adv.paint.a)}`;
  const f = box.flow;
  const lead = (s) => (f.biggestLead[s].n ? `${f.biggestLead[s].n} (${f.biggestLead[s].at})` : "0");
  const run = (s) => (f.biggestRun[s].n ? `${f.biggestRun[s].n} (${f.biggestRun[s].at})` : "0");
  const left = [["Points from Turnovers", h.adv.fromTo, a.adv.fromTo], ["Points in the Paint", paint(h), paint(a)], ["Second Chance Points", h.adv.second, a.adv.second], ["Fast Break Points", h.adv.fast, a.adv.fast], ["Fast Break Points from Turnovers", h.adv.fastFromTo, a.adv.fastFromTo], ["Bench Points", h.adv.bench, a.adv.bench]];
  const right = [["Biggest Lead", lead("home"), lead("away")], ["Biggest Scoring Run", run("home"), run("away")], ["Points per Possession", h.totals.ppp.toFixed(2), a.totals.ppp.toFixed(2)], ["Lead Changes", f.leadChanges], ["Times Tied", f.timesTied], ["Time with Lead", fmtMinutes(f.timeWithLead.home), fmtMinutes(f.timeWithLead.away)]];
  const tbl = (rows) => (
    <table className="w-full border-collapse text-[11px]">
      <thead><tr><th className={td} /><th className={`${td} font-black`}>{short.home}</th><th className={`${td} font-black`}>{short.away}</th></tr></thead>
      <tbody>{rows.map(([k, x, y]) => <tr key={k}><td className={`${td} text-center`}>{k}</td>{y === undefined ? <td className={`${td} text-center`} colSpan={2}>{x}</td> : <><td className={`${td} text-center`}>{x}</td><td className={`${td} text-center`}>{y}</td></>}</tr>)}</tbody>
    </table>
  );
  return <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">{tbl(left)}{tbl(right)}</div>;
}

const LEGEND = [["No", "Playing Number"], ["Min", "Minutes Played"], ["M/A", "Made/Attempts"], ["%", "Shooting Percentage"], ["OR", "Offensive Rebounds"], ["DR", "Defensive Rebounds"], ["TOT", "Total Rebounds"], ["AS", "Assists"], ["TO", "Turnovers"], ["ST", "Steals"], ["BS", "Blocked Shots"], ["PF", "Personal Fouls"], ["FD", "Fouls Drawn"], ["+/-", "Plus / Minus"], ["EF", "Efficiency"], ["PTS", "Points"], ["*", "Game Starters"], ["(C)", "Captain"], ["DNP", "Did Not Play"], ["FO", "Fouled Out"]];
export function Legend({ paper }) {
  return (
    <div className={`border-t-2 pt-1 text-[10px] ${paper ? "border-black text-black" : "border-border text-muted-foreground"}`}>
      <p className="font-semibold">Legend</p>
      <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-5 print:grid-cols-5">{LEGEND.map(([k, v]) => <p key={k}><b className="inline-block w-8">{k}</b>{v}</p>)}</div>
    </div>
  );
}

function StaffLine({ team, paper }) {
  const st = team.staff || {};
  if (!st.coach && !st.assistants) return null;
  return (
    <div className={`text-right text-[11px] ${paper ? "text-black" : "text-muted-foreground"}`}>
      {st.coach && <p><b>Coach:</b> {String(st.coach).toUpperCase()}</p>}
      <p><b>Assistant Coach(es):</b> {String(st.assistants || "").toUpperCase()}</p>
    </div>
  );
}

/** Full FIBA box score: 5-minute scoring, both teams with staff, team comparison and legend. */
export default function FibaBoxScore({ box, paper = false }) {
  if (!box) return null;
  const short = { home: shortName(box.teams.home.name), away: shortName(box.teams.away.name) };
  const h2 = `text-sm font-black uppercase ${paper ? "text-black" : ""}`;
  return (
    <div className={`space-y-3 ${paper ? "text-black" : "text-foreground"}`}>
      <ScoringIntervals box={box} short={short} paper={paper} />
      {["home", "away"].map((s) => (
        <div key={s}>
          <div className="mb-1 flex flex-wrap items-end justify-between gap-2"><h3 className={h2}>{box.teams[s].name} ({short[s]})</h3><StaffLine team={box.teams[s]} paper={paper} /></div>
          <TeamTable team={box.teams[s]} paper={paper} shot={box.shot} />
        </div>
      ))}
      <TeamComparison box={box} short={short} paper={paper} />
      <Legend paper={paper} />
    </div>
  );
}
