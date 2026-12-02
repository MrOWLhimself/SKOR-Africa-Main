import React, { useState } from "react";
import { formatCurrency } from "@/lib/constants";
import { Copy, Share2, ToggleLeft, ToggleRight, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import RegistrationsDashboard from "@/components/tournament/RegistrationsDashboard";

export default function SettingsRegistrations({ tournament }) {
  const baseUrl = window.location.origin;
  const registrationLink = `${baseUrl}/join?id=${tournament?.id}`;
  const queryClient = useQueryClient();

  const [saving, setSaving] = useState(false);

  const registrationOpen = tournament?.registration_open !== false;
  const hideTeams = tournament?.hide_teams_during_registration !== false;

  const handleToggle = async (field, value) => {
    setSaving(true);
    await skor.functions.invoke("adminUpdateTournament", {
      tournament_id: tournament.id,
      updates: { [field]: value },
    }).catch(() =>
      skor.entities.Tournament.update(tournament.id, { [field]: value })
    );
    queryClient.invalidateQueries({ queryKey: ["tournament-public"] });
    queryClient.invalidateQueries({ queryKey: ["tournament", tournament.id] });
    queryClient.invalidateQueries({ queryKey: ["organizer-tournaments"] });
    toast.success("Setting updated");
    setSaving(false);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(registrationLink);
    toast.success("Registration link copied!");
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(
      `🏆 Registration for ${tournament?.name} is open!\n\nRegister your team here: ${registrationLink}`
    );
    window.open(`https://wa.me/?text=${text}`, "_blank");
  };

  return (
    <div className="space-y-8">
      {/* Registration Controls */}
      <div>
        <h3 className="font-heading text-lg mb-4">Registration Settings</h3>
        <div className="rounded-2xl bg-card border border-border overflow-hidden divide-y divide-border/50">

          {/* Open / Close toggle */}
          <div className="flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-3">
              {registrationOpen
                ? <ToggleRight className="w-5 h-5 text-primary" />
                : <ToggleLeft className="w-5 h-5 text-muted-foreground" />}
              <div>
                <p className="text-sm font-medium">Registration {registrationOpen ? "Open" : "Closed"}</p>
                <p className="text-xs text-muted-foreground">{registrationOpen ? "Teams can register now" : "No new registrations allowed"}</p>
              </div>
            </div>
            <button
              disabled={saving}
              onClick={() => handleToggle("registration_open", !registrationOpen)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all ${
                registrationOpen
                  ? "bg-destructive/20 text-destructive hover:bg-destructive/30"
                  : "bg-primary/20 text-primary hover:bg-primary/30"
              }`}
            >
              {registrationOpen ? "Close Registration" : "Open Registration"}
            </button>
          </div>

          {/* Hide teams toggle */}
          <div className="flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-3">
              {hideTeams
                ? <EyeOff className="w-5 h-5 text-muted-foreground" />
                : <Eye className="w-5 h-5 text-primary" />}
              <div>
                <p className="text-sm font-medium">Hide Registered Teams</p>
                <p className="text-xs text-muted-foreground">
                  {hideTeams ? "Team list is hidden until registration closes" : "Team list is visible to the public"}
                </p>
              </div>
            </div>
            <button
              disabled={saving}
              onClick={() => handleToggle("hide_teams_during_registration", !hideTeams)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all ${
                hideTeams
                  ? "bg-primary/20 text-primary hover:bg-primary/30"
                  : "bg-secondary text-muted-foreground hover:text-foreground"
              }`}
            >
              {hideTeams ? "Showing Hidden" : "Hide Teams"}
            </button>
          </div>
        </div>
      </div>

      {/* Registration Link */}
      <div>
        <h3 className="font-heading text-lg mb-4">Team Registration Link</h3>
        <div className="rounded-2xl p-5 bg-card border border-border space-y-4">
          <p className="text-sm text-muted-foreground">
            Share this link with teams so they can register for your tournament.
          </p>

          <div className="flex items-center gap-2 p-3 bg-secondary rounded-lg">
            <code className="flex-1 text-xs text-foreground break-all">{registrationLink}</code>
            <button onClick={handleCopyLink} className="p-2 hover:bg-border rounded-lg transition-colors" title="Copy">
              <Copy className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleCopyLink}
              className="flex-1 px-4 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-sm font-medium transition-all flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" />
              Copy Link
            </button>
            <button
              onClick={handleShareWhatsApp}
              className="flex-1 px-4 py-2 rounded-lg bg-green-500/20 hover:bg-green-500/30 text-green-600 text-sm font-medium transition-all flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              Share on WhatsApp
            </button>
          </div>

          <div className="pt-3 border-t border-border text-xs text-muted-foreground space-y-1">
            <p>Registration Status: {registrationOpen ? "🟢 OPEN" : "🔴 CLOSED"}</p>
            {tournament?.registration_fee > 0 && (
              <p>Registration Fee: {formatCurrency(tournament.registration_fee, tournament?.currency_code, tournament?.locale || "en")} per team</p>
            )}
          </div>
        </div>
      </div>

      {/* Registration Dashboard */}
      <div>
        <h3 className="font-heading text-lg mb-4">Team Registrations</h3>
        <RegistrationsDashboard tournamentId={tournament?.id} />
      </div>
    </div>
  );
}