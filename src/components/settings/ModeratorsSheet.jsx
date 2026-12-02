import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Plus, Trash2, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const PERMISSIONS = [
  {
    key: "edit_tournament",
    label: "Tournament",
    desc: "Edit Team, Results and Tournament Information",
  },
  {
    key: "edit_results",
    label: "Edit Result",
    desc: "Edit all results of Unfinished Matches",
  },
  {
    key: "send_media",
    label: "Send Media",
    desc: "Add or remove Medias",
  },
  {
    key: "edit_team",
    label: "Edit Team",
    desc: "Edit Results for only one team",
  },
];

export default function ModeratorsSheet({ tournamentId }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [perms, setPerms] = useState([]);
  const [adding, setAdding] = useState(false);

  const { data: moderators = [] } = useQuery({
    queryKey: ["moderators", tournamentId],
    queryFn: () => skor.entities.TournamentModerator.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const addMod = useMutation({
    mutationFn: () => skor.entities.TournamentModerator.create({
      tournament_id: tournamentId,
      user_email: email.trim(),
      permissions: JSON.stringify(perms),
      status: "active",
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["moderators", tournamentId] });
      setEmail("");
      setPerms([]);
      setAdding(false);
      toast.success("Moderator added!");
    },
  });

  const removeMod = useMutation({
    mutationFn: (id) => skor.entities.TournamentModerator.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["moderators", tournamentId] }),
  });

  const togglePerm = (key) => setPerms(p => p.includes(key) ? p.filter(k => k !== key) : [...p, key]);

  return (
    <div className="space-y-4">
      {/* Existing moderators */}
      {moderators.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground text-center py-4">No moderators added yet.</p>
      )}
      {moderators.map(mod => {
        const modPerms = (() => { try { return JSON.parse(mod.permissions || "[]"); } catch { return []; } })();
        return (
          <div key={mod.id} className="rounded-xl p-3 flex items-start gap-3"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              style={{ background: "rgba(191,254,0,0.1)" }}>
              <Shield className="w-4 h-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">{mod.user_email}</p>
              <div className="flex flex-wrap gap-1 mt-1">
                {modPerms.length === 0
                  ? <span className="text-xs text-muted-foreground">No permissions</span>
                  : modPerms.map(k => {
                    const p = PERMISSIONS.find(pp => pp.key === k);
                    return p ? (
                      <span key={k} className="text-xs px-2 py-0.5 rounded-full"
                        style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
                        {p.label}
                      </span>
                    ) : null;
                  })
                }
              </div>
            </div>
            <button onClick={() => removeMod.mutate(mod.id)} className="text-muted-foreground hover:text-destructive p-1">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        );
      })}

      {/* Add form */}
      {adding ? (
        <div className="rounded-xl p-4 space-y-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)" }}>
          <Input value={email} onChange={e => setEmail(e.target.value)}
            placeholder="User email address" className="bg-secondary border-border" />

          <div>
            <p className="text-xs text-muted-foreground mb-2 font-semibold uppercase tracking-wider">Permissions</p>
            <div className="space-y-2">
              {PERMISSIONS.map(p => (
                <label key={p.key} className="flex items-start gap-3 cursor-pointer">
                  <div onClick={() => togglePerm(p.key)}
                    className="w-5 h-5 rounded mt-0.5 flex items-center justify-center shrink-0 transition-all"
                    style={{
                      background: perms.includes(p.key) ? "#BFFE00" : "rgba(255,255,255,0.06)",
                      border: perms.includes(p.key) ? "none" : "1px solid rgba(255,255,255,0.2)"
                    }}>
                    {perms.includes(p.key) && <span style={{ color: "#0D1117", fontSize: 11, fontWeight: 900 }}>✓</span>}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{p.label}</p>
                    <p className="text-xs text-muted-foreground">{p.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setAdding(false)}>Cancel</Button>
            <Button className="flex-1 bg-primary text-primary-foreground" onClick={() => addMod.mutate()}
              disabled={!email.trim() || addMod.isPending}>
              {addMod.isPending ? "Adding..." : "Add Moderator"}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="w-full border-border gap-2" onClick={() => setAdding(true)}>
          <Plus className="w-4 h-4" /> Add Moderator
        </Button>
      )}
    </div>
  );
}