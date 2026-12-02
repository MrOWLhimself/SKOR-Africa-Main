import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Search } from "lucide-react";
import AddAthleteModal from "@/components/athletics/AddAthleteModal";
import { toast } from "sonner";

export default function AthletesTab({ tournamentId, isOrganizer }) {
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const qc = useQueryClient();

  const { data: athletes = [] } = useQuery({
    queryKey: ["athletics-registrations", tournamentId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ tournament_id: tournamentId }, "bib_number", 300),
    enabled: !!tournamentId,
  });

  const filtered = athletes.filter(a =>
    !search || a.athlete_name?.toLowerCase().includes(search.toLowerCase()) || a.team_name?.toLowerCase().includes(search.toLowerCase())
  );
  const toggleCheckIn = async (athlete) => {
    try {
      const checkedIn = athlete.check_in_status === "checked_in";
      await skor.entities.AthleticsRegistration.update(athlete.id, { check_in_status: checkedIn ? "not_checked_in" : "checked_in", checked_in_at: checkedIn ? null : new Date().toISOString() });
      qc.invalidateQueries({ queryKey: ["athletics-registrations", tournamentId] });
    } catch (error) { toast.error(error.message || "Check-in failed"); }
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search athletes..." className="pl-10 bg-secondary" />
        </div>
        {isOrganizer && (
          <Button onClick={() => setShowAdd(true)} size="sm" className="bg-primary text-primary-foreground gap-1 shrink-0">
            <Plus className="w-4 h-4" /> Add Athlete
          </Button>
        )}
      </div>

      <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
        <div className="px-4 py-3 border-b border-border/50 flex justify-between">
          <span className="text-sm font-medium">{athletes.length} registered</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-border/50">
                <th className="text-left p-3">Bib</th>
                <th className="text-left p-3">Athlete</th>
                <th className="text-left p-3">Team</th>
                <th className="text-left p-3">Gender</th>
                <th className="text-left p-3">Events</th>
                <th className="text-left p-3">Status</th>
                <th className="text-left p-3">Check-in</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(a => (
                <tr key={a.id} className="border-b border-border/20 hover:bg-secondary/30 transition-colors text-sm">
                  <td className="p-3 font-mono font-bold text-primary">{String(a.bib_number || "—").padStart(3, "0")}</td>
                  <td className="p-3 font-medium">{a.athlete_name}</td>
                  <td className="p-3 text-muted-foreground">{a.team_name || "—"}</td>
                  <td className="p-3 capitalize text-muted-foreground">{a.gender}</td>
                  <td className="p-3 text-muted-foreground">{a.event_ids ? a.event_ids.split(",").filter(Boolean).length : 0}</td>
                  <td className="p-3">
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      a.registration_status === "Confirmed" || a.registration_status === "Paid"
                        ? "bg-green-500/10 text-green-400"
                        : "bg-yellow-500/10 text-yellow-400"
                    }`}>{a.registration_status}</span>
                  </td>
                  <td className="p-3">{isOrganizer ? <Button size="sm" variant={a.check_in_status === "checked_in" ? "default" : "outline"} onClick={() => toggleCheckIn(a)}>{a.check_in_status === "checked_in" ? "Checked in" : "Check in"}</Button> : <span className="text-xs text-muted-foreground">{a.check_in_status === "checked_in" ? "Checked in" : "Pending"}</span>}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="text-center py-8 text-muted-foreground">No athletes yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AddAthleteModal
        open={showAdd}
        onClose={() => { setShowAdd(false); qc.invalidateQueries({ queryKey: ["athletics-registrations", tournamentId] }); }}
        tournamentId={tournamentId}
        existingCount={athletes.length}
      />
    </div>
  );
}
