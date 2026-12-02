// Save a rendered card once (public image + share_cards row), deliver it through the communications queue,
// and build captions and share links. Every shared link points to /card/:id, whose preview is the card itself.
import { supabase } from "@/lib/supabase";
import { saveImageToDevice } from "@/lib/saveImage";

export const AUDIENCES = [
  ["players", "Featured players", "The players on the card"],
  ["squads", "Whole squads", "Every registered player of the teams on the card"],
  ["clubs", "Club managers", "Managers of the teams on the card"],
  ["organiser", "Organiser", "The competition's organiser account"],
  ["followers", "Telegram followers", "Fans following the competition, teams or players on Telegram"],
];
export const DEFAULT_AUDIENCES = {
  fixtures: ["squads", "clubs", "followers"], fixture: ["squads", "clubs", "followers"], result: ["squads", "clubs", "followers"],
  motm: ["players", "clubs", "followers"], top_scorers: ["players", "clubs", "followers"], table: ["clubs", "followers"],
  award: ["players", "clubs", "followers"], player: ["players", "clubs"],
  player_match: ["players", "clubs", "followers"], milestone: ["players", "clubs", "followers"], team_of_week: ["players", "clubs", "followers"],
  recap_player: ["players", "clubs"], recap_club: ["clubs", "squads", "followers"],
};

let channelCache = null;
/** Which delivery channels are switched on (no secrets returned). */
export async function deliveryChannels() {
  if (channelCache) return channelCache;
  try {
    const { data, error } = await supabase.functions.invoke("communications-engine?action=channels", { method: "GET" });
    channelCache = error || !data ? { email: true, telegram: true, whatsapp: false } : data;
  } catch { channelCache = { email: true, telegram: true, whatsapp: false }; }
  return channelCache;
}

/** Upload the PNG and register the card. Returns { id, url, image_url }. */
export async function saveCard({ blob, kind, tournamentId, title, caption, matchId = null, teamIds = [], playerIds = [] }) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth?.user?.id;
  if (!uid) throw new Error("Sign in to save and send cards.");
  const path = `${uid}/share-cards/${String(tournamentId || "general").replace(/[^\w-]/g, "")}/${Date.now()}-${kind}.png`;
  const up = await supabase.storage.from("skor-media").upload(path, blob, { contentType: "image/png", cacheControl: "31536000", upsert: false });
  if (up.error) throw new Error(up.error.message || "Could not upload the card");
  const imageUrl = supabase.storage.from("skor-media").getPublicUrl(path).data.publicUrl;
  const { data, error } = await supabase.rpc("skor_share_card_create", {
    p_kind: kind, p_tournament_id: tournamentId, p_title: title, p_image_url: imageUrl, p_image_path: path, p_caption: caption || null,
    p_match_id: matchId, p_team_ids: (teamIds || []).filter(Boolean).map(String), p_player_ids: (playerIds || []).filter(Boolean).map(String),
  });
  if (error) throw new Error(error.message || "Could not save the card");
  return { ...data, image_url: imageUrl };
}

/** Queue delivery. Returns { queued, by_channel }. */
export async function deliverCard(cardId, audiences, channels) {
  const { data, error } = await supabase.rpc("skor_share_card_deliver", { p_card: cardId, p_audiences: audiences, p_channels: channels });
  if (error) throw new Error(error.message || "Could not send the card");
  return data || { queued: 0, by_channel: {} };
}

export function cardEvent(cardId, event) { if (cardId) supabase.rpc("skor_share_card_event", { p_card: cardId, p_event: event }).then(() => {}, () => {}); }

const tag = (s) => `#${String(s || "").replace(/[^A-Za-z0-9]/g, "")}`;
/** Ready-to-post caption for a card. */
export function captionFor(kind, d = {}, competition = "") {
  const comp = competition || "the competition";
  const tags = [tag(competition), "#SKORAfrica", "#AfricanSport"].filter((t) => t.length > 2).join(" ");
  switch (kind) {
    case "fixtures": return `Matchday is here! ${d.count || ""} fixtures in ${comp}${d.date ? ` on ${d.date}` : ""}. Who are you backing? 🔥\nFollow every match live on SKOR.\n${tags}`;
    case "fixture": return `${d.home} vs ${d.away}${d.date ? `, ${d.date}` : ""}${d.time ? ` at ${d.time}` : ""}. ${comp}. Be there or follow it live on SKOR. ⚽\n${tags}`;
    case "result": return d.home ? `Full time: ${d.home} ${d.home_score}-${d.away_score} ${d.away}. ${comp}.\nMatch report and stats on SKOR.\n${tags}` : `Full time! All the results from ${comp}${d.date ? ` on ${d.date}` : ""}.\nReports and stats on SKOR.\n${tags}`;
    case "motm": return `⭐ Player of the match: ${d.name}${d.team ? ` (${d.team})` : ""}. ${d.match || ""}\nCongratulations! See the full profile on SKOR.\n${tags}`;
    case "top_scorers": return `The goal kings of ${comp} 👑 ${d.leader ? `${d.leader} leads with ${d.value}.` : ""}\nFull top 10 and every player's stats on SKOR.\n${tags}`;
    case "table": return `How it stands in ${comp}${d.group ? ` (${d.group})` : ""}. ${d.leader ? `${d.leader} on top.` : ""}\nLive table on SKOR.\n${tags}`;
    case "award": return `🏆 ${d.award}: ${d.name}${d.team ? ` (${d.team})` : ""}. Congratulations from ${comp}!\n${tags}`;
    default: return `${comp} on SKOR Africa.\n${tags}`;
  }
}

/** Share links for a card URL. */
export function shareLinks(url, text = "") {
  const u = encodeURIComponent(url), t = encodeURIComponent(text);
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`,
    telegram: `https://t.me/share/url?url=${u}&text=${t}`,
    x: `https://twitter.com/intent/tweet?text=${t}&url=${u}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
  };
}

/** Saves a card: into Photos / Gallery on phones (share sheet or press-and-hold), a normal download on computers. */
export async function downloadBlob(blob, filename = "skor-card.png") {
  return saveImageToDevice(blob, filename);
}
