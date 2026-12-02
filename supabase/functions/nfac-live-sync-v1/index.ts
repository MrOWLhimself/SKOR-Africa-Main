import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SKOR_URL = Deno.env.get("SUPABASE_URL")!;
const SKOR_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
// Follower alert emails are sent through Mailtrap, the same provider as the rest of SKOR email.
const MAILTRAP_API_TOKEN = Deno.env.get("MAILTRAP_API_TOKEN") || "";
const MAILTRAP_FROM_EMAIL = Deno.env.get("MAILTRAP_FROM_EMAIL") || "hello@skor.africa";
const NFAC_URL = "https://tgcsbtpvxmnnltmvkysv.supabase.co";
const NFAC_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRnY3NidHB2eG1ubmx0bXZreXN2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxODU5OTAsImV4cCI6MjA4NTc2MTk5MH0.GPEZB8GXrRBliEjn-XtKGdESMqLsKpzet8_ASIzs1EA";
const TOURNAMENT_ID = "nfac-super-cup-2026";

const skorHeaders = {
  apikey: SKOR_SERVICE_KEY,
  Authorization: `Bearer ${SKOR_SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const nfacHeaders = { apikey: NFAC_KEY, Authorization: `Bearer ${NFAC_KEY}` };

async function jsonFetch(url: string, init: RequestInit = {}) {
  const response = await fetch(url, init);
  const body = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${url}: ${body.slice(0, 500)}`);
  return body ? JSON.parse(body) : null;
}

function mappedStatus(value: string) {
  const status = (value || "").toLowerCase();
  if (["live", "first_half", "half_time", "second_half", "extra_time", "penalties"].includes(status)) return "Live";
  if (["completed", "finished", "full_time", "ft"].includes(status)) return "Completed";
  if (status === "postponed") return "Postponed";
  if (["cancelled", "canceled", "abandoned"].includes(status)) return "Cancelled";
  return "Scheduled";
}

function clock(match: any) {
  const status = (match.status || "").toLowerCase();
  const now = Date.now();
  if (["completed", "finished", "full_time", "ft"].includes(status)) return { minute: 90, period: "Full Time" };
  if (status === "half_time") return { minute: 45, period: "Half Time" };
  if (match.second_half_at) {
    return { minute: Math.min(120, 45 + Math.max(0, Math.floor((now - Date.parse(match.second_half_at)) / 60000))), period: "Second Half" };
  }
  if (match.kicked_off_at) {
    return { minute: Math.min(45, Math.max(0, Math.floor((now - Date.parse(match.kicked_off_at)) / 60000))), period: "First Half" };
  }
  return { minute: null, period: null };
}

function lagosDateTime(iso: string) {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).reduce((a: Record<string, string>, p) => (a[p.type] = p.value, a), {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function playerName(event: any) {
  return event.details?.player_name_snapshot || event.details?.player_name || null;
}

function normalizedEventType(value: string) {
  const type = String(value || "").toLowerCase();
  if (type === "penalty") return "penalty_goal";
  if (type === "substitution") return "sub_on";
  return type;
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  }[character] || character));
}

function slugPart(value: unknown) {
  return String(value || "team").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

function normalizedName(value: unknown) {
  return String(value || "").normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

async function ensureTournamentPlayer(tournamentPlayers: any[], local: any, teamId: string, sourcePlayer: any) {
  const name = String(sourcePlayer?.name || sourcePlayer?.display_name || sourcePlayer?.player_name || "").trim();
  if (!teamId || !name) return null;
  const key = normalizedName(name);
  let player = tournamentPlayers.find((row: any) => row.team_id === teamId && normalizedName(row.display_name) === key);
  if (player) return player;
  const sourceId = String(sourcePlayer?.player_id || sourcePlayer?.id || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const teamKey = String(teamId).replace(/^nfac-team-/, "").replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase();
  const playerKey = sourceId.slice(0, 16) || slugPart(name).slice(0, 32);
  player = {
    id: `nfac-tp-${teamKey}-${playerKey}`,
    tournament_id: TOURNAMENT_ID,
    season_id: local.season_id,
    team_id: teamId,
    display_name: name,
    jersey_number: sourcePlayer?.jersey ?? sourcePlayer?.jersey_number ?? null,
    position: sourcePlayer?.position || null,
    photo_url: sourcePlayer?.photo_url || null,
    goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, penalties_scored: 0,
  };
  await jsonFetch(`${SKOR_URL}/rest/v1/tournament_players?on_conflict=id`, {
    method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(player),
  });
  tournamentPlayers.push(player);
  return player;
}

async function ensureOfficialRoster(tournamentPlayers: any[], local: any, official: any) {
  for (const side of ["home", "away"]) {
    const teamId = local[`${side}_team_id`];
    const lineup = official[`${side}_lineup`];
    for (const sourcePlayer of [...(lineup?.starting || []), ...(lineup?.substitutes || [])]) {
      await ensureTournamentPlayer(tournamentPlayers, local, teamId, sourcePlayer);
    }
  }
}

function alertPreference(type: string, subscriber: any) {
  if (type === "goal") return subscriber.alert_goals !== false;
  if (type === "kickoff") return subscriber.alert_kickoff !== false;
  if (type === "halftime") return subscriber.alert_reminders !== false;
  return subscriber.alert_full_time !== false;
}

async function telegramRecipients(local: any, teamId?: string | null) {
  const urls = [
    `${SKOR_URL}/rest/v1/telegram_subscribers?tournament_id=eq.${TOURNAMENT_ID}&select=*`,
  ];
  for (const id of teamId ? [teamId] : [local.home_team_id, local.away_team_id]) {
    if (id) urls.push(`${SKOR_URL}/rest/v1/telegram_subscribers?team_id=eq.${encodeURIComponent(id)}&select=*`);
  }
  const groups = await Promise.all(urls.map((url) => jsonFetch(url, { headers: skorHeaders })));
  return [...new Map(groups.flat().map((row: any) => [String(row.chat_id), row])).values()];
}

async function emailFollowers(local: any) {
  const groups = await Promise.all([
    jsonFetch(`${SKOR_URL}/rest/v1/tournament_followers?tournament_id=eq.${TOURNAMENT_ID}&notify_email=eq.true&select=*`, { headers: skorHeaders }),
    local.competition_id ? jsonFetch(`${SKOR_URL}/rest/v1/tournament_followers?competition_id=eq.${encodeURIComponent(local.competition_id)}&notify_email=eq.true&select=*`, { headers: skorHeaders }) : Promise.resolve([]),
  ]);
  const rows = groups.flat().filter((row: any) => row.follower_email || row.user_email);
  return [...new Map(rows.map((row: any) => [String(row.follower_email || row.user_email).trim().toLowerCase(), row])).values()];
}

async function deliverFollowerAlert(local: any, alert: any) {
  const url = alert.url || `https://skor.africa/match-centre?match=${encodeURIComponent(local.id)}`;
  const telegramText = `${escapeHtml(alert.title)}\n\n${escapeHtml(alert.text)}\n\n<a href="${url}">Open on SKOR Africa</a>`;
  const telegramRows = await telegramRecipients(local, alert.teamId || null);
  let telegramSent = 0;
  for (const subscriber of telegramRows) {
    if (!TELEGRAM_BOT_TOKEN || !alertPreference(alert.type, subscriber)) continue;
    const notificationType = `nfac:${alert.key}`;
    const prior = await jsonFetch(`${SKOR_URL}/rest/v1/telegram_notification_log?chat_id=eq.${subscriber.chat_id}&match_id=eq.${encodeURIComponent(local.id)}&notification_type=eq.${encodeURIComponent(notificationType)}&success=eq.true&select=id&limit=1`, { headers: skorHeaders });
    if (prior.length) continue;
    let success = false, error: string | null = null;
    try {
      const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: subscriber.chat_id, text: telegramText, parse_mode: "HTML", disable_web_page_preview: false }),
      });
      success = response.ok;
      if (!response.ok) error = (await response.text()).slice(0, 400);
    } catch (sendError) { error = sendError instanceof Error ? sendError.message : String(sendError); }
    await jsonFetch(`${SKOR_URL}/rest/v1/telegram_notification_log`, {
      method: "POST", headers: { ...skorHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ chat_id: subscriber.chat_id, notification_type: notificationType, tournament_id: TOURNAMENT_ID, team_id: alert.teamId || null, match_id: local.id, payload: { title: alert.title, text: alert.text, url }, success, error }),
    });
    if (success) telegramSent++;
  }

  const followers = await emailFollowers(local);
  let emailsSent = 0;
  for (const follower of followers) {
    const prefKey = alert.type === "goal" ? "notify_goals" : alert.type === "halftime" ? "notify_halftime" : alert.type === "kickoff" ? "notify_live" : "notify_fulltime";
    if (follower[prefKey] === false) continue;
    const email = String(follower.follower_email || follower.user_email).trim().toLowerCase();
    const encodedEmail = btoa(email).replace(/[^a-zA-Z0-9]/g, "").slice(0, 40);
    const notificationId = `nfac-email-${local.id}-${slugPart(alert.key)}-${encodedEmail}`;
    const prior = await jsonFetch(`${SKOR_URL}/rest/v1/email_notifications?id=eq.${encodeURIComponent(notificationId)}&status=in.(sent,delivered)&select=id&limit=1`, { headers: skorHeaders });
    if (prior.length || !MAILTRAP_API_TOKEN) continue;
    const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto"><h1>${escapeHtml(alert.title)}</h1><p>${escapeHtml(alert.text)}</p><p><a href="${url}" style="display:inline-block;padding:12px 18px;background:#BFFE00;color:#050805;text-decoration:none;font-weight:700;border-radius:8px">Open on SKOR Africa</a></p><p style="color:#68706b;font-size:12px">You received this because you follow this competition. Change your alert choices in your SKOR Africa settings.</p></div>`;
    let status = "failed", error: string | null = null, providerMessageId: string | null = null;
    try {
      const response = await fetch("https://send.api.mailtrap.io/api/send", {
        method: "POST", headers: { Authorization: `Bearer ${MAILTRAP_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: { email: MAILTRAP_FROM_EMAIL, name: "SKOR Africa" }, to: [{ email }], subject: alert.title, html, category: "match_follower_alert" }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok) { status = "sent"; providerMessageId = result?.message_ids?.[0] || null; emailsSent++; }
      else error = String((Array.isArray(result?.errors) ? result.errors.join("; ") : result?.message) || response.status).slice(0, 400);
    } catch (sendError) { error = sendError instanceof Error ? sendError.message : String(sendError); }
    await jsonFetch(`${SKOR_URL}/rest/v1/email_notifications?on_conflict=id`, {
      method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: notificationId, to_email: email, recipient_email: email, subject: alert.title, body: html, status, error, tournament_id: TOURNAMENT_ID, competition_id: local.competition_id, match_id: local.id, template_key: "match_follower_alert", category: "transactional", provider: "mailtrap", provider_message_id: providerMessageId, sent_at: status === "sent" ? new Date().toISOString() : null, metadata: { alert_key: alert.key, alert_type: alert.type, url } }),
    });
  }
  return { key: alert.key, telegramSent, emailsSent };
}

async function notifyMatchFollowers(local: any, official: any, events: any[], status: string, reportSlug?: string | null) {
  const home = local.home_team_name || "Home team", away = local.away_team_name || "Away team";
  const score = `${official.home_score ?? 0}-${official.away_score ?? 0}`;
  const alerts: any[] = [];
  if (local.status !== "Live" && status === "Live") alerts.push({ key: "kickoff", type: "kickoff", title: `${home} vs ${away} is live`, text: `The NFAC Super Cup match has kicked off. Current score: ${score}.` });
  if (String(official.status || "").toLowerCase() === "half_time" && local.match_period !== "Half Time") alerts.push({ key: "halftime", type: "halftime", title: `Half-time: ${home} ${score} ${away}`, text: `The teams have reached half-time in the NFAC Super Cup.` });
  for (const event of events.filter((item: any) => ["goal", "penalty", "penalty_goal"].includes(String(item.event_type || "").toLowerCase()))) {
    const scorer = playerName(event) || "Scorer pending confirmation";
    const teamId = event.team === "home" ? local.home_team_id : local.away_team_id;
    alerts.push({ key: `goal-${event.id}`, type: "goal", teamId, title: `Goal: ${home} ${score} ${away}`, text: `${scorer} scored in the ${event.minute}' minute.` });
  }
  if (status === "Completed" && reportSlug) alerts.push({ key: "fulltime-report", type: "fulltime", title: `Full-time: ${home} ${score} ${away}`, text: "The final result is confirmed. The full match report is now available.", url: `https://skor.africa/blog/${reportSlug}` });
  const deliveries = [];
  for (const alert of alerts) deliveries.push(await deliverFollowerAlert(local, alert));
  return deliveries;
}

async function publishMatchReport(local: any, official: any, events: any[]) {
  const sourceMatchId = String(local.series_id).replace(/^nfac:/, "");
  const matchKey = sourceMatchId.slice(0, 8);
  const home = local.home_team_name || official.home_team_name || "Home team";
  const away = local.away_team_name || official.away_team_name || "Away team";
  const homeScore = Number(official.home_score ?? local.home_score ?? 0);
  const awayScore = Number(official.away_score ?? local.away_score ?? 0);
  const homePens = official.home_penalties;
  const awayPens = official.away_penalties;
  const winner = homeScore > awayScore ? home : awayScore > homeScore ? away : null;
  const loser = winner === home ? away : winner === away ? home : null;
  const winnerScore = winner === home ? homeScore : awayScore;
  const loserScore = winner === home ? awayScore : homeScore;
  const title = winner
    ? `${winner} beat ${loser} ${winnerScore}-${loserScore} at NFAC Super Cup 2026`
    : `${home} and ${away} draw ${homeScore}-${awayScore} at NFAC Super Cup 2026`;
  const penaltyText = homePens != null && awayPens != null ? ` ${home} won the shootout ${homePens}-${awayPens}.` : "";
  const date = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" }).format(new Date(official.date_time));
  const stage = local.round_name || local.stage || local.group_name || "NFAC Super Cup 2026";
  const goals = events.filter((event: any) => ["goal", "penalty", "penalty_goal"].includes(String(event.event_type || "").toLowerCase()));
  const cards = events.filter((event: any) => ["yellow_card", "red_card"].includes(String(event.event_type || "").toLowerCase()));
  const goalItems = goals.map((event: any) => {
    const scorer = playerName(event) || "Player not recorded";
    const assist = event.details?.assist_player_name || event.details?.related_player_name;
    const type = ["penalty", "penalty_goal"].includes(String(event.event_type).toLowerCase()) ? " (penalty)" : "";
    return `<li>${escapeHtml(event.minute)}' ${escapeHtml(scorer)}${type}${assist ? `, assisted by ${escapeHtml(assist)}` : ""}</li>`;
  }).join("");
  const cardItems = cards.map((event: any) => `<li>${escapeHtml(event.minute)}' ${escapeHtml(playerName(event) || "Player not recorded")}, ${escapeHtml(String(event.event_type).replaceAll("_", " "))}</li>`).join("");
  const summary = winner
    ? `${winner} defeated ${loser} ${winnerScore}-${loserScore} in the ${stage} of the NFAC Super Cup 2026.${penaltyText}`
    : `${home} and ${away} finished ${homeScore}-${awayScore} in the ${stage} of the NFAC Super Cup 2026.${penaltyText}`;
  const content = [
    `<p>${escapeHtml(summary)}</p>`,
    `<p>The match was played on ${escapeHtml(date)} at ${escapeHtml(official.venue || local.venue || "the tournament venue")}. The full-time score was ${escapeHtml(home)} ${homeScore}-${awayScore} ${escapeHtml(away)}.</p>`,
    goals.length ? `<h2>Goals</h2><ul>${goalItems}</ul>` : `<p>No confirmed scorer information was available when this report was published.</p>`,
    cards.length ? `<h2>Discipline</h2><ul>${cardItems}</ul>` : "",
    `<p>This report was generated from the verified NFAC match record on SKOR Africa. It will update if the organizer corrects the score or confirmed match events.</p>`,
  ].filter(Boolean).join("\n");
  const reportId = `auto-match-report-${local.id}`;
  const existing = await jsonFetch(`${SKOR_URL}/rest/v1/blog_posts?id=eq.${encodeURIComponent(reportId)}&select=published_at&limit=1`, { headers: skorHeaders });
  const report = {
    id: reportId,
    title,
    slug: `nfac-${slugPart(home)}-vs-${slugPart(away)}-${matchKey}`,
    content,
    excerpt: summary,
    cover_image_url: "https://nfachampionship.com/assets/nfacl-logo-BL2wi18x.png",
    cover_image: "https://nfachampionship.com/assets/nfacl-logo-BL2wi18x.png",
    tags: ["NFAC Super Cup 2026", home, away, "Match Report"],
    status: "Published",
    tournament_id: TOURNAMENT_ID,
    competition_id: local.competition_id || "nfac-championship",
    featured_competition: "NFAC Championship",
    published_at: existing?.[0]?.published_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    category: "Match Report",
    newsroom_section: "Match Reports",
    author: "SKOR Africa Match Centre",
    author_name: "SKOR Africa Match Centre",
    seo_title: title,
    seo_description: summary,
    seo_keywords: `NFAC Super Cup 2026, ${home}, ${away}, match report`,
    reading_time: 1,
    source_type: "official_data",
    source_name: `auto-match-report:${local.id}`,
    source_url: `https://nfachampionship.com/match/${sourceMatchId}`,
  };
  await jsonFetch(`${SKOR_URL}/rest/v1/blog_posts?on_conflict=id`, {
    method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(report),
  });
  return report.slug;
}

async function syncLineup(local: any, official: any, tournamentPlayers: any[]) {
  const sourceMatchId = String(local.series_id).replace(/^nfac:/, "");
  const matchKey = sourceMatchId.slice(0, 8);
  let imported = 0;

  for (const side of ["home", "away"]) {
    const sourceLineup = official[`${side}_lineup`];
    const teamId = local[`${side}_team_id`];
    const submitted = [...(sourceLineup?.starting || []), ...(sourceLineup?.substitutes || [])];
    if (!teamId || !submitted.length) continue;

    const expectedLegacy: any[] = [];
    const expectedPlayers: any[] = [];
    const add = (sourcePlayer: any, isStarting: boolean, index: number) => {
      const sourcePlayerId = String(sourcePlayer.player_id || `${sourcePlayer.name}-${sourcePlayer.jersey}`);
      const playerKey = sourcePlayerId.replace(/[^a-z0-9]/gi, "").slice(0, 16).toLowerCase();
      const linked = tournamentPlayers.find((player: any) => player.team_id === teamId && player.display_name?.trim().toLowerCase() === sourcePlayer.name?.trim().toLowerCase());
      const position = sourcePlayer.position || linked?.position || null;
      const jersey = sourcePlayer.jersey ?? linked?.jersey_number ?? null;
      expectedLegacy.push({
        id: `nfac-ml-${matchKey}-${playerKey}`,
        match_id: local.id,
        team_id: teamId,
        player_id: linked?.id || null,
        player_name: sourcePlayer.name,
        jersey_number: jersey,
        position,
        is_starter: isStarting,
        is_captain: Boolean(sourcePlayer.is_captain),
      });
      expectedPlayers.push({
        id: `nfac-mlp-${matchKey}-${playerKey}`,
        lineup_id: null,
        match_id: local.id,
        team_id: teamId,
        player_id: linked?.id || null,
        tournament_player_id: linked?.id || null,
        display_name: sourcePlayer.name,
        photo_url: linked?.photo_url || null,
        position,
        jersey_number: jersey,
        is_starting: isStarting,
        is_substitute: !isStarting,
        is_captain: Boolean(sourcePlayer.is_captain),
        is_vice_captain: false,
        order_index: index,
        updated_at: new Date().toISOString(),
      });
    };
    (sourceLineup.starting || []).forEach((player: any, index: number) => add(player, true, index));
    (sourceLineup.substitutes || []).forEach((player: any, index: number) => add(player, false, 11 + index));

    const [existingLegacy, existingPlayers] = await Promise.all([
      // Older NFAC imports used name-based IDs without the match source key.
      // Read every NFAC-owned row for this match/team so those legacy rows are
      // removed before the stable source-ID rows are inserted. Manual rows use
      // a different prefix and are intentionally left untouched.
      jsonFetch(`${SKOR_URL}/rest/v1/match_lineups?match_id=eq.${encodeURIComponent(local.id)}&team_id=eq.${encodeURIComponent(teamId)}&id=like.nfac-ml-*&select=id`, { headers: skorHeaders }),
      jsonFetch(`${SKOR_URL}/rest/v1/match_lineup_players?match_id=eq.${encodeURIComponent(local.id)}&team_id=eq.${encodeURIComponent(teamId)}&id=like.nfac-mlp-*&select=id`, { headers: skorHeaders }),
    ]);
    const legacyIds = new Set(expectedLegacy.map((row: any) => row.id));
    const playerIds = new Set(expectedPlayers.map((row: any) => row.id));
    for (const row of existingLegacy.filter((row: any) => !legacyIds.has(row.id))) {
      await jsonFetch(`${SKOR_URL}/rest/v1/match_lineups?id=eq.${encodeURIComponent(row.id)}`, { method: "DELETE", headers: skorHeaders });
    }
    for (const row of existingPlayers.filter((row: any) => !playerIds.has(row.id))) {
      await jsonFetch(`${SKOR_URL}/rest/v1/match_lineup_players?id=eq.${encodeURIComponent(row.id)}`, { method: "DELETE", headers: skorHeaders });
    }
    await Promise.all([
      jsonFetch(`${SKOR_URL}/rest/v1/match_lineups?on_conflict=id`, { method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(expectedLegacy) }),
      jsonFetch(`${SKOR_URL}/rest/v1/match_lineup_players?on_conflict=id`, { method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(expectedPlayers) }),
    ]);
    imported += expectedPlayers.length;
  }
  return imported;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  try {
    const localMatches = await jsonFetch(`${SKOR_URL}/rest/v1/matches?tournament_id=eq.${TOURNAMENT_ID}&series_id=like.nfac%3A*&select=*`, { headers: skorHeaders });
    const sourceIds = localMatches.map((m: any) => String(m.series_id).replace(/^nfac:/, ""));
    if (!sourceIds.length) return Response.json({ success: true, updated: 0, message: "No linked NFAC fixtures" });

    const official = await jsonFetch(`${NFAC_URL}/rest/v1/matches?id=in.(${sourceIds.join(",")})&select=*`, { headers: nfacHeaders });
    const officialById = new Map(official.map((m: any) => [m.id, m]));
    const tournamentPlayers = await jsonFetch(`${SKOR_URL}/rest/v1/tournament_players?tournament_id=eq.${TOURNAMENT_ID}&select=id,team_id,display_name,photo_url,position,jersey_number,goals,assists,yellow_cards,red_cards,penalties_scored`, { headers: skorHeaders });
    const existingReports = await jsonFetch(`${SKOR_URL}/rest/v1/blog_posts?tournament_id=eq.${TOURNAMENT_ID}&source_name=like.auto-match-report%3A*&select=id,slug`, { headers: skorHeaders });
    const reportByMatchId = new Map(existingReports.map((report: any) => [String(report.id).replace(/^auto-match-report-/, ""), report]));
    const changed: any[] = [];
    let lineupsImported = 0;
    const reportsPublished: any[] = [];
    const followerDeliveries: any[] = [];
    let completedTransition = false;

    for (const local of localMatches) {
      const sourceId = String(local.series_id).replace(/^nfac:/, "");
      const match: any = officialById.get(sourceId);
      if (!match) continue;
      const sourceStatus = mappedStatus(match.status);
      // NFAC can briefly publish `ft` while changing periods. Do not finalize a
      // live match until that source state has remained authoritative for at
      // least three minutes. A later `live` state always reopens the imported
      // fixture, which makes the upstream feed authoritative and self-healing.
      const sourceUpdatedAt = Date.parse(match.updated_at || "");
      const completionIsSettled = sourceStatus !== "Completed"
        || local.status === "Completed"
        || (Number.isFinite(sourceUpdatedAt) && Date.now() - sourceUpdatedAt >= 3 * 60 * 1000);
      const status = sourceStatus === "Completed" && !completionIsSettled ? "Live" : sourceStatus;
      const dt = lagosDateTime(match.date_time);
      const liveClock = clock(status === "Live" && sourceStatus === "Completed" ? { ...match, status: "live" } : match);
      const payload = {
        home_score: match.home_score,
        away_score: match.away_score,
        status,
        match_date: dt.date,
        match_time: dt.time,
        venue: match.venue || local.venue,
        livestream_link: match.stream_url || local.livestream_link,
        match_minute: status === "Live" ? (liveClock.minute ?? 0) : (status === "Completed" ? 90 : 0),
        match_period: status === "Live" ? (liveClock.period ?? "Live") : (status === "Completed" ? "Full Time" : "Pre-Match"),
        went_to_pens: match.home_penalties != null || match.away_penalties != null,
        home_score_pens: match.home_penalties,
        away_score_pens: match.away_penalties,
        home_penalty_score: match.home_penalties,
        away_penalty_score: match.away_penalties,
        updated_at: new Date().toISOString(),
      };
      const materiallyChanged = ["home_score", "away_score", "status", "match_date", "match_time", "livestream_link", "match_minute", "match_period"]
        .some((key) => String(local[key] ?? "") !== String((payload as any)[key] ?? ""));
      if (materiallyChanged) {
        await jsonFetch(`${SKOR_URL}/rest/v1/matches?id=eq.${encodeURIComponent(local.id)}`, {
          method: "PATCH", headers: { ...skorHeaders, Prefer: "return=minimal" }, body: JSON.stringify(payload),
        });
        changed.push({ id: local.id, score: `${match.home_score ?? "-"}-${match.away_score ?? "-"}`, status, minute: payload.match_minute });
      }
      if (local.status !== "Completed" && status === "Completed") completedTransition = true;

      await ensureOfficialRoster(tournamentPlayers, local, match);
      lineupsImported += await syncLineup(local, match, tournamentPlayers);

      if (status === "Live" || status === "Completed") {
        const events = await jsonFetch(`${NFAC_URL}/rest/v1/match_events?match_id=eq.${sourceId}&status=eq.confirmed&select=*&order=minute.asc`, { headers: nfacHeaders });
        const existing = await jsonFetch(`${SKOR_URL}/rest/v1/match_events?match_id=eq.${encodeURIComponent(local.id)}&select=*`, { headers: skorHeaders });
        const goalLimits = new Map([[local.home_team_id, Number(match.home_score)], [local.away_team_id, Number(match.away_score)]]);
        const seenGoals = new Map<string, number>();
        const acceptedEvents: any[] = [];
        const newConfirmedEvents: any[] = [];
        const seenLocalEventIds = new Set<string>();
        for (const event of events) {
          const name = playerName(event);
          const teamId = event.team === "home" ? local.home_team_id : local.away_team_id;
          const player = tournamentPlayers.find((p: any) => p.team_id === teamId && normalizedName(p.display_name) === normalizedName(name))
            || await ensureTournamentPlayer(tournamentPlayers, local, teamId, { player_id: event.player_id || event.details?.player_id, name });
          const relatedName = event.details?.assist_player_name || event.details?.related_player_name || null;
          const related = tournamentPlayers.find((p: any) => p.team_id === teamId && normalizedName(p.display_name) === normalizedName(relatedName));
          const eventType = normalizedEventType(event.event_type);
          const isGoal = ["goal", "penalty_goal"].includes(eventType);
          const goalNumber = isGoal ? (seenGoals.get(teamId) || 0) + 1 : 0;
          if (isGoal) seenGoals.set(teamId, goalNumber);
          const limit = goalLimits.get(teamId);
          const isAccepted = !isGoal || !Number.isFinite(limit) || goalNumber <= Math.max(0, Number(limit));
          if (isAccepted) acceptedEvents.push(event);
          const duplicate = existing.find((e: any) => normalizedEventType(e.event_type) === eventType && e.minute === event.minute && (e.player_name || "").toLowerCase() === (name || "").toLowerCase());
          const payload = {
            id: duplicate?.id || `nfac-event-${event.id}`,
            match_id: local.id,
            tournament_id: TOURNAMENT_ID,
            season_id: local.season_id,
            competition_id: local.competition_id,
            team_id: teamId,
            player_id: player?.id || null,
            profile_id: null,
            player_name: name,
            event_type: eventType,
            minute: event.minute,
            related_player_id: related?.id || null,
            related_player_name: relatedName,
            status: isAccepted ? "confirmed" : "rejected",
          };
          seenLocalEventIds.add(payload.id);
          const eventChanged = !duplicate
            || String(duplicate.player_id || "") !== String(payload.player_id || "")
            || String(duplicate.related_player_id || "") !== String(payload.related_player_id || "")
            || String(duplicate.team_id || "") !== String(payload.team_id || "")
            || String(duplicate.event_type || "") !== String(payload.event_type || "")
            || String(duplicate.status || "") !== String(payload.status || "");
          if (eventChanged) {
            await jsonFetch(`${SKOR_URL}/rest/v1/match_events?on_conflict=id`, {
              method: "POST", headers: { ...skorHeaders, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(payload),
            });
          }
          if (!duplicate && isAccepted) newConfirmedEvents.push(event);
        }
        for (const stale of existing.filter((row: any) => String(row.id || "").startsWith("nfac-event-") && !seenLocalEventIds.has(String(row.id)))) {
          if (stale.status !== "rejected") {
            await jsonFetch(`${SKOR_URL}/rest/v1/match_events?id=eq.${encodeURIComponent(stale.id)}`, {
              method: "PATCH", headers: { ...skorHeaders, Prefer: "return=minimal" }, body: JSON.stringify({ status: "rejected" }),
            });
          }
        }
        let reportSlug: string | null = null;
        const priorReport = reportByMatchId.get(local.id);
        if (status === "Completed" && (!priorReport || local.status !== "Completed" || materiallyChanged || newConfirmedEvents.length > 0)) {
          reportSlug = await publishMatchReport(local, match, acceptedEvents);
          reportsPublished.push({ matchId: local.id, slug: reportSlug });
          reportByMatchId.set(local.id, { slug: reportSlug });
        } else if (priorReport) {
          reportSlug = priorReport.slug;
        }
        followerDeliveries.push(...await notifyMatchFollowers(local, match, newConfirmedEvents, status, local.status !== "Completed" ? reportSlug : null));
      }
    }

    // Rebuild NFAC player totals from confirmed SKOR events so public player
    // profiles and leaderboards stay aligned with the match timeline.
    const tournamentEvents = await jsonFetch(`${SKOR_URL}/rest/v1/match_events?tournament_id=eq.${TOURNAMENT_ID}&status=in.(approved,confirmed,verified,published)&select=player_id,related_player_id,event_type`, { headers: skorHeaders });
    for (const player of tournamentPlayers) {
      const playerEvents = tournamentEvents.filter((event: any) => event.player_id === player.id);
      const stats = {
        goals: playerEvents.filter((event: any) => ["goal", "penalty_goal"].includes(normalizedEventType(event.event_type))).length,
        assists: tournamentEvents.filter((event: any) => event.related_player_id === player.id && ["goal", "penalty_goal"].includes(normalizedEventType(event.event_type))).length + playerEvents.filter((event: any) => event.event_type === "assist").length,
        yellow_cards: playerEvents.filter((event: any) => event.event_type === "yellow_card").length,
        red_cards: playerEvents.filter((event: any) => event.event_type === "red_card").length,
        penalties_scored: playerEvents.filter((event: any) => normalizedEventType(event.event_type) === "penalty_goal").length,
      };
      if (Object.entries(stats).some(([key, value]) => Number(player[key] || 0) !== value)) {
        await jsonFetch(`${SKOR_URL}/rest/v1/tournament_players?id=eq.${encodeURIComponent(player.id)}`, {
          method: "PATCH", headers: { ...skorHeaders, Prefer: "return=minimal" }, body: JSON.stringify(stats),
        });
      }
    }

    if (completedTransition) {
      await fetch(`${SKOR_URL}/rest/v1/rpc/recalculate_tournament_standings_db`, {
        method: "POST", headers: skorHeaders, body: JSON.stringify({ p_tournament_id: TOURNAMENT_ID }),
      });
    }
    return Response.json({ success: true, checked: localMatches.length, updated: changed.length, lineupsImported, reportsPublished, followerDeliveries, changed, completedTransition, syncedAt: new Date().toISOString() });
  } catch (error) {
    console.error(error);
    return Response.json({ success: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
});
