// Setup steps an organiser goes through before a competition is live. Pure, so it can be unit tested.
// Returns null for competitions that are already playing or finished (nothing left to set up).
export function setupSteps({ hasSeason = false, teams = 0, fixtures = 0, played = false, ended = false } = {}) {
  if (ended || played) return null;
  const list = [
    { key: "season", label: "Create the season", done: hasSeason, action: "Create the season", section: "seasons" },
    { key: "teams", label: "Add at least 2 teams", done: hasSeason && teams >= 2, hint: teams ? `${teams} so far` : "", action: "Add teams", section: "people" },
    { key: "fixtures", label: "Create the fixtures", done: hasSeason && fixtures > 0, hint: fixtures ? `${fixtures} fixtures` : "", action: "Create fixtures", section: "fixtures" },
    { key: "play", label: "Play the first match", done: false, action: "Open match day", section: "matchday" },
  ];
  return { list, done: list.every((s) => s.done) };
}
