import React from "react";
import { fmtDur } from "@/lib/setSportBox";
import { shortName } from "@/components/basketball/FibaBoxScore";

// Box score for volleyball (FIVB-style), tennis (serve / return) and table tennis, badminton, squash.
// `paper` = black on white for the report.

export function SetTable({ box, paper }) {
  const b = paper ? "border border-black" : "border-b border-border/40";
  const td = `px-2 py-1 text-center tabular-nums ${b}`;
  const vb = box.kind === "volleyball";
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[11px]">
        <thead><tr className="font-black"><th className={`${td} text-left`}>{vb ? "Set" : box.kind === "tennis" ? "Set" : "Game"}</th><th className={td}>{shortName(box.teams.home.name)}</th><th className={td}>{shortName(box.teams.away.name)}</th><th className={td}>Duration</th>{vb && <><th className={td}>Timeouts</th><th className={td}>Substitutions</th></>}</tr></thead>
        <tbody>
          {box.sets.map((s) => (
            <tr key={s.n}>
              <td className={`${td} text-left`}>{s.label}{s.mtb ? " (match tiebreak)" : ""}{!s.done ? " · in play" : ""}</td>
              <td className={`${td} ${s.done && s.home > s.away ? "font-black" : ""}`}>{s.home}{s.tb && s.home < s.away ? <sup>{s.tb.home}</sup> : null}</td>
              <td className={`${td} ${s.done && s.away > s.home ? "font-black" : ""}`}>{s.away}{s.tb && s.away < s.home ? <sup>{s.tb.away}</sup> : null}</td>
              <td className={td}>{fmtDur(s.duration)}</td>
              {vb && <><td className={td}>{s.timeouts.home} – {s.timeouts.away}</td><td className={td}>{s.subs.home} – {s.subs.away}</td></>}
            </tr>
          ))}
          <tr className="font-black"><td className={`${td} text-left`}>Match</td><td className={td}>{box.setsWon.home}</td><td className={td}>{box.setsWon.away}</td><td className={td}>{fmtDur(box.duration)}</td>{vb && <><td className={td} /><td className={td} /></>}</tr>
        </tbody>
      </table>
    </div>
  );
}

function VolleyTeam({ team, paper }) {
  const t = team.totals;
  const b = paper ? "border border-black" : "border-b border-border/40";
  const th = `px-1 py-0.5 text-center font-black ${paper ? "border border-black" : "border-b border-border/60 text-muted-foreground"}`;
  const td = `px-1 py-0.5 text-center tabular-nums ${b}`;
  const tdl = `px-1.5 py-0.5 text-left ${b}`;
  const H = (l, span = 1, rows = 1) => <th className={th} colSpan={span} rowSpan={rows}>{l}</th>;
  const cells = (r, tot = false) => [
    tot ? t.points : r.points, r.kills, r.blocks, r.aces,
    r.kills, r.attErr, r.attBlocked, r.attAtt, `${(tot ? t.attEff : r.attEff).toFixed(1)}`,
    r.blocks, r.aces, r.srvErr, r.srvAtt,
    r.recPerfect, r.recErr, r.recAtt, `${(tot ? t.recEff : r.recEff).toFixed(1)}`,
    r.digs, r.assists,
  ];
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className={`w-full min-w-[980px] border-collapse text-[11px] leading-tight ${paper ? "text-black" : ""}`}>
        <thead>
          <tr>{H("No", 1, 2)}<th className={th.replace("text-center", "text-left")} rowSpan={2}>Name</th>{H("Sets", 1, 2)}{H("Points", 4)}{H("Attack", 5)}{H("Block", 1)}{H("Serve", 3)}{H("Reception", 4)}{H("Dig", 1)}{H("Set", 1)}</tr>
          <tr>{["Tot", "Att", "Blk", "Srv", "Kill", "Err", "Blkd", "Att", "Eff%", "Pts", "Ace", "Err", "Att", "Exc", "Err", "Att", "Eff%", "Exc", "Ast"].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {team.rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>{r.starter ? "*" : ""}{r.shirt ?? ""}</td>
              <td className={`${tdl} whitespace-nowrap uppercase`}>{r.name}{r.libero ? " (L)" : ""}{team.staff?.captain_id === r.id ? " (C)" : ""}</td>
              <td className={td}>{r.setsPlayed || ""}</td>
              {cells(r).map((v, i) => <td key={i} className={`${td} ${i === 0 ? "font-bold" : ""}`}>{v}</td>)}
            </tr>
          ))}
          <tr><td className={tdl} colSpan={3}>Opponent errors</td><td className={`${td} font-bold`}>{t.oppErrors}</td><td className={td} colSpan={18} /></tr>
          <tr className="font-bold"><td className={tdl} colSpan={3}>Team total (points won {t.total})</td>{cells(t, true).map((v, i) => <td key={i} className={td}>{v}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

export function RacketComparison({ box, paper }) {
  const T = box.tennis; if (!T) return null;
  const td = `px-2 py-1 tabular-nums ${paper ? "border border-black" : "border-b border-border/40"}`;
  const tennis = box.kind === "tennis";
  const rows = tennis ? [
    ["Aces", T.home.aces, T.away.aces], ["Double faults", T.home.dfs, T.away.dfs],
    ["1st serve in", `${T.home.firstIn}%`, `${T.away.firstIn}%`],
    ["1st serve points won", `${T.home.firstWonN}/${T.home.first} (${T.home.firstWon}%)`, `${T.away.firstWonN}/${T.away.first} (${T.away.firstWon}%)`],
    ["2nd serve points won", `${T.home.secondWonN}/${T.home.second} (${T.home.secondWon}%)`, `${T.away.secondWonN}/${T.away.second} (${T.away.secondWon}%)`],
    ["Break points won", T.home.bp, T.away.bp], ["Break points saved", T.home.bpSaved, T.away.bpSaved],
    ["Service points won", `${T.home.srvWonN}/${T.home.srvPlayed} (${T.home.srvWon}%)`, `${T.away.srvWonN}/${T.away.srvPlayed} (${T.away.srvWon}%)`],
    ["Return points won", `${T.home.rcvWonN}/${T.home.rcvPlayed} (${T.home.rcvWon}%)`, `${T.away.rcvWonN}/${T.away.rcvPlayed} (${T.away.rcvWon}%)`],
    ["Winners", T.home.winners, T.away.winners], ["Unforced errors", T.home.unforced, T.away.unforced], ["Forced errors", T.home.forced, T.away.forced],
    ["Total points won", T.home.won, T.away.won], ["Longest run of points", box.runs.home.n, box.runs.away.n],
  ] : [
    ["Total points won", T.home.won, T.away.won],
    ["Points won on serve", `${T.home.srvWonN}/${T.home.srvPlayed} (${T.home.srvWon}%)`, `${T.away.srvWonN}/${T.away.srvPlayed} (${T.away.srvWon}%)`],
    ["Points won on receive", `${T.home.rcvWonN}/${T.home.rcvPlayed} (${T.home.rcvWon}%)`, `${T.away.rcvWonN}/${T.away.rcvPlayed} (${T.away.rcvWon}%)`],
    ["Winners", T.home.winners, T.away.winners], ["Errors", T.home.errors, T.away.errors],
    ["Service aces", T.home.aces, T.away.aces], ["Service faults", T.home.dfs, T.away.dfs],
    ["Longest run of points", box.runs.home.n, box.runs.away.n],
  ];
  return (
    <table className="w-full border-collapse text-[12px]">
      <thead><tr><th className={td} /><th className={`${td} font-black`}>{box.teams.home.name}</th><th className={`${td} font-black`}>{box.teams.away.name}</th></tr></thead>
      <tbody>{rows.map(([k, x, y]) => <tr key={k}><td className={`${td} text-left`}>{k}</td><td className={`${td} text-center`}>{x}</td><td className={`${td} text-center`}>{y}</td></tr>)}</tbody>
    </table>
  );
}

function StaffLine({ team, paper }) {
  const st = team.staff || {};
  if (!st.coach && !st.assistants) return null;
  return <div className={`text-right text-[11px] ${paper ? "text-black" : "text-muted-foreground"}`}>{st.coach && <p><b>Coach:</b> {String(st.coach).toUpperCase()}</p>}{st.assistants && <p><b>Assistant coach(es):</b> {String(st.assistants).toUpperCase()}</p>}</div>;
}

const VB_LEGEND = "* starter · (L) libero · (C) captain · Points Tot = attack + block + serve points · Attack Kill/Err/Blkd/Att, Eff% = (kills − errors − blocked) ÷ attempts · Serve Ace/Err/Att · Reception Exc = perfect, Eff% = (perfect + positive − errors) ÷ attempts · Dig Exc = successful digs · Set Ast = assists";

/** Full box score for the sport. */
export default function SetSportBoxScore({ box, paper = false }) {
  if (!box) return null;
  const h3 = `text-sm font-black uppercase ${paper ? "text-black" : ""}`;
  return (
    <div className={`space-y-4 ${paper ? "text-black" : "text-foreground"}`}>
      <SetTable box={box} paper={paper} />
      {box.kind === "volleyball" ? (
        <>
          {["home", "away"].map((s) => (
            <div key={s}>
              <div className="mb-1 flex flex-wrap items-end justify-between gap-2"><h3 className={h3}>{box.teams[s].name} ({shortName(box.teams[s].name)})</h3><StaffLine team={box.teams[s]} paper={paper} /></div>
              <VolleyTeam team={box.teams[s]} paper={paper} />
            </div>
          ))}
          <div className="grid gap-2 text-[11px] sm:grid-cols-2">
            {["home", "away"].map((s) => <p key={s}><b>{box.teams[s].name}:</b> longest run {box.runs[s].n}{box.runs[s].at ? ` (${box.runs[s].at})` : ""}</p>)}
          </div>
          <p className={`border-t-2 pt-1 text-[10px] ${paper ? "border-black" : "border-border text-muted-foreground"}`}>{VB_LEGEND}</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap justify-between gap-2">{["home", "away"].map((s) => <StaffLine key={s} team={box.teams[s]} paper={paper} />)}</div>
          <RacketComparison box={box} paper={paper} />
        </>
      )}
    </div>
  );
}
