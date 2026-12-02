export function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function matchWinner(match) {
  const home = safeNumber(match.home_score);
  const away = safeNumber(match.away_score);
  if (home > away) return match.home_team_name || "Home Team";
  if (away > home) return match.away_team_name || "Away Team";

  const hp = safeNumber(match.home_penalty_score || match.home_penalties);
  const ap = safeNumber(match.away_penalty_score || match.away_penalties);
  if (hp > ap) return match.home_team_name || "Home Team";
  if (ap > hp) return match.away_team_name || "Away Team";
  return "Draw";
}

export function buildMatchReport(match, events = []) {
  const home = match.home_team_name || "Home Team";
  const away = match.away_team_name || "Away Team";
  const homeScore = safeNumber(match.home_score);
  const awayScore = safeNumber(match.away_score);
  const winner = matchWinner(match);
  const goals = events.filter((e) => ["goal", "penalty_goal", "own_goal"].includes(e.event_type));
  const cards = events.filter((e) => ["yellow_card", "red_card"].includes(e.event_type));
  const title = `${home} ${homeScore}-${awayScore} ${away}: ${winner === "Draw" ? "Match Ends Level" : `${winner} Take the Win`}`;

  const keyMoments = goals
    .map((event) => `- ${event.minute || "—"}' ${event.player_name || event.player_display_name || "A player"} (${event.event_type.replace("_", " ")})`)
    .join("\n");

  const content = `
<h2>Match Summary</h2>
<p>${home} and ${away} delivered a competitive match that ended ${homeScore}-${awayScore}${winner !== "Draw" ? `, with ${winner} coming out on top` : " after a balanced contest"}.</p>
<p>The match produced ${homeScore + awayScore} normal-time goal${homeScore + awayScore === 1 ? "" : "s"}. ${goals.length} goal event${goals.length === 1 ? " was" : "s were"} assigned to players in the match timeline.</p>

<h2>Key Match Numbers</h2>
<ul>
  <li>Final Score: ${home} ${homeScore}-${awayScore} ${away}</li>
  <li>Winner: ${winner}</li>
  <li>Recorded goal events: ${goals.length}</li>
  <li>Cards recorded: ${cards.length}</li>
</ul>

${keyMoments ? `<h2>Key Moments</h2><pre>${keyMoments}</pre>` : ""}

<h2>Post-Match Note</h2>
<p>This report was generated from Skôr Africa match data. Editors can expand it with quotes, tactical notes, photos, and player reactions before publishing.</p>
`.trim();

  return {
    title,
    excerpt: `${winner === "Draw" ? "A balanced contest" : `${winner} secured the victory`} as ${home} faced ${away}.`,
    content,
  };
}

export function buildTournamentReport(tournament, matches = [], players = []) {
  const completed = matches.filter((m) => ["Completed", "completed"].includes(m.status));
  const totalGoals = completed.reduce((sum, m) => sum + safeNumber(m.home_score) + safeNumber(m.away_score), 0);
  const avgGoals = completed.length ? (totalGoals / completed.length).toFixed(2) : "0.00";
  const topScorer = [...players].sort((a, b) => safeNumber(b.goals) - safeNumber(a.goals))[0];

  return {
    title: `${tournament.name || "Tournament"} Report: ${totalGoals} Goals Across ${completed.length} Matches`,
    excerpt: `${tournament.name || "The tournament"} recorded ${completed.length} completed matches with ${totalGoals} goals and an average of ${avgGoals} goals per match.`,
    content: `
<h2>Tournament Overview</h2>
<p>${tournament.name || "The tournament"} has produced ${completed.length} completed match${completed.length === 1 ? "" : "es"}, ${totalGoals} goal${totalGoals === 1 ? "" : "s"}, and an average of ${avgGoals} goals per match.</p>

<h2>Key Stats</h2>
<ul>
  <li>Completed matches: ${completed.length}</li>
  <li>Total goals: ${totalGoals}</li>
  <li>Average goals per match: ${avgGoals}</li>
  <li>Top scorer: ${topScorer?.display_name || topScorer?.name || "Not available yet"} ${topScorer?.goals ? `(${topScorer.goals} goals)` : ""}</li>
</ul>

<h2>Editorial Direction</h2>
<p>Use this report as a base. Add final match context, champion story, standout players, sponsors, photos, and community reactions before publishing.</p>
`.trim(),
  };
}
