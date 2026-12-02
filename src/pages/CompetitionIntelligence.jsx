import React, { useMemo } from "react";
import { oneRowPerTeam } from "@/lib/standingsRows";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { ArrowLeft, Shield, Sparkles, Target, Trophy, Zap } from "lucide-react";

const AC = "#BFFE00";
const PANEL = "#141A21";
const BORDER = "rgba(255,255,255,.08)";
const MUTED = "rgba(255,255,255,.48)";
const COMPLETE = new Set(["completed", "ended", "finished", "ft", "full time"]);

const status = (value) => String(value || "").trim().toLowerCase();
const when = (m) => new Date(`${m.match_date || "1970-01-01"}T${m.match_time || "00:00:00"}`).getTime();

function resultFor(match, teamId) {
  const home = match.home_team_id === teamId;
  const gf = Number(home ? match.home_score : match.away_score) || 0;
  const ga = Number(home ? match.away_score : match.home_score) || 0;
  return gf > ga ? "W" : gf < ga ? "L" : "D";
}

function HeaderCard({ icon: Icon, label, value, note }) {
  return <div className="ci-kpi"><Icon size={18} /><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function Table({ columns, rows, empty = "No data yet" }) {
  if (!rows.length) return <div className="ci-empty">{empty}</div>;
  return <div className="ci-table"><div className="ci-tr ci-head">{columns.map((c) => <span key={c.key}>{c.label}</span>)}</div>{rows.map((row, i) => <div className="ci-tr" key={row.id || row.team_id || row.player_id || i}>{columns.map((c) => <span key={c.key} className={c.className || ""}>{c.render ? c.render(row, i) : row[c.key]}</span>)}</div>)}</div>;
}

export default function CompetitionIntelligence() {
  const [params] = useSearchParams();
  const tournamentId = params.get("tournament") || params.get("id");

  const { data: tournament } = useQuery({ queryKey: ["ci-tournament", tournamentId], enabled: !!tournamentId, queryFn: () => skor.entities.Tournament.get(tournamentId) });
  const { data: standings = [] } = useQuery({ queryKey: ["ci-standings", tournamentId], enabled: !!tournamentId, queryFn: () => skor.entities.Standing.filter({ tournament_id: tournamentId }, "-points", 300).then(oneRowPerTeam) });
  const { data: matches = [] } = useQuery({ queryKey: ["ci-matches", tournamentId], enabled: !!tournamentId, queryFn: () => skor.entities.Match.filter({ tournament_id: tournamentId }, "match_date", 1000) });
  const { data: players = [] } = useQuery({ queryKey: ["ci-players", tournamentId], enabled: !!tournamentId, queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }, "-goals", 500) });
  const { data: events = [] } = useQuery({ queryKey: ["ci-events", tournamentId], enabled: !!tournamentId, queryFn: () => skor.entities.MatchEvent.filter({ tournament_id: tournamentId }, "", 10000) });

  const completed = useMemo(() => matches.filter((m) => COMPLETE.has(status(m.status))), [matches]);
  const scheduled = useMemo(() => matches.filter((m) => !COMPLETE.has(status(m.status)) && status(m.status) !== "cancelled"), [matches]);

  const intelligence = useMemo(() => {
    const rows = standings.map((s) => {
      const remaining = scheduled.filter((m) => m.home_team_id === s.team_id || m.away_team_id === s.team_id).length;
      const teamMatches = completed.filter((m) => m.home_team_id === s.team_id || m.away_team_id === s.team_id).sort((a, b) => when(b) - when(a));
      const form = teamMatches.slice(0, 5).reverse().map((m) => resultFor(m, s.team_id));
      const cleanSheets = teamMatches.reduce((n, m) => {
        const home = m.home_team_id === s.team_id;
        const conceded = Number(home ? m.away_score : m.home_score) || 0;
        return n + (conceded === 0 ? 1 : 0);
      }, 0);
      return { ...s, remaining, max_points: Number(s.points || 0) + remaining * 3, form, clean_sheets: cleanSheets };
    }).sort((a, b) => Number(b.points || 0) - Number(a.points || 0) || Number(b.goal_difference || 0) - Number(a.goal_difference || 0));

    const leaderPts = Number(rows[0]?.points || 0);
    const titleRace = rows.filter((r) => r.max_points >= leaderPts).slice(0, 8);
    const attack = [...rows].sort((a, b) => Number(b.goals_for || 0) - Number(a.goals_for || 0)).slice(0, 8);
    const defence = [...rows].sort((a, b) => Number(a.goals_against || 0) - Number(b.goals_against || 0) || Number(b.points || 0) - Number(a.points || 0)).slice(0, 8);
    const clean = [...rows].sort((a, b) => b.clean_sheets - a.clean_sheets || Number(b.points || 0) - Number(a.points || 0)).slice(0, 8);

    const cards = {};
    events.forEach((e) => {
      if (!e.team_id) return;
      cards[e.team_id] ||= { yellow: 0, red: 0 };
      if (e.event_type === "yellow_card") cards[e.team_id].yellow++;
      if (e.event_type === "red_card") cards[e.team_id].red++;
    });
    const fair = rows.map((r) => ({ ...r, yellow: cards[r.team_id]?.yellow || 0, red: cards[r.team_id]?.red || 0, discipline_points: (cards[r.team_id]?.yellow || 0) + (cards[r.team_id]?.red || 0) * 3 })).sort((a, b) => a.discipline_points - b.discipline_points || b.points - a.points).slice(0, 8);
    const goldenBoot = [...players].filter((p) => Number(p.goals || 0) > 0).sort((a, b) => Number(b.goals || 0) - Number(a.goals || 0) || Number(b.assists || 0) - Number(a.assists || 0)).slice(0, 15);
    return { rows, titleRace, attack, defence, clean, fair, goldenBoot };
  }, [standings, completed, scheduled, events, players]);

  if (!tournamentId) return <Navigate to="/discover" replace />;

  const maxGoals = intelligence.attack[0]?.goals_for || 0;
  const bestDefence = intelligence.defence[0]?.goals_against ?? 0;
  const topScorer = intelligence.goldenBoot[0];

  return <div className="ci-page">
    <style>{`
      .ci-page{min-height:100vh;background:#090D12;color:#fff;padding:28px 16px 80px}.ci-wrap{max-width:1160px;margin:auto}.ci-back{display:inline-flex;align-items:center;gap:6px;color:${MUTED};font-size:12px;text-decoration:none;margin-bottom:22px}.ci-hero{background:radial-gradient(circle at 85% 0,rgba(191,254,0,.13),transparent 30%),linear-gradient(145deg,#151b22,#0e1319);border:1px solid ${BORDER};border-radius:26px;padding:28px;position:relative;overflow:hidden}.ci-eyebrow{font-size:9px;color:${AC};font-weight:900;letter-spacing:.16em;text-transform:uppercase}.ci-hero h1{font-family:"Bebas Neue",Impact,sans-serif;font-size:clamp(44px,7vw,78px);line-height:.9;margin:8px 0}.ci-hero p{color:${MUTED};max-width:700px;font-size:13px;line-height:1.6}.ci-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:18px}.ci-btn{display:inline-flex;align-items:center;gap:7px;padding:10px 15px;border-radius:999px;border:1px solid ${BORDER};text-decoration:none;font-size:10px;font-weight:900;letter-spacing:.07em}.ci-btn.primary{background:${AC};color:#071006;border-color:${AC}}.ci-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0 28px}.ci-kpi{background:${PANEL};border:1px solid ${BORDER};border-radius:17px;padding:14px}.ci-kpi svg{color:${AC}}.ci-kpi span{display:block;color:${MUTED};font-size:8px;font-weight:900;letter-spacing:.1em;margin-top:10px}.ci-kpi strong{display:block;font-family:"Bebas Neue",Impact,sans-serif;font-size:28px;color:#fff;margin-top:2px}.ci-kpi small{display:block;color:${MUTED};font-size:8px;margin-top:2px}.ci-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.ci-card{background:${PANEL};border:1px solid ${BORDER};border-radius:20px;padding:18px;overflow:hidden}.ci-card.full{grid-column:1/-1}.ci-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}.ci-title h2{font-family:"Bebas Neue",Impact,sans-serif;font-size:25px;letter-spacing:.04em;margin:0}.ci-title span{font-size:8px;color:${AC};font-weight:900;letter-spacing:.1em}.ci-table{width:100%;overflow-x:auto}.ci-tr{display:grid;grid-template-columns:34px minmax(120px,1fr) repeat(4,minmax(48px,auto));align-items:center;gap:8px;padding:9px 0;border-top:1px solid rgba(255,255,255,.055);font-size:10px;min-width:480px}.ci-tr.ci-head{border-top:0;color:${MUTED};font-size:7px;font-weight:900;letter-spacing:.08em}.ci-tr .strong{font-weight:800}.ci-tr .accent{font-family:"Bebas Neue",Impact,sans-serif;color:${AC};font-size:18px}.ci-form{display:flex;gap:3px}.ci-form i{font-style:normal;width:18px;height:18px;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:7px;font-weight:900}.ci-form .W{background:rgba(76,175,80,.16);color:#75d47a}.ci-form .D{background:rgba(255,193,7,.14);color:#f2c84b}.ci-form .L{background:rgba(244,67,54,.14);color:#ff766d}.ci-empty{padding:24px;text-align:center;color:${MUTED};font-size:11px}.ci-two-col{display:grid;grid-template-columns:1fr 1fr;gap:14px}.ci-note{margin-top:20px;padding:14px;border:1px solid rgba(191,254,0,.14);background:rgba(191,254,0,.04);border-radius:15px;color:${MUTED};font-size:10px;line-height:1.6}.ci-note b{color:${AC}}@media(max-width:760px){.ci-kpis{grid-template-columns:1fr 1fr}.ci-grid,.ci-two-col{grid-template-columns:1fr}.ci-card.full{grid-column:auto}.ci-hero{padding:22px}.ci-page{padding-left:12px;padding-right:12px}}
    `}</style>
    <div className="ci-wrap">
      <Link to={`/tournament?id=${tournamentId}`} className="ci-back"><ArrowLeft size={14} /> Back to competition</Link>
      <div className="ci-hero"><p className="ci-eyebrow">Competition Intelligence</p><h1>{tournament?.name || "Football Intelligence"}</h1><p>Live competition intelligence calculated from SKOR match results, standings, player statistics and disciplinary events. Every panel updates as the tournament data changes.</p><div className="ci-actions"><Link to={`/tournament?id=${tournamentId}`} className="ci-btn primary">OPEN COMPETITION</Link><Link to={`/graphics?tournament=${tournamentId}`} className="ci-btn"><Sparkles size={13} /> GENERATE GRAPHICS</Link><Link to={`/settings?id=${tournamentId}`} className="ci-btn">MANAGE DATA</Link></div></div>
      <div className="ci-kpis"><HeaderCard icon={Trophy} label="TITLE RACE" value={intelligence.titleRace.length} note="teams mathematically alive" /><HeaderCard icon={Target} label="BEST ATTACK" value={maxGoals} note="goals scored" /><HeaderCard icon={Shield} label="BEST DEFENCE" value={bestDefence} note="goals conceded" /><HeaderCard icon={Zap} label="GOLDEN BOOT" value={topScorer?.goals || 0} note={topScorer?.display_name || "No scorer yet"} /></div>
      <div className="ci-grid">
        <div className="ci-card full"><div className="ci-title"><h2>TITLE RACE</h2><span>MAXIMUM POSSIBLE POINTS</span></div><Table columns={[{key:"pos",label:"POS",render:(_,i)=>i+1},{key:"team_name",label:"TEAM",className:"strong"},{key:"points",label:"PTS",className:"accent"},{key:"remaining",label:"LEFT"},{key:"max_points",label:"MAX",className:"accent"},{key:"form",label:"FORM",render:(r)=><span className="ci-form">{r.form.map((x,i)=><i key={i} className={x}>{x}</i>)}</span>}]} rows={intelligence.titleRace} /></div>
        <div className="ci-card"><div className="ci-title"><h2>BEST ATTACK</h2><span>GOALS FOR</span></div><Table columns={[{key:"pos",label:"#",render:(_,i)=>i+1},{key:"team_name",label:"TEAM",className:"strong"},{key:"goals_for",label:"GF",className:"accent"},{key:"played",label:"P"}]} rows={intelligence.attack} /></div>
        <div className="ci-card"><div className="ci-title"><h2>BEST DEFENCE</h2><span>GOALS AGAINST</span></div><Table columns={[{key:"pos",label:"#",render:(_,i)=>i+1},{key:"team_name",label:"TEAM",className:"strong"},{key:"goals_against",label:"GA",className:"accent"},{key:"played",label:"P"}]} rows={intelligence.defence} /></div>
        <div className="ci-card"><div className="ci-title"><h2>CLEAN SHEETS</h2><span>DEFENSIVE CONTROL</span></div><Table columns={[{key:"pos",label:"#",render:(_,i)=>i+1},{key:"team_name",label:"TEAM",className:"strong"},{key:"clean_sheets",label:"CS",className:"accent"},{key:"played",label:"P"}]} rows={intelligence.clean} /></div>
        <div className="ci-card"><div className="ci-title"><h2>FAIR PLAY</h2><span>LOWEST SCORE WINS</span></div><Table columns={[{key:"pos",label:"#",render:(_,i)=>i+1},{key:"team_name",label:"TEAM",className:"strong"},{key:"yellow",label:"YC"},{key:"red",label:"RC"},{key:"discipline_points",label:"FP",className:"accent"}]} rows={intelligence.fair} /></div>
        <div className="ci-card full"><div className="ci-title"><h2>GOLDEN BOOT</h2><span>GOALS → ASSISTS TIEBREAK</span></div><Table columns={[{key:"pos",label:"#",render:(_,i)=>i+1},{key:"display_name",label:"PLAYER",className:"strong",render:(r)=><Link to={r.profile_id?`/player?id=${r.profile_id}`:`/players`} style={{color:"inherit"}}>{r.display_name}</Link>},{key:"goals",label:"GOALS",className:"accent"},{key:"assists",label:"AST"},{key:"appearances",label:"APP"}]} rows={intelligence.goldenBoot} /><div className="ci-note"><b>Connected layer:</b> Golden Boot data comes directly from tournament player stats. Player links use permanent profiles when available, while graphics can be generated from the same tournament scope.</div></div>
      </div>
    </div>
  </div>;
}
