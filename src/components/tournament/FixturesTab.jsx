import React, { useState } from "react";
import VenueInput from "@/components/venues/VenueInput";
import { Link } from "react-router-dom";
import { publicClubPath } from "@/lib/publicEntityRoutes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { skor } from "@/api/skorClient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Calendar, Clock, Pencil, FileText } from "lucide-react";
import { toast } from "sonner";
import MatchGraphicCard from "@/components/graphics/MatchGraphicCard";
import KickoffGraphicButton from "@/components/graphics/KickoffGraphicButton";
import TournamentInsightsDashboard from "@/components/tournament/TournamentInsightsDashboard";
import { sortMatchesBySchedule } from "@/lib/constants";
import { knockoutLabels, fixtureRoundLabel, sortRoundGroups } from "@/lib/knockoutRounds";
import PredictionButton from "@/components/fan/PredictionButton";
import ManualMatchModal from "@/components/fixtures/ManualMatchModal";

export default function FixturesTab({ matches, isOrganizer, tournamentId, tournament, teams = [], standings = [], players = [] }) {
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [editingFixture, setEditingFixture] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({ match_date: "", match_time: "", venue: "" });
  const queryClient = useQueryClient();
  const { data: assignments = [] } = useQuery({ queryKey: ["fixture-referee-assignments", tournamentId], queryFn: () => skor.entities.MatchAssignment.filter({ tournament_id: tournamentId }), enabled: !!tournamentId && !!isOrganizer });
  const refereeFor = (matchId) => assignments.find(a => a.match_id === matchId && ["REFEREE","CENTRE_REFEREE"].includes(String(a.role || "").toUpperCase()) && !["REPLACED","REVOKED","DECLINED"].includes(String(a.status || "").toUpperCase()));

  // Knockout fixtures are grouped by what is being played (Round of 16 ... Final), third-place match before the final.
  const roundLabels = knockoutLabels(matches);
  const grouped = matches.reduce((acc, m) => {
    const round = fixtureRoundLabel(m, roundLabels) || "Fixtures";
    if (!acc[round]) acc[round] = [];
    acc[round].push(m);
    return acc;
  }, {});

  const normalizeStatus = (status) => {
    if (status === "Upcoming" || status === "Pending") return "Scheduled";
    return status || "Scheduled";
  };

  const refreshTournamentData = () => {
    queryClient.invalidateQueries({ queryKey: ["tournament-matches", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["tournament-matches-public", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["tournament-standings", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["tournament-standings-public", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["tournament-table", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["group-standings", tournamentId] });
    queryClient.invalidateQueries({ queryKey: ["top-scorers", tournamentId] });
  };

  const startEditingSchedule = (match) => {
    setEditingSchedule(match.id);
    setScheduleForm({
      match_date: match.match_date || "",
      match_time: match.match_time || "",
      venue: match.venue || "",
    });
  };

  const handleSaveSchedule = async (match) => {
    try {
      await skor.entities.Match.update(match.id, {
        match_date: scheduleForm.match_date || null,
        match_time: scheduleForm.match_time || null,
        venue: scheduleForm.venue || null,
      });
      setEditingSchedule(null);
      refreshTournamentData();
      toast.success("Schedule updated.");
    } catch (error) {
      toast.error(error.message || "Failed to update schedule");
    }
  };

  if (matches.length === 0) {
    return <p className="text-center py-10 text-muted-foreground">No fixtures generated yet. Add teams and generate fixtures.</p>;
  }

  const sortedRounds = sortRoundGroups(Object.entries(grouped), roundLabels);

  // Sort matches within each round using the global schedule sort helper
  sortedRounds.forEach(([round, roundMatches]) => {
    const sorted = sortMatchesBySchedule(roundMatches);
    // Replace in-place
    sorted.forEach((m, i) => { roundMatches[i] = m; });
  });

  return (
    <div className="space-y-6">
      {isOrganizer && (
        <TournamentInsightsDashboard standings={standings} players={players} matches={matches} />
      )}
      {sortedRounds.map(([round, roundMatches]) => (
        <div key={round}>
          <h3 className="font-heading text-lg text-primary mb-3">{round}</h3>
          <div className="space-y-2">
            {roundMatches.map(m => (
              <div key={m.id} className="rounded-xl bg-secondary/30 border border-border/50 overflow-hidden">
              {/* Date/time/venue row */}
              {(m.match_date || m.match_time || m.venue || (isOrganizer && editingSchedule !== m.id)) && (
                <div className="px-4 pt-3 pb-1">
                  {editingSchedule === m.id ? (
                    <div className="flex flex-wrap gap-2 items-end">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Date</span>
                        <Input type="date" value={scheduleForm.match_date} onChange={e => setScheduleForm(f => ({ ...f, match_date: e.target.value }))} className="h-7 text-xs bg-card w-36" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Kickoff</span>
                        <Input type="time" value={scheduleForm.match_time} onChange={e => setScheduleForm(f => ({ ...f, match_time: e.target.value }))} className="h-7 text-xs bg-card w-28" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Venue</span>
                        <VenueInput value={scheduleForm.venue} onChange={v => setScheduleForm(f => ({ ...f, venue: v }))} placeholder="Venue" className="w-40" inputClassName="flex h-7 w-full rounded-md border border-input bg-card px-2 text-xs" />
                      </div>
                      <div className="flex gap-1">
                        <Button size="sm" onClick={() => handleSaveSchedule(m)} className="bg-primary text-primary-foreground h-7 text-xs">Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingSchedule(null)} className="h-7 text-xs">Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {m.match_date && <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{m.match_date}</span>}
                      {m.match_time && <span className="flex items-center gap-1 font-semibold text-primary"><Clock className="w-3 h-3" />{m.match_time}</span>}
                      {m.venue && <span>📍 {m.venue}</span>}
                      {isOrganizer && (
                        <button onClick={() => startEditingSchedule(m)} className="ml-auto text-primary hover:underline text-[10px] font-semibold">
                          {m.match_date || m.match_time ? "Edit Schedule" : "+ Add Date/Time"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              {isOrganizer && !m.match_date && !m.match_time && !m.venue && editingSchedule !== m.id && (
                <div className="px-4 pt-2 pb-0">
                  <button onClick={() => startEditingSchedule(m)} className="text-[10px] text-primary hover:underline font-semibold">+ Add Date/Time/Venue</button>
                </div>
              )}
              <div className="p-4 flex items-center justify-between">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 flex-1">
                  {(() => {
                    const team = teams.find(t => t.id === m.home_team_id) || { id: m.home_team_id, name: m.home_team_name, logo_url: m.home_team_logo_url || m.home_logo_url };
                    const logo = team?.logo_url || team?.club_logo_url || team?.crest_url || team?.badge_url || team?.image_url;
                    const to = publicClubPath(team);
                    const content = <div className="flex min-w-0 items-center justify-end gap-2"><span className="truncate font-medium text-sm text-right">{m.home_team_name}</span>{logo ? <img src={logo} alt={`${m.home_team_name} logo`} className="h-10 w-10 shrink-0 rounded-full object-contain" loading="lazy"/> : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-[10px] font-black">{String(m.home_team_name||'H').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div>}</div>;
                    return to ? <Link to={to} className="min-w-0 hover:opacity-80">{content}</Link> : content;
                  })()}
                  <div className="flex flex-col items-center gap-1 min-w-[80px] justify-center">
                    {normalizeStatus(m.status) === "Completed" ? (
                      <span className="font-heading text-xl">{m.home_score} : {m.away_score}</span>
                    ) : (
                      <Badge variant="outline" className={`text-xs ${normalizeStatus(m.status) === "Live" ? "border-red-400 text-red-400 animate-pulse" : ""}`}>
                        {normalizeStatus(m.status) === "Live" ? "LIVE" : "vs"}
                      </Badge>
                    )}
                  </div>
                  {(() => {
                    const team = teams.find(t => t.id === m.away_team_id) || { id: m.away_team_id, name: m.away_team_name, logo_url: m.away_team_logo_url || m.away_logo_url };
                    const logo = team?.logo_url || team?.club_logo_url || team?.crest_url || team?.badge_url || team?.image_url;
                    const to = publicClubPath(team);
                    const content = <div className="flex min-w-0 items-center gap-2">{logo ? <img src={logo} alt={`${m.away_team_name} logo`} className="h-10 w-10 shrink-0 rounded-full object-contain" loading="lazy"/> : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-[10px] font-black">{String(m.away_team_name||'A').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div>}<span className="truncate font-medium text-sm">{m.away_team_name}</span></div>;
                    return to ? <Link to={to} className="min-w-0 hover:opacity-80">{content}</Link> : content;
                  })()}
                </div>
                {isOrganizer && (() => { const ref = refereeFor(m.id); return <div className="hidden xl:block ml-3 min-w-[150px] text-right"><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referee</p><p className={`text-xs font-semibold ${ref ? "text-foreground" : "text-amber-400"}`}>{ref?.official_display_name || ref?.user_email || "Not assigned"}</p></div>; })()}

                {isOrganizer && (
                  <div className="flex items-center gap-1 ml-3">
                    <Link to={`/match-documents?match=${encodeURIComponent(m.id)}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2 text-xs font-medium hover:border-primary" title="Open fixture documents"><FileText className="h-3 w-3"/> Documents</Link>
                    <Button size="sm" variant="outline" onClick={() => setEditingFixture(m)} className="h-8 text-xs gap-1" title="Edit teams, date, time, venue, round, stage, status and referee">
                      <Pencil className="w-3 h-3" /> Edit Fixture
                    </Button>
                    <Button
                      size="sm"
                      variant={normalizeStatus(m.status) === "Live" ? "default" : "outline"}
                      onClick={() => window.location.assign(`/matches/${m.id}`)}
                      className="h-8 text-xs gap-1"
                      title="Open the canonical Match Centre"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {normalizeStatus(m.status) === "Completed" ? "View Match" : normalizeStatus(m.status) === "Live" ? "Open Live Match" : "Match Centre"}
                    </Button>
                  </div>
                )}
              </div>
              {/* Graphic buttons — visible to all */}
              <div className="px-4 pb-3 flex gap-2 flex-wrap">
                <PredictionButton match={m} size="sm" />
                {normalizeStatus(m.status) !== "Completed" && (
                  <MatchGraphicCard type="fixture" match={m} tournament={tournament} />
                )}
                {normalizeStatus(m.status) === "Completed" && (
                  <MatchGraphicCard type="match_result" match={m} tournament={tournament} />
                )}
                {isOrganizer && normalizeStatus(m.status) !== "Completed" && (
                  <KickoffGraphicButton match={m} size="sm" variant="outline" label="Kickoff Graphic" className="text-xs h-8" />
                )}
              </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {editingFixture && (
        <ManualMatchModal
          open={!!editingFixture}
          onClose={() => { setEditingFixture(null); refreshTournamentData(); }}
          tournamentId={tournamentId}
          competitionId={editingFixture.competition_id || tournament?.competition_id || null}
          seasonId={editingFixture.season_id || null}
          teams={teams}
          match={editingFixture}
        />
      )}
    </div>
  );
}
