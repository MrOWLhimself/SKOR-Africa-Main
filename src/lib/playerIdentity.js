
import { skor } from "@/api/skorClient";

const safe = async (promise, fallback = null) => {
  try {
    return await promise;
  } catch (error) {
    console.warn("[playerIdentity]", error?.message || error);
    return fallback;
  }
};

export const normalizePlayerName = (value = "") =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

const first = (rows) => Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

export async function findPlayerProfile({ profile_id, user_id, email, full_name, display_name } = {}) {
  if (!skor.entities.PlayerProfile?.filter) return null;

  if (profile_id) {
    const byId = await safe(skor.entities.PlayerProfile.filter({ id: profile_id }), []);
    const found = first(byId);
    if (found) return found;
  }

  if (user_id) {
    const byUser = await safe(skor.entities.PlayerProfile.filter({ user_id }), []);
    const found = first(byUser);
    if (found) return found;
  }

  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanEmail) {
    const byCreatedBy = await safe(skor.entities.PlayerProfile.filter({ created_by: cleanEmail }), []);
    const foundCreatedBy = first(byCreatedBy);
    if (foundCreatedBy) return foundCreatedBy;

    const byEmail = await safe(skor.entities.PlayerProfile.filter({ email: cleanEmail }), []);
    const foundEmail = first(byEmail);
    if (foundEmail) return foundEmail;
  }

  const cleanName = normalizePlayerName(full_name || display_name);
  if (cleanName) {
    const candidates = await safe(skor.entities.PlayerProfile.filter({}, "-created_date", 200), []);
    const foundByName = (candidates || []).find((p) =>
      normalizePlayerName(p.full_name || p.name || p.display_name) === cleanName
    );
    if (foundByName) return foundByName;
  }

  return null;
}

export async function createOrFindPlayerProfile({ user, display_name, email, phone, position, jersey_number, photo_url } = {}) {
  const existing = await findPlayerProfile({
    user_id: user?.id,
    email: email || user?.email,
    full_name: display_name || user?.full_name,
  });

  if (existing) return existing;

  if (!skor.entities.PlayerProfile?.create) return null;

  return safe(skor.entities.PlayerProfile.create({
    user_id: user?.id || undefined,
    full_name: display_name || user?.full_name || "Unnamed Player",
    primary_position: position || undefined,
    jersey_number: jersey_number ? Number(jersey_number) : undefined,
    whatsapp: phone || undefined,
    photo_url: photo_url || undefined,
    availability: "Available",
  }), null);
}

export async function resolveProfileForTournamentPlayer(tournamentPlayer = {}) {
  if (!tournamentPlayer) return null;

  const profile = await findPlayerProfile({
    profile_id: tournamentPlayer.profile_id,
    user_id: tournamentPlayer.claimed_by_user_id,
    email: tournamentPlayer.player_email || tournamentPlayer.email,
    full_name: tournamentPlayer.display_name || tournamentPlayer.player_name,
  });

  if (profile?.id && !tournamentPlayer.profile_id && tournamentPlayer.id && skor.entities.TournamentPlayer?.update) {
    await safe(skor.entities.TournamentPlayer.update(tournamentPlayer.id, {
      profile_id: profile.id,
      claim_status: tournamentPlayer.claim_status === "claimed" ? "claimed" : tournamentPlayer.claim_status || "linked",
    }), null);
  }

  return profile;
}

export async function buildCanonicalTournamentPlayerPayload(input = {}) {
  const profile = await findPlayerProfile({
    profile_id: input.profile_id,
    email: input.player_email || input.email,
    full_name: input.display_name || input.full_name || input.name,
  });

  return {
    ...input,
    profile_id: profile?.id || input.profile_id || undefined,
    display_name: input.display_name || profile?.full_name || profile?.name || input.full_name || input.name,
    photo_url: input.photo_url || profile?.photo_url || undefined,
    position: input.position || profile?.primary_position || undefined,
    jersey_number: input.jersey_number || profile?.jersey_number || undefined,
    player_email: input.player_email || input.email || profile?.created_by || profile?.email || undefined,
    player_phone: input.player_phone || input.phone || profile?.whatsapp || undefined,
    claim_status: profile?.id ? (input.claim_status === "claimed" ? "claimed" : "linked") : (input.claim_status || "unclaimed"),
  };
}

export function getCanonicalProfileId(playerLike = {}) {
  return playerLike?.profile_id || playerLike?.player_profile_id || null;
}
