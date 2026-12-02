import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Shuffle } from "lucide-react";
import { toast } from "sonner";

export default function SeededGroupDraw({ stageId, tournamentId, numGroups = 4 }) {
  const qc = useQueryClient();
  const [pots, setPots] = useState({});
  const [showDraw, setShowDraw] = useState(false);
  const [groups, setGroups] = useState([]);

  const { data: teams = [] } = useQuery({
    queryKey: ["stage-teams", stageId],
    queryFn: () => skor.entities.GroupTeam.filter({ stage_id: stageId }),
  });

  const createGroupMutation = useMutation({
    mutationFn: (groupData) => skor.entities.TournamentGroup.create(groupData),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stage-teams"] }),
  });

  const handleSeededDraw = async () => {
    if (Object.values(pots).some(p => !p || p.length === 0)) {
      toast.error("Fill all pots");
      return;
    }

    const newGroups = Array.from({ length: numGroups }, (_, i) => ({
      name: String.fromCharCode(65 + i), // A, B, C, D
      teams: [],
    }));

    // Distribute seeded teams
    Object.entries(pots).forEach((seed, potIdx) => {
      seed[1].forEach((teamId, pos) => {
        const groupIdx = pos % numGroups;
        newGroups[groupIdx].teams.push(teamId);
      });
    });

    setGroups(newGroups);

    // Create groups in DB
    for (const grp of newGroups) {
      await createGroupMutation.mutateAsync({
        stage_id: stageId,
        tournament_id: tournamentId,
        group_name: grp.name,
        draw_method: "seeded",
      });
    }

    toast.success("Groups created!");
    setShowDraw(false);
  };

  return (
    <>
      <Button onClick={() => setShowDraw(true)} className="gap-2 bg-primary text-primary-foreground">
        <Shuffle className="w-4 h-4" /> Seeded Draw
      </Button>

      <Dialog open={showDraw} onOpenChange={setShowDraw}>
        <DialogContent className="bg-card border-border max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading">Seeded Group Draw</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            <p className="text-sm text-muted-foreground">
              Assign teams to pots. Each pot will be distributed evenly across {numGroups} groups.
            </p>

            <div className="space-y-3">
              {[1, 2, 3, 4].map((pot) => (
                <div key={pot}>
                  <label className="text-xs font-bold uppercase mb-1 block">Pot {pot} Teams</label>
                  <select
                    multiple
                    onChange={(e) =>
                      setPots((p) => ({
                        ...p,
                        [pot]: Array.from(e.target.selectedOptions, (opt) => opt.value),
                      }))
                    }
                    className="w-full p-3 rounded-lg bg-secondary border-0 h-32 text-sm"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.team_name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {groups.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {groups.map((g) => (
                  <div key={g.name} className="bg-secondary p-3 rounded-lg">
                    <p className="font-bold mb-2">Group {g.name}</p>
                    <div className="text-xs space-y-1">
                      {g.teams.map((tid) => {
                        const team = teams.find((t) => t.id === tid);
                        return <p key={tid}>{team?.team_name}</p>;
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Button onClick={handleSeededDraw} className="w-full bg-primary text-primary-foreground">
              {groups.length > 0 ? "Confirm Draw" : "Execute Draw"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}