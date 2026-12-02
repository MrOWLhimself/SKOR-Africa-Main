export const safeNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const sortStandings = (rows = []) => [...rows].sort((a, b) =>
  safeNumber(b.points) - safeNumber(a.points) ||
  safeNumber(b.goal_difference) - safeNumber(a.goal_difference) ||
  safeNumber(b.goals_for) - safeNumber(a.goals_for) ||
  safeNumber(a.goals_against) - safeNumber(b.goals_against) ||
  String(a.team_name || a.name || '').localeCompare(String(b.team_name || b.name || ''))
);

export const calculateTeamPowerScore = (standing = {}) => {
  const points = safeNumber(standing.points);
  const played = Math.max(safeNumber(standing.played), 1);
  const wins = safeNumber(standing.won);
  const gd = safeNumber(standing.goal_difference);
  const gf = safeNumber(standing.goals_for);
  const ga = safeNumber(standing.goals_against);
  const ppg = points / played;
  return Math.round((ppg * 28) + (wins * 4) + (gd * 2.5) + (gf * 1.2) - (ga * 0.8));
};

export const rankPlayers = (players = [], type = 'goals') => {
  const keyMap = {
    goals: ['goals', 'assists', 'appearances'],
    assists: ['assists', 'goals', 'appearances'],
    mvp: ['mvp_awards', 'goals', 'assists'],
    discipline: ['yellow_cards', 'red_cards', 'appearances'],
    appearances: ['appearances', 'goals', 'assists'],
  };
  const keys = keyMap[type] || keyMap.goals;
  return [...players].sort((a, b) => {
    for (const key of keys) {
      const diff = safeNumber(b[key]) - safeNumber(a[key]);
      if (diff !== 0) return diff;
    }
    return String(a.full_name || a.name || '').localeCompare(String(b.full_name || b.name || ''));
  });
};

export const getFormString = (standing = {}) => {
  if (standing.form && typeof standing.form === 'string') return standing.form.toUpperCase().slice(0, 5);
  const wins = Math.min(safeNumber(standing.won), 5);
  const draws = Math.min(safeNumber(standing.drawn), Math.max(0, 5 - wins));
  const losses = Math.max(0, 5 - wins - draws);
  return `${'W'.repeat(wins)}${'D'.repeat(draws)}${'L'.repeat(losses)}` || '-----';
};

export const formatCurrency = (amount = 0) => `₦${safeNumber(amount).toLocaleString()}`;
