import { skor } from "@/api/skorClient";
import { archiveSeasonToHistory as archiveSeasonWithHistoryEngine } from "@/lib/historyEngine";
import { buildCanonicalTournamentPlayerPayload } from "@/lib/playerIdentity";

export const normaliseStatus = (status = "") => String(status || "").toLowerCase();
export const isActiveSquadStatus = (status = "") => {
  const s = normaliseStatus(status);
  return !s || s === "active" || s === "confirmed";
};

const safe = async (promise, fallback = []) => {
  try { return await promise; } catch { return fallback; }
};

const nairaToKobo = (amount) => Math.round(Number(amount || 0) * 100);
const slugify = (value = "") => String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function copyClubSquadToTournamentPlayers({
  clubId,
  teamId,
  tournamentId,
  seasonId = "",
  competitionId = "",
  limit = 35,
}) {
  if (!clubId || !teamId || !tournamentId) return { copied: 0, skipped: 0 };

  const [squad, existing] = await Promise.all([
    safe(skor.entities.TeamPlayer.filter({ club_id: clubId }, "jersey_number", 300), []),
    safe(skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId, team_id: teamId }, "jersey_number", 300), []),
  ]);

  const existingKeys = new Set(existing.map((p) =>
    p.team_player_id || p.profile_id || p.player_email || `${String(p.display_name || "").toLowerCase()}:${p.jersey_number || ""}`
  ).filter(Boolean));

  let copied = 0;
  let skipped = 0;
  for (const p of squad.filter((item) => isActiveSquadStatus(item.status)).slice(0, limit)) {
    const key = p.id || p.profile_id || p.player_email || `${String(p.display_name || "").toLowerCase()}:${p.jersey_number || ""}`;
    if (existingKeys.has(key)) { skipped += 1; continue; }
    const payload = await buildCanonicalTournamentPlayerPayload({
      tournament_id: tournamentId,
      season_id: seasonId || null,
      competition_id: competitionId || null,
      club_id: clubId || null,
      team_id: teamId,
      team_player_id: p.id || null,
      player_id: p.player_id || null,
      profile_id: p.profile_id || null,
      display_name: p.display_name || p.name || "Player",
      photo_url: p.photo_url || null,
      position: p.position || "Other",
      jersey_number: Number(p.jersey_number) || null,
      player_email: p.player_email || p.email || null,
      player_phone: p.player_phone || p.whatsapp_number || null,
      goals: 0, assists: 0, appearances: 0, yellow_cards: 0, red_cards: 0, clean_sheets: 0, motm_awards: 0,
      status: "pending_approval",
      registration_status: "submitted",
      source: "approved_permanent_club_roster",
    });
    await skor.entities.TournamentPlayer.create(payload);
    existingKeys.add(key);
    copied += 1;
  }
  return { copied, skipped };
}

export async function ensureStanding({ tournamentId, teamId, teamName }) {
  if (!tournamentId || !teamId) return null;
  const existing = await safe(skor.entities.Standing.filter({ tournament_id: tournamentId, team_id: teamId }, "", 1), []);
  if (existing[0]) return existing[0];
  return skor.entities.Standing.create({ tournament_id: tournamentId, team_id: teamId, team_name: teamName || "Team" });
}

export async function ensureTeamRegistration({
  club,
  team,
  tournament,
  season = null,
  competition = null,
  user = null,
  status = null,
  paymentStatus = null,
}) {
  const clubId = club?.id || team?.club_id || "";
  const teamId = team?.id || "";
  const tournamentId = tournament?.id || season?.tournament_id || team?.tournament_id || "";
  const seasonId = season?.id || tournament?.season_id || team?.season_id || "";
  const competitionId = competition?.id || season?.competition_id || tournament?.competition_id || team?.competition_id || "";

  const candidates = [];
  if (clubId && tournamentId) candidates.push(skor.entities.TeamRegistration.filter({ club_id: clubId, tournament_id: tournamentId }, "", 1));
  if (teamId) candidates.push(skor.entities.TeamRegistration.filter({ team_id: teamId }, "", 1));
  if (clubId && seasonId) candidates.push(skor.entities.TeamRegistration.filter({ club_id: clubId, season_id: seasonId }, "", 1));

  const foundGroups = await Promise.all(candidates.map((p) => safe(p, [])));
  const existing = foundGroups.flat()[0];

  const amountDue = Number(season?.registration_fee ?? tournament?.registration_fee ?? team?.amount_due ?? 0) || 0;
  const payload = {
    club_id: clubId || null,
    team_id: teamId || null,
    tournament_id: tournamentId || null,
    season_id: seasonId || null,
    competition_id: competitionId || null,
    display_name: club?.name || team?.name || "Team",
    team_name: club?.name || team?.name || "Team",
    club_name: club?.name || team?.name || "Team",
    tournament_name: tournament?.name || season?.display_name || season?.name || "",
    competition_name: competition?.name || tournament?.competition_name || "",
    season_year: season?.year || null,
    manager_user_id: user?.id || team?.manager_user_id || "",
    manager_email: user?.email || team?.manager_email || team?.payer_email || "",
    captain_name: user?.full_name || team?.captain_name || user?.email || "",
    captain_whatsapp: user?.phone || team?.captain_whatsapp || "",
    registration_status: status || team?.registration_status || (amountDue > 0 ? "Pending" : "Confirmed"),
    payment_status: paymentStatus || (amountDue > 0 ? "pending" : "paid"),
    amount_due_kobo: nairaToKobo(amountDue),
    amount_paid_kobo: nairaToKobo(team?.amount_paid || 0),
  };

  if (existing?.id) {
    await skor.entities.TeamRegistration.update(existing.id, payload);
    return { ...existing, ...payload };
  }
  return skor.entities.TeamRegistration.create(payload);
}

export async function ensureClubSeasonMembership({ club, season, competition, team, user }) {
  if (!club?.id || !season?.id || !competition?.id || !skor.entities.ClubSeasonMembership) return null;
  const existing = await safe(skor.entities.ClubSeasonMembership.filter({ club_id: club.id, season_id: season.id }, "", 1), []);
  const amountDue = Number(season.registration_fee || 0);
  const payload = {
    club_id: club.id,
    season_id: season.id,
    competition_id: competition.id,
    team_id: team?.id || null,
    status: amountDue > 0 ? "Pending" : "Confirmed",
    amount_due: amountDue,
    amount_paid: Number(team?.amount_paid || 0),
    captain_name: user?.full_name || user?.email || "",
    payer_email: user?.email || "",
  };
  if (existing[0]?.id) {
    await skor.entities.ClubSeasonMembership.update(existing[0].id, payload);
    return { ...existing[0], ...payload };
  }
  return skor.entities.ClubSeasonMembership.create(payload);
}

export async function registerClubForTournamentFlow({ club, user, tournament, season = null, competition = null, squadLimit = 35 }) {
  const tournamentId = tournament?.id || season?.tournament_id;
  if (!club?.id || !tournamentId) throw new Error("Missing club or tournament record.");

  const existingTeams = await safe(skor.entities.Team.filter({ tournament_id: tournamentId }, "", 300), []);
  let team = existingTeams.find((t) => t.club_id === club.id);
  if (!team) {
    const amountDue = Number(season?.registration_fee ?? tournament?.registration_fee ?? 0) || 0;
    team = await skor.entities.Team.create({
      tournament_id: tournamentId,
      season_id: season?.id || tournament?.season_id || null,
      competition_id: competition?.id || season?.competition_id || tournament?.competition_id || null,
      name: club.name,
      logo_url: club.logo_url || null,
      club_id: club.id,
      captain_name: user?.full_name || user?.email || "",
      captain_whatsapp: user?.phone || "",
      manager_email: user?.email || "",
      manager_user_id: user?.id || "",
      payer_email: user?.email || "",
      amount_due: amountDue,
      amount_paid: 0,
      registration_status: amountDue > 0 ? "Pending" : "Confirmed",
    });
  }

  await ensureStanding({ tournamentId, teamId: team.id, teamName: club.name });
  const registration = await ensureTeamRegistration({ club, team, tournament: { ...tournament, id: tournamentId }, season, competition, user });
  await ensureClubSeasonMembership({ club, season, competition, team, user });
  // V70 core flow deliberately does not auto-copy the permanent club roster.
  // Registration establishes the club/team entry only; the manager explicitly
  // selects the competition squad after the club is approved. This keeps one
  // permanent player identity and one competition participation row per player.
  const squadSync = { copied: 0, skipped: 0, deferred: true };
  if (registration?.id && !registration.squad_submission_status) {
    await safe(skor.entities.TeamRegistration.update(registration.id, {
      squad_submission_status: "not_submitted",
      submitted_players_count: 0,
      players_submitted_at: null,
    }), null);
  }

  return { team, registration, squadSync, alreadyRegistered: !!existingTeams.find((t) => t.club_id === club.id) };
}

export async function registerNewTeamForTournamentFlow({ form, user, tournament, season = null, competition = null, playerProfile = null }) {
  const tournamentId = tournament?.id || season?.tournament_id;
  if (!tournamentId) throw new Error("Missing tournament record.");
  const fee = Number(season?.registration_fee ?? tournament?.registration_fee ?? 0) || 0;
  const clubSlug = slugify(form.name || "team");
  const existingClubs = await safe(skor.entities.Club.filter({ slug: clubSlug }, "", 5), []);
  let club = existingClubs.find(c => c.manager_email === user?.email || c.owner_email === user?.email || String(c.name || "").toLowerCase() === String(form.name || "").toLowerCase());
  if (!club) {
    club = await skor.entities.Club.create({
      name: form.name,
      slug: clubSlug,
      subdomain: clubSlug,
      description: [form.colors && `Colours: ${form.colors}`, form.home_town && `Home: ${form.home_town}`].filter(Boolean).join(" | "),
      owner_email: user?.email || form.payer_email || "",
      owner_user_id: user?.id || "",
      manager_email: user?.email || form.payer_email || "",
      claim_status: "claimed",
      is_public: true,
    });
  }
  const team = await skor.entities.Team.create({
    tournament_id: tournamentId,
    season_id: season?.id || tournament?.season_id || null,
    competition_id: competition?.id || season?.competition_id || tournament?.competition_id || null,
    name: form.name,
    club_id: club.id,
    captain_name: form.captain_name,
    captain_whatsapp: form.captain_whatsapp || playerProfile?.whatsapp || "",
    payer_email: form.payer_email || user?.email || "",
    manager_email: user?.email || form.payer_email || "",
    manager_user_id: user?.id || "",
    description: [form.colors && `Colours: ${form.colors}`, form.home_town && `Home: ${form.home_town}`].filter(Boolean).join(" | "),
    amount_due: fee,
    amount_paid: 0,
    registration_status: fee > 0 ? "Pending" : "Confirmed",
  });
  await ensureStanding({ tournamentId, teamId: team.id, teamName: form.name });
  await ensureTeamRegistration({ club, team, tournament: { ...tournament, id: tournamentId }, season, competition, user, status: team.registration_status });
  await ensureClubSeasonMembership({ club, season, competition, team, user });
  return team;
}

export async function archiveSeasonToHistory({ season, competition, championForm = {}, teams = [], standings = [], matches = [], tournamentPlayers = [], events = [], user = null }) {
  return archiveSeasonWithHistoryEngine({
    season,
    competition,
    championForm,
    teams,
    standings,
    matches,
    tournamentPlayers,
    events,
    user,
  });
}
