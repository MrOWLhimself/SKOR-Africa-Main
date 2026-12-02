export const SPORTS = [
  "Football", "Futsal", "Basketball", "Volleyball", "Tennis",
  "Table Tennis", "Athletics", "EA Sports FC", "Free Fire", "MOBA",
  "Handball", "Badminton", "Chess", "Ayo", "Taekwondo", "Swimming", "Boxing",
  "Judo", "Karate", "Wrestling", "Hockey", "Rugby", "Cricket", "Baseball / Softball",
  "Cycling", "Weightlifting", "Archery", "Shooting", "Gymnastics", "Rowing / Canoe",
  "Beach Volleyball", "Basketball 3x3", "Scrabble", "Other"
];

export const TOURNAMENT_FORMATS = ["League", "Group + Knockout", "League + Knockout", "Knockout", "Round Robin", "Round Robin + Knockout"];

export const TOURNAMENT_STATUSES = ["Open", "Live", "Ended"];

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo",
  "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers",
  "Sokoto", "Taraba", "Yobe", "Zamfara"
];

export const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Guard", "Center", "Other"];

export const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || "toyosolaamuludun@gmail.com";

export const SPORT_ICONS = {
  "Football": "⚽", "Futsal": "⚽", "Basketball": "🏀", "Volleyball": "🏐",
  "Tennis": "🎾", "Table Tennis": "🏓", "Athletics": "🏃", "EA Sports FC": "🎮",
  "Free Fire": "🔥", "MOBA": "🎮", "Handball": "🤾", "Other": "🏆",
  "Badminton": "🏸", "Chess": "♟️", "Ayo": "🟤", "Taekwondo": "🥋", "Swimming": "🏊",
  "Boxing": "🥊", "Judo": "🥋", "Karate": "🥋", "Wrestling": "🤼", "Hockey": "🏑",
  "Rugby": "🏉", "Cricket": "🏏", "Baseball / Softball": "⚾", "Cycling": "🚴",
  "Weightlifting": "🏋️", "Archery": "🏹", "Shooting": "🎯", "Gymnastics": "🤸",
  "Rowing / Canoe": "🚣", "Beach Volleyball": "🏐", "Basketball 3x3": "🏀", "Scrabble": "🔤"
};

export const SPORT_SLUGS = {
  "Football": "football", "Futsal": "futsal", "Basketball": "basketball", "Volleyball": "volleyball",
  "Tennis": "tennis", "Table Tennis": "table-tennis", "Athletics": "athletics", "EA Sports FC": "ea-sports-fc",
  "Free Fire": "free-fire", "MOBA": "moba", "Handball": "handball", "Other": "other",
  "Badminton": "badminton", "Chess": "chess", "Ayo": "ayo", "Taekwondo": "taekwondo",
  "Swimming": "swimming", "Boxing": "boxing", "Judo": "judo", "Karate": "karate",
  "Wrestling": "wrestling", "Hockey": "hockey", "Rugby": "rugby", "Cricket": "cricket",
  "Baseball / Softball": "baseball-softball", "Cycling": "cycling", "Weightlifting": "weightlifting",
  "Archery": "archery", "Shooting": "shooting", "Gymnastics": "gymnastics",
  "Rowing / Canoe": "rowing-canoe", "Beach Volleyball": "beach-volleyball",
  "Basketball 3x3": "basketball-3x3", "Scrabble": "scrabble"
};

export const STATUS_COLORS = {
  "Draft": "bg-muted text-muted-foreground",
  "Open": "bg-primary/20 text-primary",
  "Live": "bg-red-500/20 text-red-400",
  "Ended": "bg-muted text-muted-foreground"
};

export function formatCurrency(amount, currencyCode, locale = "en") {
  const n = Number(amount || 0);
  if (!currencyCode) return new Intl.NumberFormat(locale).format(n);
  try { return new Intl.NumberFormat(locale, { style: "currency", currency: currencyCode, maximumFractionDigits: 2 }).format(n); }
  catch { return `${currencyCode} ${new Intl.NumberFormat(locale).format(n)}`; }
}
// Legacy Nigerian records can still call this until their stored currency is migrated.
export function formatNaira(amount) { return formatCurrency(amount, "NGN", "en-NG"); }

export function getInitials(name) {
  if (!name) return "?";
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

export function generateSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// ─── Global match date/time sort ─────────────────────────────────────────────
// Canonical helper: date-first, then time, then round, then created_date.
// Matches without date/time sort to the end.
// Usage: import { sortMatchesByDateTime, sortMatchesBySchedule } from "@/lib/constants";

export const getMatchTimestampForSort = (match) => {
  // 1. Try a single ISO datetime field
  const raw =
    match.kickoff_time ||
    match.scheduled_time ||
    match.date_time ||
    match.kickoff ||
    "";
  if (raw) {
    const parsed = new Date(raw).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }

  // 2. Combine separate date + time fields
  const date = match.match_date || match.date || match.kickoff_date || "";
  const time = match.match_time || match.time || match.kickoff_time_only || match.match_time_only || "";

  if (date && time) {
    const parsed = new Date(`${date}T${time}`).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }

  // 3. Date only
  if (date) {
    const parsed = new Date(date).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }

  return Number.POSITIVE_INFINITY;
};

// Date-first sort (canonical — use this everywhere)
export const sortMatchesByDateTime = (matches = []) => {
  return [...matches].sort((a, b) => {
    const timeA = getMatchTimestampForSort(a);
    const timeB = getMatchTimestampForSort(b);
    if (timeA !== timeB) return timeA - timeB;

    const roundA = Number(a.matchday || a.round || a.round_number || 0);
    const roundB = Number(b.matchday || b.round || b.round_number || 0);
    if (roundA !== roundB) return roundA - roundB;

    return new Date(a.created_date || 0) - new Date(b.created_date || 0);
  });
};

// Legacy alias kept for backward compatibility — rounds used as secondary grouping
export const sortMatchesBySchedule = (matches = []) => sortMatchesByDateTime(matches);
