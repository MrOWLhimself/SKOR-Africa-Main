export const COMPETITION_LIFECYCLE = ["Draft", "Open", "Live", "Completed"];

const aliases = {
  draft: "Draft", private: "Draft", setup: "Draft",
  open: "Open", upcoming: "Open", registration_open: "Open", "registration open": "Open",
  live: "Live", active: "Live", ongoing: "Live", "in progress": "Live",
  completed: "Completed", complete: "Completed", ended: "Completed", end: "Completed", closed: "Completed", finished: "Completed", archived: "Completed",
};

export function normalizeCompetitionStatus(status, fallback = "Draft") {
  return aliases[String(status || "").trim().toLowerCase()] || fallback;
}

export function nextCompetitionStatus(status) {
  const current = normalizeCompetitionStatus(status);
  return COMPETITION_LIFECYCLE[COMPETITION_LIFECYCLE.indexOf(current) + 1] || null;
}

export function isCompletedCompetition(status) {
  return normalizeCompetitionStatus(status) === "Completed";
}
