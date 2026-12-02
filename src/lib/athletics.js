// Athletics discipline constants and utilities

export const TRACK_EVENTS = [
  "60m", "100m", "200m", "400m",
  "800m", "1500m", "3000m", "5000m", "10000m",
  "60m Hurdles", "100m Hurdles", "110m Hurdles", "400m Hurdles",
  "2000m Steeplechase", "3000m Steeplechase",
  "4×100m Relay", "4×200m Relay", "4×400m Relay", "Sprint Medley Relay", "Distance Medley Relay"
];

export const FIELD_JUMP_EVENTS = ["Long Jump", "Triple Jump", "High Jump", "Pole Vault"];
export const FIELD_THROW_EVENTS = ["Shot Put", "Discus Throw", "Hammer Throw", "Javelin Throw", "Weight Throw"];
export const ROAD_EVENTS = ["5km", "10km", "Half Marathon", "Marathon", "Race Walk"];
export const COMBINED_EVENTS = ["Pentathlon", "Heptathlon", "Decathlon"];

export const RELAY_DISCIPLINES = ["4×100m Relay", "4×200m Relay", "4×400m Relay", "Sprint Medley Relay", "Distance Medley Relay"];
export const VERTICAL_JUMP_DISCIPLINES = ["High Jump", "Pole Vault"];
export const HORIZONTAL_JUMP_DISCIPLINES = ["Long Jump", "Triple Jump"];

export const WIND_REQUIRED_DISCIPLINES = [
  "60m", "100m", "200m", "Long Jump", "Triple Jump",
  "60m Hurdles", "100m Hurdles", "110m Hurdles"
];

export const EVENT_CATEGORY_MAP = {
  track: [...TRACK_EVENTS.filter(e => !RELAY_DISCIPLINES.includes(e))],
  relay: RELAY_DISCIPLINES,
  field_horizontal: [...HORIZONTAL_JUMP_DISCIPLINES, ...FIELD_THROW_EVENTS],
  field_vertical: VERTICAL_JUMP_DISCIPLINES,
  road: ROAD_EVENTS,
  combined: COMBINED_EVENTS,
};

export function getDisciplineCategory(discipline) {
  for (const [cat, disciplines] of Object.entries(EVENT_CATEGORY_MAP)) {
    if (disciplines.includes(discipline)) return cat;
  }
  return "track";
}

export function getResultType(discipline) {
  if (VERTICAL_JUMP_DISCIPLINES.includes(discipline)) return "height";
  if ([...HORIZONTAL_JUMP_DISCIPLINES, ...FIELD_THROW_EVENTS].includes(discipline)) return "distance";
  return "time";
}

// Format seconds → display string
export function formatTime(seconds) {
  if (!seconds || isNaN(seconds)) return "";
  if (seconds < 60) return seconds.toFixed(2);
  if (seconds < 600) {
    const m = Math.floor(seconds / 60);
    const s = (seconds % 60).toFixed(2).padStart(5, "0");
    return `${m}:${s}`;
  }
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

// Parse typed time string → seconds
export function parseTimeInput(raw, discipline) {
  const s = raw.replace(/[^\d]/g, "");
  if (!s) return null;
  // Sprint: 1082 → 10.82s
  if (s.length <= 5 && !discipline?.includes("00m") || discipline === "100m" || discipline === "200m" || discipline === "60m") {
    return parseFloat(s.slice(0, -2) + "." + s.slice(-2));
  }
  // Middle: 14823 → 1:48.23
  if (s.length === 5) {
    return parseInt(s[0]) * 60 + parseFloat(s.slice(1, 3) + "." + s.slice(3));
  }
  // Just do best effort
  return parseFloat(raw) || null;
}

// Format cm → display
export function formatDistance(cm) {
  if (!cm) return "";
  return (cm / 100).toFixed(2) + "m";
}

export function formatHeight(cm) {
  if (!cm) return "";
  return (cm / 100).toFixed(2) + "m";
}

// Points system presets
export const POINTS_PRESETS = {
  "IAAF Standard": [10, 8, 6, 5, 4, 3, 2, 1],
  "School Games": [8, 6, 5, 4, 3, 2, 1, 0],
  "Custom": [10, 8, 6, 5, 4, 3, 2, 1],
};

export const POSITION_MEDALS = {
  1: "🥇", 2: "🥈", 3: "🥉"
};

export const SPECIAL_CODES = ["DNS", "DNF", "DQ", "NM"];

export const GENDER_OPTIONS = [
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
  { value: "mixed", label: "Mixed" },
];

export const AGE_GROUP_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "u20", label: "Under 20" },
  { value: "u18", label: "Under 18" },
  { value: "u16", label: "Under 16" },
  { value: "masters", label: "Masters (35+)" },
];

export function buildEventName(gender, discipline, ageGroup) {
  const g = gender === "men" ? "Men's" : gender === "women" ? "Women's" : "Mixed";
  const ag = ageGroup && ageGroup !== "open" ? ` ${ageGroup.toUpperCase()}` : "";
  return `${g} ${discipline}${ag}`;
}