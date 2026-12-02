import {registrationIsOpen} from '@/lib/playerRegistration';
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

export default function PlayerRegistrationLink({ team, tournament }) {
  const baseUrl = window.location.origin;
  const playerLink = `${baseUrl}/join/team?${new URLSearchParams({ team: team.id, tournament: tournament.id })}`;
  const { data: joinedPlayers = [] } = useQuery({
    queryKey: ["team-player-registration-count", team?.id, tournament?.id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: team.id, tournament_id: tournament.id }),
    enabled: !!team?.id && !!tournament?.id,
  });
  
  const whatsappMessage = ` ${team?.name} · ${tournament?.name}
Register yourself as a player for our team:
${playerLink}
Open the form, enter your email and player details, then verify your email to finish.`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(playerLink);
      toast.success("Link copied to clipboard!");
    } catch {
      toast.error("Could not copy. Select and copy the link above.");
    }
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(whatsappMessage);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="rounded-2xl p-5 bg-card border border-border space-y-4">
      <div>
        <p className="text-sm font-semibold mb-2">Player Registration Link</p>
        <p className="text-xs text-muted-foreground mb-3">
          Share this link with your players. They fill in their details first, then verify their email. Their account and player profile are created or reused while registering for {team?.name} in {tournament?.name}.
        </p>
      </div>

      <div className="flex items-center gap-2 p-3 bg-secondary rounded-lg">
        <code className="flex-1 text-xs text-foreground break-all">{playerLink}</code>
        <button
          onClick={handleCopyLink}
          className="p-2 hover:bg-border rounded-lg transition-colors shrink-0"
          title="Copy link"
        >
          <Copy className="w-4 h-4 text-muted-foreground" />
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
        <p>{registrationIsOpen(team,tournament) ? "This link is specific to this team and competition." : "Player registration is currently closed."}</p>
        <p>Registered players: {joinedPlayers.length}</p>
      </div>
    </div>
  );
}
