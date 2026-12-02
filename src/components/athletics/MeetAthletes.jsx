import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Input } from "@/components/ui/input";
import { Search, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

export default function MeetAthletes({ tournamentId }) {
  const [search, setSearch] = useState("");

  const { data: athletes = [] } = useQuery({
    queryKey: ["athletics-registrations", tournamentId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ tournament_id: tournamentId }, "bib_number", 200),
    enabled: !!tournamentId,
  });

  const filtered = athletes.filter(a =>
    !search || a.athlete_name?.toLowerCase().includes(search.toLowerCase()) || a.team_name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search athletes..." className="pl-10 bg-secondary" />
      </div>

      <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-xs text-muted-foreground border-b border-border/50">
              <th className="text-left p-3">Bib</th>
              <th className="text-left p-3">Athlete</th>
              <th className="text-left p-3">Team</th>
              <th className="text-left p-3">Gender</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(athlete => (
              <tr key={athlete.id} className="border-b border-border/20 hover:bg-secondary/30 transition-colors">
                <td className="p-3 font-mono text-sm font-bold text-primary">{String(athlete.bib_number || "").padStart(3, "0")}</td>
                <td className="p-3 font-medium text-sm">{athlete.athlete_name}</td>
                <td className="p-3 text-sm text-muted-foreground">{athlete.team_name || "—"}</td>
                <td className="p-3 text-sm capitalize text-muted-foreground">{athlete.gender}</td>
                <td className="p-3">
                  <Link to={`/athletics/athlete?id=${athlete.id}`} className="text-muted-foreground hover:text-primary transition-colors">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={4} className="text-center py-8 text-muted-foreground">No athletes found</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}