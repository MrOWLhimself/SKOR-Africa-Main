import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { skor } from "@/api/skorClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import PlayerRegistrationLink from "./PlayerRegistrationLink";

export default function TeamPlayerInvite({ team, tournamentId }) {
  const [open, setOpen] = useState(false);
  const id = tournamentId || team?.tournament_id;
  const { data: tournament, isLoading, isError } = useQuery({
    queryKey: ["team-player-invite-tournament", id],
    queryFn: () => skor.entities.Tournament.filter({ id }).then(rows => rows[0]),
    enabled: open && !!id,
  });
  if (!team?.id || !id) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="flex items-center gap-1 text-xs font-bold text-primary border border-primary/30 rounded-lg px-2.5 py-1.5 hover:bg-primary/10">
          <Link2 className="w-3.5 h-3.5" /> Player registration link
        </button>
      </DialogTrigger>
      <DialogContent onEscapeKeyDown={event=>{event.preventDefault();setOpen(false);}} className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Invite players to {team.name}</DialogTitle></DialogHeader>
        {isLoading ? <p>Loading registration link...</p> : isError || !tournament ? <p role="alert">Could not load the competition. Close this window and try again.</p> : <PlayerRegistrationLink team={team} tournament={tournament} />}
      </DialogContent>
    </Dialog>
  );
}
