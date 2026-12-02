import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserPlus, Trash2, Shield, Users } from "lucide-react";
import AddSquadPlayerModal from "./AddSquadPlayerModal";
import { toast } from "sonner";

const STATUS_COLORS = {
  active: "bg-green-500/20 text-green-400",
  injured: "bg-yellow-500/20 text-yellow-400",
  suspended: "bg-red-500/20 text-red-400",
  released: "bg-muted text-muted-foreground",
  transferred: "bg-blue-500/20 text-blue-400",
};

export default function TeamSquadManager({ team }) {
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);

  const { data: squad = [], isLoading } = useQuery({
    queryKey: ["team-squad", team.id],
    queryFn: () => skor.entities.TeamPlayer.filter({ team_id: team.id }, "-created_date", 100),
    enabled: !!team?.id,
  });

  const activeSquad = squad.filter(p => p.status !== "released" && p.status !== "transferred");

  const handleRelease = async (sp) => {
    if (!confirm(`Release ${sp.display_name} from squad?`)) return;
    await skor.entities.TeamPlayer.update(sp.id, { status: "released", released_date: new Date().toISOString().split("T")[0] });
    qc.invalidateQueries({ queryKey: ["team-squad", team.id] });
    toast.success(`${sp.display_name} released`);
  };

  const positions = ["Goalkeeper","Defender","Midfielder","Forward","Guard","Center","Other"];

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          <span className="font-heading text-lg">Squad</span>
          <Badge className="bg-primary/20 text-primary border-0">{activeSquad.length}</Badge>
        </div>
        <Button size="sm" onClick={() => setShowAdd(true)} className="bg-primary text-primary-foreground gap-1">
          <UserPlus className="w-3.5 h-3.5" /> Add Player
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground text-sm">Loading squad...</div>
      ) : activeSquad.length === 0 ? (
        <div className="text-center py-10 rounded-xl border border-dashed border-border bg-secondary/20">
          <Shield className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
          <p className="text-muted-foreground text-sm">No players in squad yet.</p>
          <Button size="sm" onClick={() => setShowAdd(true)} className="mt-3 bg-primary text-primary-foreground gap-1">
            <UserPlus className="w-3.5 h-3.5" /> Add First Player
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {positions.map(pos => {
            const posPlayers = activeSquad.filter(p => p.position === pos);
            if (!posPlayers.length) return null;
            return (
              <div key={pos}>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 mb-1 mt-3">{pos}s</p>
                {posPlayers.map(sp => (
                  <div key={sp.id} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-secondary/50 transition-colors group">
                    <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 text-xs font-bold text-primary overflow-hidden">
                      {sp.photo_url
                        ? <img src={sp.photo_url} alt={sp.display_name} className="w-full h-full object-cover" />
                        : (sp.jersey_number || "#")}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{sp.display_name}</p>
                      <p className="text-xs text-muted-foreground">{sp.position || "—"} · #{sp.jersey_number || "—"}</p>
                    </div>
                    <Badge className={`text-xs ${STATUS_COLORS[sp.status] || "bg-muted"} border-0`}>{sp.status}</Badge>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-9 w-9 text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                      onClick={() => handleRelease(sp)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            );
          })}
          {/* Players with no position */}
          {activeSquad.filter(p => !p.position).map(sp => (
            <div key={sp.id} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-secondary/50 transition-colors group">
              <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 text-xs font-bold text-primary overflow-hidden">
                {sp.photo_url ? <img src={sp.photo_url} alt={sp.display_name} className="w-full h-full object-cover" /> : "#"}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{sp.display_name}</p>
                <p className="text-xs text-muted-foreground">#{sp.jersey_number || "—"}</p>
              </div>
              <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100" onClick={() => handleRelease(sp)}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <AddSquadPlayerModal open={showAdd} onClose={() => setShowAdd(false)} team={team} />
    </div>
  );
}