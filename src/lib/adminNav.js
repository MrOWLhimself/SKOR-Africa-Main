// Navigation for the /admin control room. Plain data so it can be tested.
// `panels` render inside /admin?tab=<id>. `tools` open their own admin pages.

export const ADMIN_GROUPS = [
  {
    id: "overview",
    label: "Overview",
    panels: [
      { id: "overview", label: "Overview", description: "Exact platform numbers, the review inbox, upcoming fixtures and recent changes.", keywords: "home dashboard inbox kpi" },
      { id: "insights", label: "Platform insights", description: "Tournament engagement, top scorers, sponsor delivery and 30-day traffic.", keywords: "command centre charts sponsors" },
      { id: "analytics", label: "Website analytics", description: "Visitors, sessions, pages, sources, devices and realtime traffic.", keywords: "traffic visitors pages views realtime" },
    ],
    tools: [],
  },
  {
    id: "competitions",
    label: "Competitions",
    panels: [
      { id: "tournaments", label: "Tournaments", description: "Status, organiser, teams and migration of every tournament.", keywords: "events organiser status" },
      { id: "competitions", label: "Competitions", description: "Multi-season competitions: visibility and settings.", keywords: "league seasons" },
      { id: "matches", label: "Matches", description: "Every fixture and result. Unplayed fixtures can be removed here.", keywords: "fixtures results" },
      { id: "teams", label: "Teams", description: "Registrations, approval status and duplicate clean-up.", keywords: "registrations squads" },
    ],
    tools: [
      { label: "Competition registry", to: "/admin/competition-registry", keywords: "create league template" },
      { label: "Competition sync", to: "/admin/competition-sync" },
      { label: "Competition leads", to: "/admin/competition-leads", keywords: "sales pipeline" },
      { label: "Applications", to: "/admin/applications" },
      { label: "Match desk", to: "/admin/match-desk", keywords: "live scoring" },
      { label: "Match analysts", to: "/admin/match-analysts" },
      { label: "Sport engines", to: "/admin/sport-engines" },
      { label: "Sport rules", to: "/admin/sport-rules" },
      { label: "Associations", to: "/admin/associations" },
    ],
  },
  {
    id: "people",
    label: "People & clubs",
    panels: [
      { id: "players", label: "Players", description: "Player profiles, registrations and contact readiness.", keywords: "profiles athletes" },
      { id: "users", label: "Accounts & roles", description: "Accounts, roles, organisers, referees and invites.", keywords: "users admin role invite referee" },
      { id: "verification", label: "Club claims", description: "Club ownership claims and verification requests.", keywords: "verification claim approve" },
      { id: "squadHealth", label: "Squad health", description: "Club squads and players still missing a linked profile.", keywords: "squad club players" },
      { id: "rankingsHall", label: "Rankings & hall of fame", description: "All-time player ranking, club records and hall of fame entries.", keywords: "hall of fame records" },
      { id: "clubSync", label: "Club database sync", description: "Find and clean duplicate or orphaned clubs.", keywords: "duplicates clubs" },
    ],
    tools: [
      { label: "Player verification", to: "/admin/player-verification", inbox: "player_verification" },
      { label: "Player claims", to: "/admin/player-claims", inbox: "player_claims" },
      { label: "Player movement", to: "/admin/player-movement-verification", inbox: "player_movements", keywords: "transfers loans" },
      { label: "Club records", to: "/admin/club-verification", inbox: "club_records", keywords: "external results" },
      { label: "Player identities", to: "/admin/player-identities" },
      { label: "Player repair", to: "/admin/player-repair" },
      { label: "Club & Academy OS", to: "/admin/club-academy-os" },
    ],
  },
  {
    id: "content",
    label: "Content & growth",
    panels: [
      { id: "newsroom", label: "Newsroom", description: "Published stories, drafts, most read and sections.", keywords: "news blog stories" },
      { id: "aiReports", label: "AI reports", description: "Generate match and tournament reports and publish them as stories.", keywords: "report generator" },
      { id: "newsletter", label: "Email & newsletter", description: "Subscribers, campaigns, claim invites and the email log.", keywords: "email campaign subscribers" },
      { id: "seo", label: "SEO", description: "Site metadata and sitemap submission.", keywords: "search google sitemap" },
      { id: "subdomains", label: "Subdomains", description: "Competition subdomains and conflicts.", keywords: "domain url" },
    ],
    tools: [
      { label: "Newsroom CMS", to: "/admin/newsroom", inbox: "news_flagged", keywords: "editor write" },
      { label: "Social desk", to: "/admin/social-desk", keywords: "instagram facebook telegram" },
      { label: "Social metadata", to: "/admin/social-metadata", keywords: "share cards og" },
    ],
  },
  {
    id: "money",
    label: "Money",
    panels: [
      { id: "sponsors", label: "Sponsors & ads", description: "Commercial ad campaigns, rates, packages and sponsor delivery.", keywords: "advertising campaigns" },
      { id: "monetization", label: "Revenue controls", description: "Feature gates, plans, prices, fees and growth spend.", keywords: "plans pricing fees monetization" },
      { id: "subscriptions", label: "Subscriptions", description: "Organiser plans: activate, cancel or add manually.", keywords: "plans billing" },
      { id: "payments", label: "Payments", description: "Paystack payment records.", keywords: "paystack transactions" },
      { id: "commissions", label: "Organiser payouts", description: "Organiser subaccounts and platform fee split.", keywords: "commission payout subaccount" },
      { id: "paystack", label: "Paystack keys", description: "Payment provider configuration.", keywords: "integration keys" },
    ],
    tools: [
      { label: "Ads manager", to: "/admin/ads", keywords: "adsense" },
      { label: "Club commercial", to: "/admin/club-commercial" },
      { label: "Print orders", to: "/admin/print-orders", inbox: "print_orders", keywords: "certificates" },
    ],
  },
  {
    id: "platform",
    label: "Platform",
    panels: [
      { id: "systems", label: "Systems directory", description: "Every SKOR system and where to manage it.", keywords: "directory links" },
    ],
    tools: [
      { label: "System health", to: "/admin/system-health" },
      { label: "Integrity & operations", to: "/admin/integrity-operations" },
      { label: "Data consistency", to: "/admin/data-consistency" },
      { label: "Data repair", to: "/admin/data-repair", inbox: "data_corrections" },
      { label: "Club data repair", to: "/admin/club-data-repair" },
      { label: "Security centre", to: "/admin/security" },
      { label: "Production readiness", to: "/admin/production-readiness" },
      { label: "Africa readiness", to: "/admin/africa-readiness" },
      { label: "Network intelligence", to: "/admin/network-intelligence" },
      { label: "Player rating engine", to: "/admin/player-rating-engine" },
    ],
  },
];

// Old /admin?tab= values that still arrive from bookmarks and other pages.
export const LEGACY_TABS = { command: "overview", events: "tournaments", blog: "newsroom" };

export const ALL_PANELS = ADMIN_GROUPS.flatMap((g) => g.panels.map((p) => ({ ...p, group: g.id, groupLabel: g.label })));
export const ALL_TOOLS = ADMIN_GROUPS.flatMap((g) => g.tools.map((t) => ({ ...t, group: g.id, groupLabel: g.label })));

export function resolveAdminTab(raw) {
  const id = LEGACY_TABS[raw] || raw || "overview";
  return ALL_PANELS.some((p) => p.id === id) ? id : "overview";
}

export function searchAdmin(query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  const hit = (text) => words.every((w) => text.includes(w));
  const panels = ALL_PANELS.filter((p) => hit(`${p.label} ${p.description} ${p.keywords || ""} ${p.groupLabel}`.toLowerCase())).map((p) => ({ type: "panel", ...p }));
  const tools = ALL_TOOLS.filter((t) => hit(`${t.label} ${t.keywords || ""} ${t.groupLabel} ${t.to}`.toLowerCase())).map((t) => ({ type: "tool", ...t }));
  return [...panels, ...tools].slice(0, 12);
}
