// Card "slots" for the new share card designs (cardTemplates.js). Same shape as cardBuilders slots, plus
// tpl: { kind } so Card Studio shows the design picker. render(format, choice) where choice = { design, palette, tagline }.
import { captionFor } from "@/lib/shareCardDelivery";
import { DEFAULT_TAGLINES, defaultDesign, matchStatRows, renderTemplateCard } from "@/lib/cardTemplates";
import { supabase } from "@/lib/supabase";

const SITE = "https://skor.africa";
const matchUrl = (id) => `${SITE}/matches/${encodeURIComponent(id)}`;
const niceDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

/** The competition's saved choices: default design, colours and tagline for a card type. */
export function choiceFor(kind, tpl, override = {}) {
  const t = tpl?.templates || {};
  return { design: override.design || defaultDesign(kind, t), palette: override.palette || t.palette || "skor",
    tagline: override.tagline !== undefined ? override.tagline : (t.taglines?.[kind] ?? DEFAULT_TAGLINES[kind]) };
}

const one = (m, date) => ({ home: m.home, away: m.away, home_logo: m.home_logo, away_logo: m.away_logo, home_score: m.home_score, away_score: m.away_score,
  home_pens: m.home_pens, away_pens: m.away_pens, goals: m.goals || [], round: m.round, date: m.date || date, time: m.time, venue: m.venue });

function draw(kind, data, ctx, tpl) {
  return (format, choice) => {
    const c = choiceFor(kind, tpl, choice || {});
    return renderTemplateCard(kind, c.design, data, { competition: ctx.competition, logo: tpl?.logo || ctx.logo, banner: tpl?.banner, accent: tpl?.accent,
      palette: c.palette, tagline: c.tagline, format, sponsor: ctx.sponsor, qr: ctx.qr });
  };
}

/** Full-time card for one completed match. ctx: { competition, logo, sponsor } */
export function fullTimeSlot(m, date, ctx, tpl) {
  const line = `${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}`;
  return { key: `tft-${m.id}`, kind: "result", matchId: m.id, tpl: { kind: "full_time" }, title: `Full time · ${line}`,
    caption: captionFor("result", { home: m.home, away: m.away, home_score: m.home_score, away_score: m.away_score }, ctx.competition), teamIds: [m.home_id, m.away_id],
    render: draw("full_time", one(m, date), { ...ctx, qr: matchUrl(m.id) }, tpl) };
}

/** Half-time card for a live match. */
export function halfTimeSlot(m, ctx, tpl) {
  const line = `${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}`;
  return { key: `tht-${m.id}`, kind: "result", matchId: m.id, tpl: { kind: "half_time" }, title: `Half time · ${line}`,
    caption: `HALF TIME: ${line}. ${ctx.competition}.\nFollow the second half live on SKOR.\n#SKORAfrica`, teamIds: [m.home_id, m.away_id],
    render: draw("half_time", one(m, m.date), { ...ctx, qr: matchUrl(m.id) }, tpl) };
}

/** Match day card for one upcoming fixture. */
export function matchdaySlot(m, date, ctx, tpl) {
  return { key: `tmd-${m.id}`, kind: "fixture", matchId: m.id, tpl: { kind: "matchday" }, title: `Match day · ${m.home} vs ${m.away}`,
    caption: captionFor("fixture", { home: m.home, away: m.away, date: niceDate(date), time: m.time ? String(m.time).slice(0, 5) : "" }, ctx.competition), teamIds: [m.home_id, m.away_id],
    render: draw("matchday", one(m, date), { ...ctx, qr: matchUrl(m.id) }, tpl) };
}

/** Today's results: up to 8 matches per card. */
export function resultsSlots(results, date, round, ctx, tpl) {
  return chunk(results, 8).map((part, i, all) => ({ key: `tres-${date}-${i}`, kind: "result", tpl: { kind: "results" },
    title: `Today's results · ${niceDate(date)}${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`,
    caption: captionFor("result", { date: niceDate(date) }, ctx.competition), teamIds: part.flatMap((m) => [m.home_id, m.away_id]),
    render: draw("results", { results: part, date, round }, ctx, tpl) }));
}

/* ---------- Part 2 ---------- */
/** Fixtures list: up to 8 per card. */
export function fixturesSlots(fixtures, date, round, ctx, tpl) {
  return chunk(fixtures, 8).map((part, i, all) => ({ key: `tfx-${date}-${i}`, kind: "fixtures", tpl: { kind: "fixtures" },
    title: `Fixtures · ${niceDate(date)}${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`,
    caption: captionFor("fixtures", { count: part.length, date: niceDate(date) }, ctx.competition), teamIds: part.flatMap((m) => [m.home_id, m.away_id]),
    render: draw("fixtures", { results: part, fixtures: true, date, round }, ctx, tpl) }));
}

/** League table, one card per group. rows: share pack table rows. */
export function tableSlots(rows, ctx, tpl) {
  const groups = [...new Set(rows.map((r) => r.group || ""))];
  return groups.map((g) => {
    const part = rows.filter((r) => (r.group || "") === g);
    return { key: `ttb-${g || "league"}`, kind: "table", tpl: { kind: "table" }, title: g ? `Standings · ${g}` : "League standings",
      caption: captionFor("table", { group: g, leader: part[0]?.team }, ctx.competition), teamIds: part.map((r) => r.team_id),
      render: draw("table", { rows: part, group: g }, ctx, tpl) };
  });
}

/** All groups on one card (four per card) when the competition has groups. */
export function groupTablesSlots(rows, ctx, tpl) {
  const names = [...new Set(rows.map((r) => r.group || ""))].filter(Boolean);
  if (names.length < 2) return [];
  return chunk(names, 4).map((part, i, all) => ({ key: `tgt-${i}`, kind: "table", tpl: { kind: "groups" }, title: `Group tables${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`,
    caption: `Group standings. ${ctx.competition}.\n#SKORAfrica`, teamIds: rows.filter((r) => part.includes(r.group)).map((r) => r.team_id),
    render: draw("groups", { groups: part.map((g) => ({ name: g, rows: rows.filter((r) => r.group === g) })) }, ctx, tpl) }));
}

/** Lineup for one team in one match. team: { id, name, logo }; m: match; players: lineup players. */
export function lineupSlot(m, team, opponent, players, ctx, tpl) {
  return { key: `tlu-${m.id}-${team.id}`, kind: "lineup", matchId: m.id, tpl: { kind: "lineup" }, title: `Lineup · ${team.name} vs ${opponent.name}`,
    caption: `${team.name} lineup vs ${opponent.name}. ${ctx.competition}.\nFollow the match live on SKOR.\n#SKORAfrica`, teamIds: [team.id],
    render: draw("lineup", { team: team.name, team_logo: team.logo, opponent: opponent.name, opponent_logo: opponent.logo, date: m.date, time: m.time, round: m.round, players }, { ...ctx, qr: matchUrl(m.id) }, tpl) };
}

/** Registered squad of one team. */
export function squadSlot(team, players, ctx, tpl) {
  return { key: `tsq-${team.id}`, kind: "squad", tpl: { kind: "squad" }, title: `Squad · ${team.name}`,
    caption: `${team.name} squad for ${ctx.competition}.\n#SKORAfrica`, teamIds: [team.id],
    render: draw("squad", { team: team.name, team_logo: team.logo, squad: true, players }, ctx, tpl) };
}

/** One team's matches in the competition (up to 10, upcoming first when the season is under way). */
export function scheduleSlot(team, matches, ctx, tpl) {
  const mine = matches.filter((m) => m.home_id === team.id || m.away_id === team.id);
  const upcoming = mine.filter((m) => String(m.status || "").toLowerCase() !== "completed");
  const list = (upcoming.length >= 3 ? upcoming : mine).slice(0, 10);
  return list.length ? { key: `tsc-${team.id}`, kind: "schedule", tpl: { kind: "schedule" }, title: `Schedule · ${team.name}`,
    caption: `${team.name} fixtures in ${ctx.competition}.\n#SKORAfrica`, teamIds: [team.id],
    render: draw("schedule", { team: team.name, team_logo: team.logo, matches: list }, ctx, tpl) } : null;
}

/* ---------- Part 3: player cards, goal alerts, match stats, leaders, brackets ---------- */

const cache = new Map();
const once = (key, fn) => { if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };
const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw error; return data; };
const matchPlayers = (id) => once(`mp-${id}`, () => rpc("skor_card_match_players", { p_match_id: id }));
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** Player of the match for a completed match. m: share pack result (with motm); lines: match player lines. */
export function potmSlot(m, date, lines, ctx, tpl) {
  if (!m.motm?.name) return null;
  const line = (lines || []).find((p) => p.player_id === m.motm.player_id || sameName(p.name, m.motm.name)) || {};
  const opponent = m.motm.team_id === m.home_id ? m.away : m.home, opponent_logo = m.motm.team_id === m.home_id ? m.away_logo : m.home_logo;
  const team_logo = m.motm.team_id === m.home_id ? m.home_logo : m.away_logo;
  return { key: `tpm-${m.id}`, kind: "motm", matchId: m.id, tpl: { kind: "potm" }, title: `Player of the match · ${m.motm.name}`,
    caption: captionFor("motm", { name: m.motm.name, team: m.motm.team, match: `${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}` }, ctx.competition), teamIds: [m.motm.team_id], playerIds: [m.motm.player_id],
    render: async (format, choice) => {
      const full = (await matchPlayers(m.id).catch(() => null)) || []; const p = full.find((x) => x.player_id === m.motm.player_id || sameName(x.name, m.motm.name)) || {};
      return draw("potm", { ...line, ...p, name: m.motm.name, team: m.motm.team, team_logo: p.team_logo || team_logo, photo: p.photo || line.photo || m.motm.photo, opponent, opponent_logo, round: m.round, date }, { ...ctx, qr: matchUrl(m.id) }, tpl)(format, choice);
    } };
}

/** Goal alerts: one per goal, with the score at that moment. lines/squads give the scorer's photo where SKOR has one. */
export function goalSlots(m, lines, squads, ctx, tpl, { live = false } = {}) {
  const goals = [...(m.goals || [])].sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999));
  let h = 0, a = 0;
  return goals.map((g, i) => {
    if (g.side === "home") h += 1; else a += 1;
    const score = `${h}-${a}`; const home = g.side === "home"; const raw = String(g.player || "").replace(/ \((OG|P)\)$/, "");
    const teamId = home ? m.home_id : m.away_id; const team = home ? m.home : m.away; const team_logo = home ? m.home_logo : m.away_logo;
    const og = / \(OG\)$/.test(g.player || ""); const line = (lines || []).find((p) => sameName(p.name, raw)) || (squads?.[teamId] || []).find((p) => sameName(p.name, raw)) || {};
    return { key: `tgl-${m.id}-${i}`, kind: "goal", matchId: m.id, tpl: { kind: "goal" }, title: `Goal · ${raw}${g.minute != null ? ` ${g.minute}'` : ""} · ${m.home} ${score} ${m.away}`,
      caption: `GOAL! ${raw}${og ? " (own goal)" : ""}${g.minute != null ? ` ${g.minute}'` : ""}. ${m.home} ${score} ${m.away}${live ? " (live)" : ""}. ${ctx.competition}.\n#SKORAfrica`, teamIds: [teamId],
      render: draw("goal", { name: og ? `${raw} (OG)` : raw, team, team_logo, photo: og ? null : line.photo, minute: g.minute, score, opponent: home ? m.away : m.home, round: m.round }, { ...ctx, qr: matchUrl(m.id) }, tpl) };
  });
}

/** Player match stats card for a player in a completed match (full stats loaded when the card is drawn). */
export function playerStatsSlot(m, line, ctx, tpl) {
  return { key: `tps-${m.id}-${line.player_id || line.name}`, kind: "player_match", matchId: m.id, tpl: { kind: "player_stats" }, title: `Player stats · ${line.name} vs ${line.team_id === m.home_id ? m.away : m.home}`,
    caption: `${line.name} vs ${line.team_id === m.home_id ? m.away : m.home}. ${ctx.competition}.\nFull player stats on SKOR.\n#SKORAfrica`, teamIds: [line.team_id], playerIds: [line.player_id],
    render: async (format, choice) => {
      const full = (await matchPlayers(m.id).catch(() => null)) || []; const p = full.find((x) => x.player_id === line.player_id || sameName(x.name, line.name)) || line;
      return draw("player_stats", { ...line, ...p, round: m.round }, { ...ctx, qr: matchUrl(m.id) }, tpl)(format, choice);
    } };
}

/** Milestone (hat-trick or season goals). Ladder design shows the goal leaders with this player highlighted. */
export function milestoneSlot(m, line, leaders, ctx, tpl) {
  const ms = line.milestone; if (!ms) return null;
  const hat = ms.type === "hat_trick"; const label = hat ? (ms.value >= 4 ? `${ms.value} goals in one match` : "Hat-trick") : "Goals this season";
  const rows = (leaders?.goals || []).slice(0, 5).map((r) => ({ ...r, sub: [r.team, r.appearances ? `${r.appearances} apps` : ""].filter(Boolean).join(" · "), highlight: r.player_id === line.player_id || sameName(r.name, line.name) }));
  if (!rows.some((r) => r.highlight)) rows.splice(4, 1, { name: line.name, team: line.team, team_logo: line.team_logo, photo: line.photo, value: line.season_goals, highlight: true });
  return { key: `tms-${m.id}-${line.player_id}`, kind: "milestone", matchId: m.id, tpl: { kind: "milestone" }, title: `Milestone · ${line.name} · ${hat ? label : `${ms.value} goals`}`,
    caption: hat ? `HAT-TRICK! ${line.name} scores ${ms.value}. ${ctx.competition}.\n#SKORAfrica` : `${line.name} reaches ${ms.value} goals this season in ${ctx.competition}!\n#SKORAfrica`, teamIds: [line.team_id], playerIds: [line.player_id],
    render: draw("milestone", { ...line, big: String(ms.value), label, sub: `${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}`, top: hat ? "Hat-trick" : "Top scorers", bottom: "Goals", unit: "goals", rows, round: m.round }, ctx, tpl) };
}

const LEADER_LABEL = { goals: ["Goals", "goals", "Top scorers"], assists: ["Assists", "assists", "Most assists"], motm: ["Player of the match awards", "awards", "Most POTM awards"], clean_sheets: ["Clean sheets", "clean sheets", "Most clean sheets"] };
/** Stat leader cards: the leader (Stat Leader) and the top five (Ladder) for each stat SKOR has. */
export function leaderSlots(leaders, ctx, tpl) {
  return Object.entries(LEADER_LABEL).flatMap(([k, [stat, unit, title]]) => {
    const rows = leaders?.[k] || []; if (!rows.length) return [];
    const top = rows[0]; const short = k === "motm" ? "POTM" : stat;
    return [{ key: `tld-${k}`, kind: "top_scorers", tpl: { kind: "leaders" }, title: `${title} · ${top.name} (${top.value})`,
      caption: `${title} in ${ctx.competition}: ${top.name} (${top.team}) with ${top.value}.\n#SKORAfrica`, teamIds: [...new Set(rows.map((r) => r.team_id))], playerIds: rows.map((r) => r.player_id),
      render: draw("leaders", { ...top, stat: short, value: top.value, top: "Most", big: short.toUpperCase(), bottom: "", unit, rows: rows.slice(0, 5).map((r, i) => ({ ...r, sub: [r.team, r.appearances ? `${r.appearances} apps` : ""].filter(Boolean).join(" · "), highlight: i === 0 })) }, ctx, tpl) }];
  });
}

/** Match stats (team stats + public possession), loaded when the card is drawn. */
export function matchStatsSlot(m, date, ctx, tpl) {
  return { key: `tmst-${m.id}`, kind: "match_stats", matchId: m.id, tpl: { kind: "match_stats" }, title: `Match stats · ${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}`,
    caption: `Match stats: ${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}. ${ctx.competition}.\n#SKORAfrica`, teamIds: [m.home_id, m.away_id],
    render: async (format, choice) => {
      const [rows, poss] = await Promise.all([once(`ts-${m.id}`, () => rpc("get_match_team_stats", { p_match_id: m.id })).catch(() => []), once(`ps-${m.id}`, () => rpc("skor_match_possession_public", { p_match_id: m.id })).catch(() => null)]);
      const h = { ...((rows || []).find((r) => String(r.team_id) === String(m.home_id)) || {}) }, a = { ...((rows || []).find((r) => String(r.team_id) === String(m.away_id)) || {}) };
      if (poss?.available) { h.possession = poss.home_pct; a.possession = poss.away_pct; } else { delete h.possession; delete a.possession; }
      return draw("match_stats", { ...m, date, rows: matchStatRows(h, a) }, { ...ctx, qr: matchUrl(m.id) }, tpl)(format, choice);
    } };
}

/** Knockout rounds from the competition's fixtures (round of 32 to final; third place left out). */
export function knockoutRounds(matches = []) {
  const size = (r) => { const s = String(r || "").toLowerCase(); if (/third|3rd/.test(s)) return 0; if (/32/.test(s)) return 32; if (/16|eighth/.test(s)) return 16; if (/quarter|\bqf\b/.test(s)) return 8; if (/semi|\bsf\b/.test(s)) return 4; if (/final/.test(s)) return 2; return 0; };
  const by = new Map();
  for (const m of matches) { const k = size(m.round); if (!k) continue; by.set(k, [...(by.get(k) || []), m]); }
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([, list]) => ({ label: list[0].round, ties: list.map((m) => ({ home: m.home, away: m.away, home_logo: m.home_logo, away_logo: m.away_logo,
    home_score: String(m.status || "").toLowerCase() === "completed" ? m.home_score : null, away_score: String(m.status || "").toLowerCase() === "completed" ? m.away_score : null, date: m.date })) }));
}
export function bracketSlot(matches, ctx, tpl) {
  const rounds = knockoutRounds(matches); if (!rounds.length) return null;
  return { key: "tbk", kind: "bracket", tpl: { kind: "bracket" }, title: `Knockout bracket · ${rounds.map((r) => r.label).join(" → ")}`,
    caption: `The road to the final. ${ctx.competition}.\n#SKORAfrica`, teamIds: [], render: draw("bracket", { rounds }, ctx, tpl) };
}

/* ---------- transfers (data from skor_card_transfers) ---------- */
const BID_STATUS = {
  submitted: ["TRANSFER BID", "Bid made, waiting for the selling club"],
  seller_countered: ["COUNTER-OFFER", "The selling club has made a counter-offer"],
  seller_accepted: ["BID ACCEPTED", "Clubs agreed, waiting for the player"],
  player_accepted: ["TRANSFER AGREED", "Agreed, waiting for the organiser's approval"],
};
const money = (n, cur) => `${Number(n || 0).toLocaleString("en-NG")} ${cur}`;
const dealData = (x, headline, cur, extra = {}) => ({ headline, player: x.player, photo: x.photo, position: x.position, from: x.from, from_logo: x.from_logo, to: x.to, to_logo: x.to_logo, ...extra });

/** Done deals, bids in progress, top market values and players on the market. */
export function transferSlots(t, ctx, tpl) {
  if (!t?.enabled) return [];
  const cur = t.currency || "CC"; const out = [];
  for (const d of t.deals || []) out.push({ key: `ttr-deal-${d.id}`, kind: "transfer", tpl: { kind: "transfer" }, title: `Done deal · ${d.player} to ${d.to}`,
    caption: `DONE DEAL: ${d.player} joins ${d.to} from ${d.from} for ${money(d.fee, cur)}. ${ctx.competition}.\n#SKORAfrica`, teamIds: (d.team_ids || []).filter(Boolean), playerIds: [d.player_id].filter(Boolean),
    render: draw("transfer", dealData(d, "DONE DEAL", cur, { amount: money(d.fee, cur), amount_label: "Fee" }), ctx, tpl) });
  for (const b of t.bids || []) {
    const [head, line] = BID_STATUS[b.status] || BID_STATUS.submitted; const counter = b.status === "seller_countered" && b.counter;
    out.push({ key: `ttr-bid-${b.id}-${b.status}`, kind: "transfer", tpl: { kind: "transfer" }, title: `${head[0]}${head.slice(1).toLowerCase()} · ${b.to} for ${b.player}`,
      caption: `${head}: ${b.to} ${counter ? `are asked for ${money(b.counter, cur)}` : `bid ${money(b.amount, cur)}`} for ${b.player} (${b.from}). ${ctx.competition}.\n#SKORAfrica`,
      teamIds: (b.team_ids || []).filter(Boolean), playerIds: [b.player_id].filter(Boolean),
      render: draw("transfer", dealData(b, head, cur, { amount: money(counter ? b.counter : b.amount, cur), amount_label: counter ? "Asking" : "Bid", status: counter ? `${line}. Original bid ${money(b.amount, cur)}.` : line }), ctx, tpl) });
  }
  const vals = t.values || [];
  if (vals.length) out.push({ key: "ttr-values", kind: "market_values", tpl: { kind: "market_values" }, title: `Market values · top ${vals.length}`,
    caption: `Most valuable players in ${ctx.competition}: ${vals.slice(0, 3).map((v) => `${v.name} (${money(v.value, cur)})`).join(", ")}.\n#SKORAfrica`,
    teamIds: [...new Set(vals.map((v) => v.team_id).filter(Boolean))], playerIds: vals.map((v) => v.player_id),
    render: draw("market_values", { title: "Most valuable", title_line: "Most valuable players", subtitle: "SKOR value · this competition", top: "Highest", big: "VALUE", bottom: "", unit: cur,
      rows: vals.map((v, i) => ({ name: v.name, team: v.team, team_logo: v.team_logo, photo: v.photo, value: v.value, value_label: money(v.value, cur),
        sub: [`${v.goals || 0}G`, `${v.assists || 0}A`].join(" "), highlight: i === 0 })) }, ctx, tpl) });
  for (const v of vals.slice(0, 3)) out.push({ key: `ttr-value-${v.player_id}`, kind: "market_values", tpl: { kind: "transfer" }, title: `Player value · ${v.name} (${money(v.value, cur)})`,
    caption: `${v.name} (${v.team}) is valued at ${money(v.value, cur)} in ${ctx.competition}.\n#SKORAfrica`, teamIds: [v.team_id].filter(Boolean), playerIds: [v.player_id],
    render: draw("transfer", { headline: "PLAYER VALUE", player: v.name, photo: v.photo, position: v.position, from: v.team, from_logo: v.team_logo, to: "", to_logo: null,
      amount: money(v.value, cur), amount_label: "SKOR value", status: `${v.goals || 0} goals · ${v.assists || 0} assists · ${v.apps || 0} apps${v.listed ? ` · on the market, asking ${money(v.asking, cur)}` : ""}` }, ctx, tpl) });
  const listed = t.listed || [];
  if (listed.length) out.push({ key: "ttr-listed", kind: "market_values", tpl: { kind: "market_values" }, title: `On the market · ${listed.length} player${listed.length === 1 ? "" : "s"}`,
    caption: `On the market in ${ctx.competition}: ${listed.slice(0, 3).map((v) => `${v.name} (${v.team})`).join(", ")}${listed.length > 3 ? " and more" : ""}.\n#SKORAfrica`,
    teamIds: [...new Set(listed.map((v) => v.team_id).filter(Boolean))], playerIds: listed.map((v) => v.player_id),
    render: draw("market_values", { title: "On the market", subtitle: "Listed for transfer · asking price", top: "Listed", big: "FOR SALE", bottom: "", unit: cur,
      rows: listed.map((v, i) => ({ name: v.name, team: v.team, team_logo: v.team_logo, photo: v.photo, value: v.asking, value_label: money(v.asking, cur), sub: v.negotiable ? "negotiable" : "", highlight: i === 0 })) }, ctx, tpl) });
  return out;
}
