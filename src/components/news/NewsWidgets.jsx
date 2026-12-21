import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import FanMotmVote from "@/components/matchday/FanMotmVote";
import { fmtDate } from "@/lib/newsroom";
import { ScoreChartWidget } from "./ScoreChart";
import { NEWS, rpc, matchHref, kickoffText, displayName } from "@/lib/news";

// Shortcodes an editor (or the report generator) can drop into a story:
// [match-card id=…] [lineups id=…] [timeline id=…] [team-stats id=…] [standings id=…|competition=…]
// [top-scorers competition=…] [player-card id=…] [form-guide id=…] [bracket id=…] [potm id=…]
// [team-of-week competition=… from=YYYY-MM-DD to=YYYY-MM-DD]
// [score-chart …] two-team bar chart per period, see ScoreChart.jsx
// Every widget hides itself when its data is missing, and ends with a link to the full page on SKOR.
export const SHORTCODE_RE = /\[(match-card|lineups|timeline|team-stats|standings|top-scorers|player-card|form-guide|bracket|potm|team-of-week|score-chart)((?:\s+[a-z_]+=(?:"[^"]*"|[^\s\]]+))*)\s*\]/gi;
export function parseAttrs(s = "") {
  const out = {};
  for (const m of String(s).matchAll(/([a-z_]+)=(?:"([^"]*)"|([^\s\]]+))/gi)) out[m[1].toLowerCase()] = m[2] ?? m[3];
  return out;
}

export const useMatchBundle = (id) => useQuery({ queryKey: ["news-match-bundle", id], enabled: !!id, staleTime: 60000, queryFn: () => rpc("news_match_bundle", { p_match_id: id }) });

const Foot = ({ to, label = "View on SKOR", widget }) => <div className="sn-w-foot"><Link to={to} onClick={() => trackCustomEvent("news_widget_click", { widget, to })}>{label} →</Link></div>;
export const Crest = ({ src, name, size = 48 }) => src ? <img className="sn-crest" src={src} alt="" width={size} height={size} loading="lazy" style={{ width: size, height: size }} /> : <span className="sn-crest is-blank" style={{ width: size, height: size }} aria-hidden="true">{String(name || "?").trim()[0]}</span>;
const W = ({ title, children, footTo, footLabel, widget, className = "" }) => <section className={`sn-w ${className}`} data-widget={widget}>{title && <h3 className="sn-w-title">{title}</h3>}{children}{footTo && <Foot to={footTo} label={footLabel} widget={widget} />}</section>;
// Player names link to the SKOR profile when the player has one (href comes from the database).
export const PName = ({ href, children, className }) => href ? <Link to={href} className={`sn-plink ${className || ""}`} onClick={() => trackCustomEvent("news_widget_click", { widget: "player", to: href })}>{children}</Link> : <span className={className}>{children}</span>;
const mHref = (b, tab) => `${matchHref(b.match)}${tab ? `?tab=${tab}` : ""}`;
const done = (m) => /complet|finish|ft|full/i.test(m?.status || "");
const live = (m) => /live|progress|half|extra|penalt/i.test(m?.status || "");
const goalTypes = ["goal", "penalty_goal", "own_goal"];

export function MatchCardWidget({ id, compact = false }) {
  const { data: b } = useMatchBundle(id);
  if (!b?.match?.home || !b?.match?.away) return null;
  const m = b.match;
  const showScore = done(m) || live(m);
  const goals = (side) => (b.events || []).filter((e) => goalTypes.includes(e.type) && ((e.type === "own_goal") !== (e.team_id === (side === "home" ? m.home_id : m.away_id)))).map((e) => `${e.player || "Goal"}${e.minute != null ? ` ${e.minute}′` : ""}${e.type === "penalty_goal" ? " (pen)" : e.type === "own_goal" ? " (og)" : ""}`);
  const venue = m.venue && !/^\d+\s*-?\s*a[\s-]?side$/i.test(m.venue) ? m.venue : null;
  return <W widget="match-card" footTo={mHref(b)} footLabel="Full match centre on SKOR">
    <div className="sn-mc">
      <div className="sn-mc-team"><Crest src={m.home_logo} name={m.home} /><span>{m.home}</span></div>
      <div><div className="sn-mc-status">{live(m) ? (m.minute ? `${m.minute}′` : "LIVE") : done(m) ? "FT" : kickoffText(m)}</div><div className="sn-mc-score">{showScore ? `${m.home_score ?? 0}–${m.away_score ?? 0}` : "vs"}</div>{m.home_pens != null && m.away_pens != null && <div className="sn-mc-status" style={{ color: "var(--soft)" }}>{m.home_pens}–{m.away_pens} pens</div>}</div>
      <div className="sn-mc-team"><Crest src={m.away_logo} name={m.away} /><span>{m.away}</span></div>
    </div>
    {!compact && showScore && (goals("home").length > 0 || goals("away").length > 0) && <div className="sn-mc-scorers"><div>{goals("home").join(", ")}</div><div>{goals("away").join(", ")}</div></div>}
    <p className="sn-mc-meta">{[b.competition?.name, m.round, venue, m.date && fmtDate(m.date, { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ")}</p>
  </W>;
}

export function LineupsWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  const lu = b?.lineups || [];
  if (!lu.length) return null;
  const side = (tid, name) => { const list = lu.filter((p) => p.team_id === tid); return list.length ? <div><h4>{name}</h4><ul>{list.filter((p) => p.starting).map((p) => <li key={`${tid}${p.name}${p.number}`}><span className="no">{p.number ?? ""}</span><span><PName href={p.href}>{p.name}</PName>{p.captain ? " (c)" : ""}{p.out != null ? ` ↓${p.out}′` : ""}</span>{p.rating != null && <span className="rt">{Number(p.rating).toFixed(1)}</span>}</li>)}</ul>
    {list.some((p) => !p.starting && p.in != null) && <><h4 style={{ marginTop: 10, color: "var(--mute)" }}>Came on</h4><ul>{list.filter((p) => !p.starting && p.in != null).map((p) => <li key={`s${tid}${p.name}`}><span className="no">{p.number ?? ""}</span><span><PName href={p.href}>{p.name}</PName> ↑{p.in}′</span>{p.rating != null && <span className="rt">{Number(p.rating).toFixed(1)}</span>}</li>)}</ul></>}</div> : null; };
  const h = side(b.match.home_id, b.match.home), a = side(b.match.away_id, b.match.away);
  if (!h && !a) return null;
  return <W widget="lineups" title="Lineups" footTo={mHref(b, "lineups")}><div className="sn-lu">{h}{a}</div></W>;
}

const EV = { goal: "Goal", penalty_goal: "Penalty", own_goal: "Own goal", yellow_card: "Yellow card", red_card: "Red card", second_yellow: "Second yellow", second_yellow_red: "Second yellow", substitution: "Substitution" };
export function TimelineWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  const ev = (b?.events || []).filter((e) => e.player || e.type === "substitution");
  if (!ev.length) return null;
  const team = (tid) => (tid === b.match.home_id ? b.match.home : tid === b.match.away_id ? b.match.away : "");
  return <W widget="timeline" title="Timeline" footTo={mHref(b, "timeline")}><ul className="sn-tl">{ev.map((e) => <li key={e.id}><span className="min">{e.minute != null ? `${e.minute}′` : "–"}</span><span><strong>{EV[e.type] || "Event"}</strong> · {e.type === "substitution" ? `${e.player || "Player"} on${e.related ? ` for ${e.related}` : ""}` : `${e.player}${e.related && goalTypes.includes(e.type) ? ` (assist ${e.related})` : ""}`}{team(e.team_id) ? <span style={{ color: "var(--mute)" }}> · {team(e.team_id)}</span> : null}</span></li>)}</ul></W>;
}

export function TeamStatsWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  const h = (b?.team_stats || []).find((s) => s.team_id === b?.match?.home_id), a = (b?.team_stats || []).find((s) => s.team_id === b?.match?.away_id);
  if (!h || !a) return null;
  const rows = [["Possession %", "possession"], ["Shots", "shots"], ["On target", "shots_on_target"], ["Corners", "corners"], ["Saves", "saves"], ["Fouls", "fouls"], ["Offsides", "offsides"], ["Yellow cards", "yellow_cards"]]
    .filter(([, k]) => h[k] != null && a[k] != null && Number(h[k]) + Number(a[k]) > 0);
  if (!rows.length) return null;
  return <W widget="team-stats" title={`${b.match.home} v ${b.match.away}: team stats`} footTo={mHref(b, "stats")}>{rows.map(([label, k]) => { const x = Number(h[k]), y = Number(a[k]), t = x + y || 1; return <div key={k} className="sn-stat"><span>{x}</span><em>{label}</em><span>{y}</span><div className="sn-bar"><i style={{ width: `${(x / t) * 100}%` }} /><b style={{ width: `${(y / t) * 100}%` }} /></div></div>; })}</W>;
}

export function StandingsTable({ rows, highlight = [], compact = false }) {
  if (!rows?.length) return null;
  return <table className="sn-table"><thead><tr><th>#</th><th>Team</th><th className="num">P</th>{!compact && <><th className="num">W</th><th className="num">D</th><th className="num">L</th></>}<th className="num">GD</th><th className="num">Pts</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.team_id || r.team_name} className={highlight.includes(r.team_id) ? "is-hi" : ""}><td>{r.rn}</td><td><span className="team">{r.logo && <img src={r.logo} alt="" loading="lazy" />}<span>{r.team_name}</span></span></td><td className="num">{r.played ?? 0}</td>{!compact && <><td className="num">{r.won ?? 0}</td><td className="num">{r.drawn ?? 0}</td><td className="num">{r.lost ?? 0}</td></>}<td className="num">{r.gd > 0 ? `+${r.gd}` : r.gd ?? 0}</td><td className="num"><strong>{r.points ?? 0}</strong></td></tr>)}</tbody></table>;
}

export const useCompetitionStrip = (cid) => useQuery({ queryKey: ["news-comp-strip", cid], enabled: !!cid, staleTime: 300000, queryFn: () => rpc("news_competition_strip", { p_competition_id: cid }) });

export function StandingsWidget({ id, competition }) {
  const { data: b } = useMatchBundle(competition ? null : id);
  const { data: strip } = useCompetitionStrip(competition);
  const rows = competition ? strip?.standings : b?.standings;
  if (!rows?.length) return null;
  const tid = competition ? strip?.tournament_id : b?.match?.tournament_id;
  return <W widget="standings" title={b?.match?.group ? `${b.match.group} table` : "Table"} footTo={tid ? `/tournament/${tid}?tab=table` : NEWS}><StandingsTable rows={rows} highlight={b ? [b.match.home_id, b.match.away_id] : []} /></W>;
}

export function ScorersList({ rows }) {
  if (!rows?.length) return null;
  return <table className="sn-table"><thead><tr><th>#</th><th>Player</th><th className="num">Goals</th></tr></thead><tbody>{rows.map((p, i) => <tr key={p.id}><td>{i + 1}</td><td><span className="team">{p.team_logo && <img src={p.team_logo} alt="" loading="lazy" />}<span><PName href={p.href}>{p.name}</PName><span style={{ color: "var(--mute)" }}> · {p.team}</span></span></span></td><td className="num"><strong>{p.goals}</strong></td></tr>)}</tbody></table>;
}

export function TopScorersWidget({ competition }) {
  const { data: strip } = useCompetitionStrip(competition);
  if (!strip?.scorers?.length) return null;
  return <W widget="top-scorers" title={`Top scorers · ${displayName(strip.tournament)}`} footTo={`/tournament/${strip.tournament_id}?tab=statistics`}><ScorersList rows={strip.scorers} /></W>;
}

export function PlayerCardWidget({ id }) {
  const { data: p } = useQuery({ queryKey: ["news-player-card", id], enabled: !!id, staleTime: 300000, queryFn: () => rpc("news_player_card", { p_tournament_player_id: id }) });
  if (!p?.name) return null;
  const trend = p.trend || [];
  return <W widget="player-card" title="Player card" footTo={p.href || undefined} footLabel="Full profile on SKOR">
    <div className="sn-pc">{p.photo ? <img src={p.photo} alt="" loading="lazy" /> : <span className="sn-avatar">{p.name[0]}</span>}<div><strong style={{ fontSize: 18 }}><PName href={p.href}>{p.name}</PName></strong><div style={{ color: "var(--mute)", fontSize: 13 }}>{[p.team, p.position, p.number != null ? `#${p.number}` : null].filter(Boolean).join(" · ")}</div>{p.avg_rating != null && <div style={{ color: "var(--lime)", fontWeight: 900, marginTop: 4 }}>SKOR Rating {Number(p.avg_rating).toFixed(1)}</div>}</div></div>
    <div className="sn-pc-stats"><div><strong>{p.appearances}</strong><span>Apps</span></div><div><strong>{p.goals}</strong><span>Goals</span></div><div><strong>{p.assists}</strong><span>Assists</span></div><div><strong>{p.motm}</strong><span>POTM</span></div></div>
    {trend.length > 1 && <><div className="sn-trend" aria-label="Last five SKOR Ratings">{trend.map((t, i) => <i key={i} title={`${t.rating} v ${t.opp}`} style={{ height: `${Math.max(8, ((Number(t.rating) - 3) / 7) * 100)}%` }} />)}</div><div style={{ fontSize: 11, color: "var(--mute)", marginTop: 4 }}>Last {trend.length} SKOR Ratings</div></>}
  </W>;
}

export function FormGuideWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  const f = b?.form;
  if (!f || (!f.home?.length && !f.away?.length)) return null;
  const row = (name, list) => <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 0" }}><strong>{name}</strong><span className="sn-form">{[...list].reverse().map((x) => <Link key={x.id} to={matchHref(x)} className={x.r} title={`${x.home} ${x.hs}–${x.aws} ${x.away}`}>{x.r}</Link>)}</span></div>;
  return <W widget="form-guide" title="Form before this match" footTo={mHref(b)}>{f.home?.length > 0 && row(b.match.home, f.home)}{f.away?.length > 0 && row(b.match.away, f.away)}</W>;
}

export function BracketWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  const list = b?.bracket || [];
  if (list.length < 2) return null;
  const rounds = [...new Set(list.map((x) => x.round || "Knockout"))];
  return <W widget="bracket" title="The road to the final" footTo={`/tournament/${b.match.tournament_id}?tab=matches`}>{rounds.map((r) => <div key={r} style={{ marginBottom: 10 }}><div className="sn-kicker" style={{ marginBottom: 4 }}>{r}</div>{list.filter((x) => (x.round || "Knockout") === r).map((x) => <Link key={x.id} to={matchHref(x)} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", borderTop: "1px solid var(--line)" }}><span>{x.home} v {x.away}</span><strong>{x.hs != null && x.aws != null && done(x) ? `${x.hs}–${x.aws}` : kickoffText({ match_time: x.t })}</strong></Link>)}</div>)}</W>;
}

// Player of the Match: the top SKOR Rating, the official pick and the fan vote (open for 48 hours after full time).
export function PotmWidget({ id }) {
  const { data: b } = useMatchBundle(id);
  if (!b?.match) return null;
  const top = b.ratings?.[0];
  if (!top && !b.match.motm && !done(b.match)) return null;
  return <section className="sn-w sn-potm" data-widget="potm">
    <h3 className="sn-w-title">Player of the Match</h3>
    {top && <div className="sn-potm-row">{top.photo ? <img src={top.photo} alt="" width="56" height="56" style={{ width: 56, height: 56, borderRadius: 14, objectFit: "cover" }} loading="lazy" /> : <span className="sn-avatar" style={{ width: 56, height: 56 }}>{top.name?.[0]}</span>}<div><strong style={{ fontSize: 18 }}><PName href={top.href}>{top.name}</PName></strong><div style={{ color: "var(--mute)", fontSize: 13 }}>{top.team} · highest SKOR Rating</div></div><span className="sn-potm-rt">{Number(top.rating).toFixed(1)}</span></div>}
    {b.match.motm && (!top || b.match.motm !== top.name) && <p style={{ marginTop: 10, color: "var(--soft)" }}>Official pick: <strong style={{ color: "var(--text)" }}>{b.match.motm}</strong></p>}
    {b.ratings?.length > 1 && <p style={{ marginTop: 8, fontSize: 13, color: "var(--mute)" }}>Next best: {b.ratings.slice(1).map((r, i) => <React.Fragment key={r.tp_id || i}>{i > 0 && " · "}<PName href={r.href}>{r.name}</PName> {Number(r.rating).toFixed(1)}</React.Fragment>)}</p>}
    <div style={{ marginTop: 12 }}><FanMotmVote matchId={id} compact /></div>
    <Foot to={`${NEWS}/how-skor-ratings-work`} label="How SKOR Ratings work" widget="potm" />
  </section>;
}

const SHAPES = { GOALKEEPER: "GK", DEFENDER: "DEF", MIDFIELDER: "MID", FORWARD: "FWD" };
export function TeamOfWeekPitch({ data }) {
  const players = data?.players || [];
  if (players.length < 3) return null;
  const rows = ["GOALKEEPER", "DEFENDER", "MIDFIELDER", "FORWARD"].map((g) => players.filter((p) => p.slot === g)).filter((r) => r.length);
  return <div className="sn-pitch" aria-label={`Team of the Week, ${data.formation}`}>{rows.map((r, i) => <div key={i} className="sn-pitch-row">{r.map((p) => { const inner = <><span className="face">{p.photo ? <img src={p.photo} alt="" loading="lazy" /> : (p.name || "?")[0]}</span><span className="nm">{p.name}</span><span className="rt">{Number(p.rating).toFixed(1)}</span></>; return p.href ? <Link key={p.tp_id} to={p.href} className="sn-pitch-p" title={`${p.name} · ${p.team} · ${SHAPES[p.slot]}`}>{inner}</Link> : <div key={p.tp_id} className="sn-pitch-p" title={`${p.name} · ${p.team} · ${SHAPES[p.slot]}`}>{inner}</div>; })}</div>)}</div>;
}
export function TeamOfWeekWidget({ competition, from, to }) {
  const { data } = useQuery({ queryKey: ["news-totw", competition, from, to], enabled: !!(competition && from && to), staleTime: 600000, queryFn: () => rpc("news_totw_build", { p_competition_id: competition, p_from: from, p_to: to }) });
  if (!data?.players?.length) return null;
  return <W widget="team-of-week" title={`Team of the Week · ${data.formation}`} footTo={`${NEWS}/how-skor-ratings-work`} footLabel="How players are picked"><TeamOfWeekPitch data={data} /><p style={{ fontSize: 12, color: "var(--mute)", marginTop: 8 }}>Average SKOR Rating from {data.matches} matches, {fmtDate(data.from, { day: "numeric", month: "short" })} to {fmtDate(data.to, { day: "numeric", month: "short" })}.</p></W>;
}

export function Widget({ name, attrs }) {
  const id = attrs.id || attrs.match;
  switch (name.toLowerCase()) {
    case "match-card": return <MatchCardWidget id={id} />;
    case "lineups": return <LineupsWidget id={id} />;
    case "timeline": return <TimelineWidget id={id} />;
    case "team-stats": return <TeamStatsWidget id={id} />;
    case "standings": return <StandingsWidget id={id} competition={attrs.competition} />;
    case "top-scorers": return <TopScorersWidget competition={attrs.competition || attrs.id} />;
    case "player-card": return <PlayerCardWidget id={id} />;
    case "form-guide": return <FormGuideWidget id={id} />;
    case "bracket": return <BracketWidget id={id} />;
    case "potm": return <PotmWidget id={id} />;
    case "team-of-week": return <TeamOfWeekWidget competition={attrs.competition} from={attrs.from} to={attrs.to} />;
    case "score-chart": return <ScoreChartWidget attrs={attrs} />;
    default: return null;
  }
}
