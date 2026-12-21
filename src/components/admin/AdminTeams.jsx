import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Search, Trash2, Download, AlertTriangle, RefreshCcw, TableProperties } from "lucide-react";
import { formatNaira } from "@/lib/constants";
import { toast } from "sonner";

const STATUS_BADGE = {
  Pending: "bg-muted text-muted-foreground",
  Paid: "bg-primary/20 text-primary",
  Partial: "bg-orange-500/20 text-orange-400",
  Confirmed: "bg-green-500/20 text-green-400",
};

export default function AdminTeams() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const queryClient = useQueryClient();

  const { data: teams = [], isLoading } = useQuery({
    queryKey: ["admin-teams"],
    queryFn: () => skor.entities.Team.list("-created_date", 500),
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const tournamentMap = Object.fromEntries(tournaments.map(t => [t.id, t.name]));

  const handleDelete = async (id) => {
    if (!confirm("Delete this team? This cannot be undone.")) return;
    try {
      await skor.functions.invoke("adminDeleteTeam", { team_id: id });
      queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      toast.success("Team deleted");
    } catch (e) {
      toast.error(e?.message || "Failed to delete team");
    }
  };

  const handleStatusUpdate = async (team, newStatus) => {
    try {
      await skor.functions.invoke("adminUpdateTeam", { team_id: team.id, updates: { registration_status: newStatus }, tournament_id: team.tournament_id });
      queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      toast.success("Status updated");
    } catch (e) {
      toast.error(e?.message || "Could not update the status");
    }
  };

  const filtered = teams.filter(t => {
    const matchesSearch = t.name?.toLowerCase().includes(search.toLowerCase()) ||
      t.captain_name?.toLowerCase().includes(search.toLowerCase()) ||
      t.payer_email?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All" || t.registration_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleFixStandings = async () => {
    if (!window.confirm("Remove duplicate Standing records across all tournaments? This keeps the row with the most data per team.")) return;
    try {
      const res = await skor.functions.invoke("cleanDuplicateStandings", {});
      toast.success(res?.data?.message || "Standings cleaned");
    } catch (e) {
      toast.error(e?.message || "Failed to fix standings");
    }
  };

  const handleRemoveDuplicates = async (dryRun = true) => {
    try {
      const res = await skor.functions.invoke("removeDuplicateRegistrations", { dry_run: dryRun });
      const data = res?.data;
      if (dryRun) {
        if (data?.duplicates_found === 0) {
          toast.success("No duplicate registrations found!");
        } else {
          toast.info(`Found ${data?.duplicates_found} duplicates. Click "Remove Duplicates" to delete them.`);
        }
      } else {
        toast.success(data?.message || `Removed ${data?.deleted} duplicate registrations`);
        queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      }
    } catch (e) {
      toast.error(e?.message || "Failed to check duplicates");
    }
  };

  const exportCSV = () => {
    const headers = ["Team", "Tournament", "Captain", "WhatsApp", "Email", "Status", "Paid", "Due"];
    const rows = filtered.map(t => [
      t.name, tournamentMap[t.tournament_id] || t.tournament_id,
      t.captain_name || "", t.captain_whatsapp || "", t.payer_email || "",
      t.registration_status, t.amount_paid || 0, t.amount_due || 0
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "all-teams.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search teams, captains, emails..." className="pl-9 bg-secondary" />
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          {["All", "Pending", "Paid", "Partial", "Confirmed"].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >{s}</button>
          ))}
          <Button size="sm" variant="outline" onClick={exportCSV} className="gap-1 border-border ml-2">
            <Download className="w-3 h-3" /> CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleRemoveDuplicates(true)} className="gap-1 border-border ml-2 text-yellow-400 border-yellow-500/30 hover:bg-yellow-500/10">
            <AlertTriangle className="w-3 h-3" /> Check Duplicates
          </Button>
          <Button size="sm" variant="destructive" onClick={() => { if (window.confirm("Remove all duplicate team registrations? This will keep one copy of each club per tournament (the paid/oldest one) and delete the rest.")) handleRemoveDuplicates(false); }} className="gap-1 ml-1">
            <RefreshCcw className="w-3 h-3" /> Remove Duplicates
          </Button>
          <Button size="sm" variant="outline" onClick={handleFixStandings} className="gap-1 border-border ml-1 text-blue-400 border-blue-500/30 hover:bg-blue-500/10">
            <TableProperties className="w-3 h-3" /> Fix Standings
          </Button>
        </div>
      </div>

      <div className="text-xs text-muted-foreground">{filtered.length} teams</div>

      <div className="rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Team</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournament</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Captain</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Payment</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No teams found.</td></tr>
              ) : filtered.map(team => (
                <tr key={team.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3 font-medium">{team.name}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{tournamentMap[team.tournament_id] || "—"}</td>
                  <td className="px-4 py-3">
                    <p className="text-sm">{team.captain_name || "—"}</p>
                    <p className="text-xs text-muted-foreground">{team.captain_whatsapp || team.payer_email || ""}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {team.amount_due > 0 ? `${formatNaira(team.amount_paid)} / ${formatNaira(team.amount_due)}` : "Free"}
                  </td>
                  <td className="px-4 py-3">
                    <Select value={team.registration_status} onValueChange={v => handleStatusUpdate(team, v)}>
                      <SelectTrigger className="w-28 h-7 text-xs bg-transparent border-0 p-0">
                        <Badge className={`${STATUS_BADGE[team.registration_status] || ""} text-xs cursor-pointer`}>
                          {team.registration_status}
                        </Badge>
                      </SelectTrigger>
                      <SelectContent>
                        {["Pending", "Partial", "Paid", "Confirmed"].map(s => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(team.id)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}