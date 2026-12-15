// Card "slots" built from competition data: { key, kind, title, caption, teamIds, playerIds, matchId, render(format) }.
// Shared by Card Studio, the automatic full-time sender and My cards.
import * as Cards from "@/lib/socialCards";
import { captionFor } from "@/lib/shareCardDelivery";
import { publicCompetitionPath, publicPlayerPath } from "@/lib/publicEntityRoutes";

const SITE = "https://skor.africa";
export const playerUrl = (p) => { const path = p && (p.public_slug || p.profile_id) ? publicPlayerPath(p) : null; return path ? `${SITE}${path}` : null; };
export const competitionUrl = (t) => { const path = publicCompetitionPath({ slug: t?.competition_slug, competition_id: t?.competition_id }); return path ? `${SITE}${path}` : SITE; };
export const matchUrl = (id) => (id ? `${SITE}/matches/${encodeURIComponent(id)}` : SITE);
const niceDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const plural = (n, w) => `${n} ${w}${Number(n) === 1 ? "" : "s"}`;
const ord = (n) => { const v = Number(n); if (!v) return ""; const s = ["th", "st", "nd", "rd"], m = v % 100; return `${v}${s[(m - 20) % 10] || s[m] || s[0]}`; };

/** Cards for one completed match. data: skor_card_match result. opts: { players: bool, milestones: bool, sponsor } */
export function slotsForMatch(data, { players = true, milestones = true, motm = true, result = true, sponsor, tpl, fullTimeSlot } = {}) {
  if (!data?.match) return [];
  const t = data.tournament || {}, m = data.match; const comp = t.name || "Competition"; const logo = t.logo;
  const sp = sponsor === undefined ? data.sponsor : sponsor;
  const matchLine = `${m.home} ${m.home_score ?? 0}-${m.away_score ?? 0} ${m.away}`;
  const strip = { home: m.home, away: m.away, home_score: m.home_score, away_score: m.away_score };
  const logoOf = (teamId) => (teamId === m.home_id ? m.home_logo : teamId === m.away_id ? m.away_logo : null);
  const opponent = (teamId) => (teamId === m.home_id ? m.away : teamId === m.away_id ? m.home : "");
  const slots = [];
  // Card designs switched on (fullTimeSlot passed in by the caller, so this file does not load the design code).
  if (result && tpl?.enabled && fullTimeSlot) slots.push({ ...fullTimeSlot({ ...m, home_logo: m.home_logo, away_logo: m.away_logo }, m.date, { competition: comp, logo, sponsor: sp }, tpl), key: `result-${m.id}` });
  else if (result) slots.push({ key: `result-${m.id}`, kind: "result", matchId: m.id, title: matchLine,
    caption: captionFor("result", { home: m.home, away: m.away, home_score: m.home_score, away_score: m.away_score }, comp), teamIds: [m.home_id, m.away_id],
    render: async (format) => {
      if (format === "story") return Cards.renderResultsCard({ competition: comp, logo, date: m.date, round: m.round, results: [m], format, sponsor: sp, qr: matchUrl(m.id) });
      const { renderScoreboardCard } = await import("@/lib/shareCards");
      return renderScoreboardCard({ competition: comp, round: m.round, home: m.home, away: m.away, homeScore: m.home_score, awayScore: m.away_score, goals: m.goals || [],
        motm: m.motm ? { name: m.motm.name, team: m.motm.team } : null, pens: m.home_pens != null && m.away_pens != null && m.home_score === m.away_score ? { home: m.home_pens, away: m.away_pens } : null,
        homeLogo: m.home_logo, awayLogo: m.away_logo, info: niceDate(m.date), sponsor: sp });
    } });
  if (motm && m.motm?.name) slots.push({ key: `motm-${m.id}`, kind: "motm", matchId: m.id, title: `Player of the match · ${m.motm.name}`,
    caption: captionFor("motm", { name: m.motm.name, team: m.motm.team, match: matchLine }, comp), teamIds: [m.motm.team_id], playerIds: [m.motm.player_id],
    render: (format) => Cards.renderMotmCard({ competition: comp, logo, name: m.motm.name, team: m.motm.team, team_logo: logoOf(m.motm.team_id), photo: m.motm.photo, date: m.date, match: strip, format, sponsor: sp, qr: playerUrl(m.motm) || matchUrl(m.id) }) });
  for (const p of m.players || []) {
    if (players && (p.goals > 0 || p.assists > 0)) {
      const headline = [p.goals ? plural(p.goals, "goal") : null, p.assists ? plural(p.assists, "assist") : null].filter(Boolean).join(" · ");
      const stats = [p.goals ? { label: p.goals === 1 ? "Goal" : "Goals", value: p.goals } : null, p.assists ? { label: p.assists === 1 ? "Assist" : "Assists", value: p.assists } : null,
        p.rating != null ? { label: "Rating", value: Number(p.rating).toFixed(1) } : null, p.minutes ? { label: "Minutes", value: p.minutes } : null,
        { label: "Season goals", value: p.season_goals ?? 0 }].filter(Boolean);
      slots.push({ key: `pm-${m.id}-${p.player_id}`, kind: "player_match", matchId: m.id, title: `${p.name} · ${headline} vs ${opponent(p.team_id)}`,
        caption: `${p.name}: ${headline} vs ${opponent(p.team_id)}. ${comp}.\nSee the full player profile on SKOR.\n#SKORAfrica`, teamIds: [p.team_id], playerIds: [p.player_id],
        render: (format) => Cards.renderPlayerMatchCard({ competition: comp, logo, name: p.name, team: p.team, team_logo: p.team_logo, photo: p.photo, match: strip, date: m.date, headline, stats, format, sponsor: sp, qr: playerUrl(p) || matchUrl(m.id) }) });
    }
    if (milestones && p.milestone) {
      const hat = p.milestone.type === "hat_trick";
      const big = String(p.milestone.value), label = hat ? (p.milestone.value >= 4 ? `${p.milestone.value} goals in one match` : "Hat-trick") : "Goals this season";
      slots.push({ key: `ms-${m.id}-${p.player_id}-${p.milestone.type}`, kind: "milestone", matchId: m.id, title: `${p.name} · ${hat ? label : `${ord(p.milestone.value)} goal of the season`}`,
        caption: hat ? `HAT-TRICK! ⚽⚽⚽ ${p.name} scores ${p.milestone.value} for ${p.team} vs ${opponent(p.team_id)}. ${comp}.\n#SKORAfrica` : `${p.name} reaches ${p.milestone.value} goals this season in ${comp}! 🎯\n#SKORAfrica`,
        teamIds: [p.team_id], playerIds: [p.player_id],
        render: (format) => Cards.renderMilestoneCard({ competition: comp, logo, name: p.name, team: p.team, team_logo: p.team_logo, photo: p.photo, big, label, sub: matchLine, format, sponsor: sp, qr: playerUrl(p) || matchUrl(m.id) }) });
    }
  }
  return slots;
}

/** Team of the Week. totw: skor_team_of_week result. */
export function slotTeamOfWeek(totw, tournament, sponsor) {
  if (!totw?.players?.length) return null;
  const comp = tournament?.name || "Competition";
  const star = [...totw.players].sort((a, b) => Number(b.score) - Number(a.score))[0];
  const period = totw.label || `${new Date(`${totw.start}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${new Date(`${totw.end}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  return { key: `totw-${totw.round_no ?? totw.end}`, kind: "team_of_week", title: `Team of the week · ${period}`,
    caption: `Team of the week in ${comp} (${period}). ${star ? `Star man: ${star.name}.` : ""} Did your favourite make it?\n#TeamOfTheWeek #SKORAfrica`,
    teamIds: [...new Set(totw.players.map((p) => p.team_id))], playerIds: totw.players.map((p) => p.player_id),
    render: (format) => Cards.renderTeamOfWeekCard({ competition: comp, logo: tournament?.logo, players: totw.players, period, star: star?.player_id, format, sponsor, qr: competitionUrl(tournament) }) };
}

/** Season recap for a player. r: skor_season_recap(t, player) result. */
export function slotPlayerRecap(r, sponsor) {
  if (!r?.player) return null;
  const s = r.stats || {}, p = r.player, t = r.tournament || {};
  const lines = [...(r.awards || []), r.scorer_rank && s.goals > 0 ? (r.scorer_rank === 1 ? "Top scorer" : `${ord(r.scorer_rank)} in the scoring chart`) : null,
    r.best ? `Best: ${[r.best.goals ? plural(r.best.goals, "goal") : null, r.best.assists ? plural(r.best.assists, "assist") : null].filter(Boolean).join(", ") || "standout game"} vs ${r.best.home === p.team ? r.best.away : r.best.home}` : null].filter(Boolean);
  const stats = [{ label: "Goals", value: s.goals ?? 0 }, { label: "Apps", value: s.apps ?? 0 }, { label: "Assists", value: s.assists ?? 0 }, { label: "MOTM", value: s.motm ?? 0 },
    p.position === "GK" ? { label: "Clean sheets", value: s.clean_sheets ?? 0 } : { label: "Minutes", value: s.minutes ?? 0 }, { label: "Starts", value: s.starts ?? 0 },
    s.rating ? { label: "Rating", value: Number(s.rating).toFixed(1) } : { label: "Yellow", value: s.yellow ?? 0 }, { label: "Scorer rank", value: s.goals > 0 ? `#${r.scorer_rank}` : "–" }];
  return { key: `recap-p-${p.player_id}`, kind: "recap_player", title: `Season recap · ${p.name}`,
    caption: `My season in ${t.name}: ${plural(s.goals ?? 0, "goal")}, ${plural(s.assists ?? 0, "assist")} in ${plural(s.apps ?? 0, "game")}.${lines[0] ? ` ${lines[0]}.` : ""}\n#MySeason #SKORAfrica`,
    teamIds: [p.team_id], playerIds: [p.player_id],
    render: (format) => Cards.renderPlayerRecapCard({ competition: t.name, logo: t.logo, name: p.name, team: p.team, team_logo: p.team_logo, photo: p.photo, season: "", stats, lines, format, sponsor, qr: playerUrl(p) || competitionUrl(t) }) };
}

/** Season recap for a club. r: skor_season_recap(t, null, team) result. */
export function slotClubRecap(r, sponsor) {
  if (!r?.team) return null;
  const s = r.stats || {}, tm = r.team, t = r.tournament || {};
  const lines = [r.top_scorer ? `Top scorer: ${r.top_scorer.name} (${r.top_scorer.goals})` : null,
    r.biggest_win ? `Biggest win: ${r.biggest_win.home} ${r.biggest_win.home_score}-${r.biggest_win.away_score} ${r.biggest_win.away}` : null,
    r.most_motm ? `Most player of the match awards: ${r.most_motm.name} (${r.most_motm.count})` : null].filter(Boolean);
  const stats = [{ label: "Points", value: r.points ?? (s.won * 3 + s.drawn) }, { label: "Won", value: s.won ?? 0 }, { label: "Drawn", value: s.drawn ?? 0 }, { label: "Lost", value: s.lost ?? 0 },
    { label: "Goals", value: s.gf ?? 0 }, { label: "Conceded", value: s.ga ?? 0 }, { label: "Clean sheets", value: s.clean_sheets ?? 0 }, { label: "Players used", value: r.players_used ?? 0 }];
  return { key: `recap-c-${tm.team_id}`, kind: "recap_club", title: `Season recap · ${tm.name}`,
    caption: `${tm.name}'s season in ${t.name}: ${s.won ?? 0}W ${s.drawn ?? 0}D ${s.lost ?? 0}L${r.position ? `, finished ${ord(r.position)}` : ""}. Thank you, fans!\n#SKORAfrica`,
    teamIds: [tm.team_id], playerIds: [],
    render: (format) => Cards.renderClubRecapCard({ competition: t.name, logo: t.logo, team: tm.name, team_logo: tm.logo, season: "", position: r.position ? ord(r.position) : null, stats, lines, format, sponsor, qr: competitionUrl(t) }) };
}
