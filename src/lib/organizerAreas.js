// Organiser workspace areas (v343). The 26 old tabs are grouped by job so organisers see six areas instead of
// one long row. Tab ids stay the same, so old links such as ?section=certificates keep working.
export const ORGANIZER_AREAS = [
  { id: 'today', label: 'Today', hint: 'What needs you now', tabs: ['overview'] },
  { id: 'teams', label: 'Teams', hint: 'Registrations, squads, payments, transfers', tabs: ['people', 'registrations', 'payments', 'transfers', 'seasons'] },
  { id: 'matches', label: 'Matches', hint: 'Fixtures, match day, referees, discipline', tabs: ['fixtures', 'matchday', 'match-data', 'referees', 'discipline'] },
  { id: 'publicity', label: 'Publicity', hint: 'Share cards, media, team of the week, polls, sponsors, live stream overlay', tabs: ['cards', 'media', 'totw', 'polls', 'campaigns', 'cast'] },
  { id: 'awards', label: 'Awards', hint: 'Standings, award winners, certificates, history', tabs: ['standings', 'certificates', 'hof', 'history'] },
  { id: 'settings', label: 'Settings', hint: 'Competition details, staff, analytics', tabs: ['site-settings', 'analytics'] },
  { id: 'fans', label: 'Fan features', hint: 'Fan League, predictions, fantasy, banter, fan sponsors', tabs: ['fan-league', 'predictions', 'fantasy', 'banter', 'fan-sponsors'], optional: true },
];

export const FAN_TABS = ORGANIZER_AREAS.find(a => a.id === 'fans').tabs;

export function areaForTab(tab) {
  return ORGANIZER_AREAS.find(area => area.tabs.includes(tab)) || ORGANIZER_AREAS[0];
}

const fanKey = id => `skor-org-fan-features:${id || 'default'}`;

// Fan features are hidden from the menu until the organiser switches them on (saved on this device).
export function readFanFeatures(competitionId) {
  try { return localStorage.getItem(fanKey(competitionId)) === 'on'; } catch { return false; }
}

export function writeFanFeatures(competitionId, on) {
  try { localStorage.setItem(fanKey(competitionId), on ? 'on' : 'off'); } catch { /* storage blocked */ }
}

export function visibleAreas(fanFeaturesOn) {
  return ORGANIZER_AREAS.filter(area => !area.optional || fanFeaturesOn);
}
