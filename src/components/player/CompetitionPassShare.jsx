import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderCompetitionPassCard } from "@/lib/shareCards";
import { origin } from "@/lib/matchday";
import { passUrl } from "@/lib/matchdayRules";

/** "Registered" unless the registration itself is still awaiting approval. Suspensions don't change the card. */
export function passCardStatus(pass) {
  const reasons = pass?.eligibility?.reasons || [];
  return reasons.some((r) => /registration not approved/i.test(r)) ? "pending" : "ok";
}

/** The competition card image (Blob) for a pass, in the competition's colour and logo when set. */
export function renderPassCard(pass) {
  return renderCompetitionPassCard({
    name: pass.name, photo: pass.photo_url, number: pass.jersey, position: pass.position,
    team: pass.team, teamLogo: pass.team_logo, competition: pass.competition, competitionLogo: pass.competition_logo || pass.brand?.logo,
    passUrl: passUrl(origin(), pass.pass_code), status: passCardStatus(pass), accent: pass.brand?.color,
  });
}

export const passCardFilename = (pass) => `${String(pass.jersey ?? "").padStart(2, "0")}-${String(pass.name || "player").replace(/\W+/g, "-")}-competition-card.png`.replace(/^-/, "");

function saveBlob(b, filename) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Share button for a player's competition card (photo, competition, team, number and the live pass QR). */
export default function CompetitionPassShare({ pass, label = "Share competition card", className = "" }) {
  // Cards are only made for players with a photo (see PhotoGate).
  if (!pass?.pass_code || !pass.photo_url) return null;
  const slug = String(pass.name || "player").replace(/\W+/g, "-");
  return <ShareImageButton render={() => renderPassCard(pass)} title={`${pass.name}: ${pass.competition} on SKOR Africa`} url={pass.competition_slug ? `${origin()}/competition/${pass.competition_slug}` : origin()} filename={`skor-${slug}-competition-card.png`} label={label} className={className} />;
}

/** Saves the card as a PNG file straight away (no share sheet). For organisers and club managers. */
export function CompetitionPassDownload({ pass, label = "Download card", className = "" }) {
  const [busy, setBusy] = useState(false);
  if (!pass?.pass_code || !pass.photo_url) return null;
  const go = async () => {
    setBusy(true);
    try { saveBlob(await renderPassCard(pass), passCardFilename(pass)); }
    catch (e) { toast.error(e.message || "Could not create the card"); } finally { setBusy(false); }
  };
  return <button type="button" onClick={go} disabled={busy} className={`inline-flex items-center gap-1 disabled:opacity-50 ${className}`}>{busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}{label}</button>;
}

/** Renders every card and saves them as one ZIP file. */
export async function downloadAllPassCards(passes, zipName, onProgress) {
  const { zipSync } = await import("fflate");
  const files = {}; const used = new Set();
  for (let i = 0; i < passes.length; i += 1) {
    const p = passes[i];
    let name = passCardFilename(p); let k = 2;
    while (used.has(name)) { name = name.replace(/(-\d+)?\.png$/, `-${k}.png`); k += 1; }
    used.add(name);
    files[name] = new Uint8Array(await (await renderPassCard(p)).arrayBuffer());
    onProgress?.(i + 1, passes.length);
  }
  const zip = zipSync(files, { level: 0 });
  saveBlob(new Blob([zip], { type: "application/zip" }), zipName);
}
