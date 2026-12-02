import { format, isToday, isTomorrow, isYesterday, parseISO } from "date-fns";

export const MATCH_STATUS = {
  LIVE: "Live",
  COMPLETED: "Completed",
  SCHEDULED: "Scheduled",
  UPCOMING: "Upcoming",
  CANCELLED: "Cancelled",
  POSTPONED: "Postponed",
};

export function normalizeStatus(status) {
  const value = String(status || "").toLowerCase();
  if (["live", "in progress", "in_progress", "ongoing", "active", "half time", "half-time", "halftime"].includes(value)) return MATCH_STATUS.LIVE;
  if (["completed", "finished", "ended", "full time", "full_time", "ft"].includes(value)) return MATCH_STATUS.COMPLETED;
  if (["cancelled", "canceled"].includes(value)) return MATCH_STATUS.CANCELLED;
  if (["postponed"].includes(value)) return MATCH_STATUS.POSTPONED;
  if (["scheduled", "upcoming", "not started"].includes(value)) return MATCH_STATUS.SCHEDULED;
  return String(status || "Unknown");
}

export function getMatchDate(match) {
  return match?.match_date || match?.date || match?.kickoff_time || match?.created_date || null;
}

export function getMatchTimestamp(match) {
  const raw = getMatchDate(match);
  if (!raw) return 0;
  const hasTime = typeof raw === "string" && /T\d{2}:\d{2}/.test(raw);
  const kickoff = match?.match_time || match?.time || match?.kickoff_time_only;
  const date = typeof raw === "string" ? new Date(!hasTime && kickoff ? `${raw}T${kickoff}+01:00` : (!hasTime ? `${raw}T23:59:59+01:00` : raw)) : raw;
  const time = date?.getTime?.();
  return Number.isFinite(time) ? time : 0;
}

export function isUpcomingMatch(match,now=new Date()){
 const date=String(getMatchDate(match)||'').slice(0,10);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 if(!date||date<today)return false;
 const kickoff=match?.match_time||match?.time||match?.kickoff_time_only;
 if(!kickoff&&!/T\d{2}:\d{2}/.test(String(getMatchDate(match))))return true;
 return getMatchTimestamp(match)>=now.getTime();
}

export function formatMatchDate(match) {
  const raw = getMatchDate(match);
  if (!raw) return "Date TBC";
  try {
    const kickoff = match?.match_time || match?.time || match?.kickoff_time_only;
    if (!kickoff && typeof raw === "string" && !raw.includes("T")) return `${format(parseISO(raw), "EEE, MMM d")} • Time TBC`;
    const date = typeof raw === "string" ? parseISO(!raw.includes("T") && kickoff ? `${raw}T${kickoff}` : raw) : raw;
    if (isToday(date)) return `Today • ${format(date, "h:mm a")}`;
    if (isTomorrow(date)) return `Tomorrow • ${format(date, "h:mm a")}`;
    if (isYesterday(date)) return `Yesterday • ${format(date, "h:mm a")}`;
    return format(date, "EEE, MMM d • h:mm a");
  } catch {
    return "Date TBC";
  }
}

export function getTeamName(match, side) {
  const prefix = side === "home" ? "home" : "away";
  return match?.[`${prefix}_team_name`] || match?.[`${prefix}_team`] || match?.[`${prefix}TeamName`] || (side === "home" ? "Home Team" : "Away Team");
}

export function getTeamLogo(match, side) {
  const prefix = side === "home" ? "home" : "away";
  return match?.[`${prefix}_team_logo`] || match?.[`${prefix}_logo_url`] || match?.[`${prefix}TeamLogo`] || "";
}

export function getScore(match, side) {
  const prefix = side === "home" ? "home" : "away";
  const score = match?.[`${prefix}_score`];
  return score === undefined || score === null || score === "" ? 0 : Number(score) || 0;
}

export function getCompetitionName(match, tournamentsById = {}, competitionsById = {}) {
  if(match?.waug_event_id)return 'WAUG 2026'+(match.sport?' · '+match.sport:'');
  const tournament = tournamentsById[match?.tournament_id];
  const competition = competitionsById[match?.competition_id || tournament?.competition_id];
  return competition?.name || tournament?.name || match?.competition_name || match?.tournament_name || "Independent Match";
}

export function getMatchHref(match) {
  if(match?.waug_event_id)return `/matches/${match.id}?games=waug-2026`;
  if (match?.single_match_event_id || match?.event_type === "single_match") {
    return `/match-event?id=${match.single_match_event_id || match.id}`;
  }
  const params = new URLSearchParams();
  if (match?.id) params.set("match", match.id);
  if (match?.tournament_id) params.set("tournament", match.tournament_id);
  return `/match-day?${params.toString()}`;
}

export function bucketMatches(matches,now=new Date()) {
  return {
    live: matches.filter(m => normalizeStatus(m.status) === MATCH_STATUS.LIVE),
    upcoming: matches.filter(m => [MATCH_STATUS.SCHEDULED, MATCH_STATUS.UPCOMING].includes(normalizeStatus(m.status)) && isUpcomingMatch(m,now)),
    results: matches.filter(m => normalizeStatus(m.status) === MATCH_STATUS.COMPLETED),
  };
}

export function sortMatchesForTab(matches, tab) {
  const copy = [...matches];
  if (tab === "results") return copy.sort((a, b) => getMatchTimestamp(b) - getMatchTimestamp(a));
  return copy.sort((a, b) => (getMatchTimestamp(a)||Infinity) - (getMatchTimestamp(b)||Infinity));
}

export function getMatchSearchText(match, tournamentsById = {}, competitionsById = {}) {
  return [
    getTeamName(match, "home"),
    getTeamName(match, "away"),
    getCompetitionName(match, tournamentsById, competitionsById),
    match?.venue,
    match?.round,
    match?.stage,
    match?.group_name,
  ].filter(Boolean).join(" ").toLowerCase();
}
