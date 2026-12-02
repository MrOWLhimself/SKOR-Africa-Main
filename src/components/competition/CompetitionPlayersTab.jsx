import React, { useMemo, useState } from "react";
import { Users, Shield, Search, Download } from "lucide-react";
import { saveCsv } from "@/lib/fileDownload";

const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Guard", "Center", "Other"];

function StatPill({ label, value, accent }) {
  return (
    <div className="text-center">
      <p className={`font-heading text-base leading-none ${accent ? "text-primary" : ""}`}>{value}</p>
      <p className="text-[10px] text-muted-foreground uppercase tracking-wider mt-0.5">{label}</p>
    </div>
  );
}

export default function CompetitionPlayersTab({ players = [], teams = [], registrations = [] }) {
  const [search, setSearch] = useState("");
  const [filterTeam, setFilterTeam] = useState("all");
  const [filterPosition, setFilterPosition] = useState("all");

  // Build a lookup: team_id / club_id -> team info
  const teamMap = useMemo(() => {
    const map = {};
    teams.forEach(t => {
      if (t.id) map[t.id] = t;
      if (t.club_id) map[t.club_id] = t;
    });
    registrations.forEach(r => {
      const key = r.team_id || r.club_id || r.id;
      if (key && !map[key]) {
        map[key] = {
          id: key,
          name: r.team_name || r.club_name || r.display_name || "Unknown Team",
          logo_url: r.logo_url || "",
          captain_name: r.captain_name || "",
          registration_status: r.registration_status || r.status || "",
        };
      }
    });
    return map;
  }, [teams, registrations]);

  // Group players by team
  const grouped = useMemo(() => {
    const groups = {};
    players.forEach(p => {
      // Determine group key in priority order
      const key =
        p.team_registration_id ||
        p.team_id ||
        p.club_id ||
        `__name__${p.team_name || p.club_name || "Unknown"}`;

      if (!groups[key]) {
        const teamInfo = teamMap[key] ||
          teams.find(t => t.id === p.team_id || t.club_id === p.club_id) ||
          registrations.find(r => r.id === p.team_registration_id || r.team_id === p.team_id || r.club_id === p.club_id);

        groups[key] = {
          key,
          teamName: teamInfo?.name || p.team_name || p.club_name || "Unknown Team",
          logo_url: teamInfo?.logo_url || "",
          captain_name: teamInfo?.captain_name || "",
          registration_status: teamInfo?.registration_status || teamInfo?.status || "",
          players: [],
        };
      }
      groups[key].players.push(p);
    });

    // Sort each group's players by goals desc
    Object.values(groups).forEach(g => {
      g.players.sort((a, b) => Number(b.goals || 0) - Number(a.goals || 0));
    });

    // Sort groups by team name
    return Object.values(groups).sort((a, b) => a.teamName.localeCompare(b.teamName));
  }, [players, teamMap, teams, registrations]);

  // Apply filters
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grouped
      .filter(g => filterTeam === "all" || g.key === filterTeam)
      .map(g => ({
        ...g,
        players: g.players.filter(p => {
          const nameMatch = !q || (p.display_name || "").toLowerCase().includes(q);
          const posMatch = filterPosition === "all" || p.position === filterPosition;
          return nameMatch && posMatch;
        }),
      }))
      .filter(g => g.players.length > 0);
  }, [grouped, search, filterTeam, filterPosition]);

  const totalFiltered = filtered.reduce((s, g) => s + g.players.length, 0);

  // Downloads the list as currently filtered (all teams by default) for Excel / Google Sheets.
  const downloadCsv = () => {
    const rows = [["Team", "Player", "Shirt number", "Position", "Registration status"]];
    filtered.forEach(g => [...g.players]
      .sort((a, b) => Number(a.jersey_number ?? 9999) - Number(b.jersey_number ?? 9999) || String(a.display_name || "").localeCompare(String(b.display_name || "")))
      .forEach(p => rows.push([g.teamName, p.display_name || p.full_name || "", p.jersey_number ?? "", p.position || "", p.registration_status || p.status || ""])));
    saveCsv(rows, `registered-players-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  if (players.length === 0) {
    return (
      <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
        <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="font-medium">No players registered yet</p>
        <p className="text-sm text-muted-foreground mt-1">Players will appear here once registered for a season.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search player…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-secondary border border-border rounded-lg outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <select
          value={filterTeam}
          onChange={e => setFilterTeam(e.target.value)}
          className="text-sm bg-secondary border border-border rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="all">All Teams</option>
          {grouped.map(g => (
            <option key={g.key} value={g.key}>{g.teamName}</option>
          ))}
        </select>
        <select
          value={filterPosition}
          onChange={e => setFilterPosition(e.target.value)}
          className="text-sm bg-secondary border border-border rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="all">All Positions</option>
          {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
        </select>
        <span className="text-xs text-muted-foreground ml-auto shrink-0">{totalFiltered} players</span>
        <button type="button" onClick={downloadCsv} disabled={!totalFiltered} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/30 px-3 py-2 text-xs font-bold text-primary disabled:opacity-50">
          <Download className="w-4 h-4" /> Download list (CSV)
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground text-sm">No players match your filters.</div>
      ) : (
        filtered.map(group => (
          <div key={group.key} className="bg-card border border-border/50 rounded-xl overflow-hidden">
            {/* Team header */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border/50 bg-secondary/30">
              <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center overflow-hidden shrink-0">
                {group.logo_url
                  ? <img src={group.logo_url} alt={group.teamName} className="w-full h-full object-cover" />
                  : <Shield className="w-4 h-4 text-muted-foreground" />
                }
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{group.teamName}</p>
                <p className="text-xs text-muted-foreground">
                  {group.players.length} player{group.players.length !== 1 ? "s" : ""}
                  {group.captain_name ? ` · Captain: ${group.captain_name}` : ""}
                  {group.registration_status ? ` · ${group.registration_status}` : ""}
                </p>
              </div>
            </div>

            {/* Players */}
            <div className="divide-y divide-border/30">
              {group.players.map((p, i) => (
                <div key={p.id || i} className="flex items-center gap-3 px-4 py-2.5 hover:bg-secondary/20 transition-colors">
                  <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
                    {p.photo_url
                      ? <img src={p.photo_url} alt={p.display_name} className="w-full h-full object-cover" />
                      : (p.display_name || "P")[0]
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{p.display_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.position || "Player"}
                      {p.jersey_number ? ` · #${p.jersey_number}` : ""}
                      {p.status && p.status !== "active" ? ` · ${p.status}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-4 shrink-0">
                    <StatPill label="G" value={p.goals || 0} accent />
                    <StatPill label="A" value={p.assists || 0} />
                    <StatPill label="App" value={p.appearances || 0} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}