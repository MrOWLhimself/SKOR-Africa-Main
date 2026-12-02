import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, Trophy, Calendar, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STATUS_COLORS } from "@/lib/constants";
import MeetProgramme from "@/components/athletics/MeetProgramme";
import MeetResults from "@/components/athletics/MeetResults";
import MeetAthletes from "@/components/athletics/MeetAthletes";
import MeetRecords from "@/components/athletics/MeetRecords";
import ChampionshipStandings from "@/components/athletics/ChampionshipStandings";

export default function AthleticsMeet() {
  const urlParams = new URLSearchParams(window.location.search);
  const tournamentId = urlParams.get("id");
  const navigate = useNavigate();

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }),
    select: d => d?.[0],
    enabled: !!tournamentId,
  });

  const { data: events = [] } = useQuery({
    queryKey: ["athletics-events", tournamentId],
    queryFn: () => skor.entities.AthleticsEvent.filter({ tournament_id: tournamentId }, "sort_order", 100),
    enabled: !!tournamentId,
  });

  const { data: pointsLog = [] } = useQuery({
    queryKey: ["championship-points", tournamentId],
    queryFn: () => skor.entities.ChampionshipPointsLog.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  if (isLoading || !tournament) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const completedEvents = events.filter(e => e.status === "completed").length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back</span>
      </button>

      {/* Header */}
      <div className="mb-8">
        {tournament.banner_url && (
          <div className="w-full h-40 rounded-2xl overflow-hidden mb-5 bg-secondary">
            <img src={tournament.banner_url} alt={tournament.name} className="w-full h-full object-cover" />
          </div>
        )}
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">🏃 Athletics Meet</p>
            <h1 className="font-heading text-4xl sm:text-5xl">{tournament.name}</h1>
            <p className="text-muted-foreground text-sm mt-2">
              {tournament.location_city && `${tournament.location_city}, ${tournament.location_state}`}
              {tournament.start_date && ` · ${tournament.start_date}`}
              {tournament.end_date && tournament.end_date !== tournament.start_date && ` — ${tournament.end_date}`}
            </p>
          </div>
          <div className="flex gap-2 items-center"><Badge className={`${STATUS_COLORS[tournament.status] || ""} text-xs`}>{tournament.status}</Badge>{tournament.competition_id&&<Link to={`/hall-of-fame?competition=${tournament.competition_id}`}><Button size="sm" variant="outline">Hall of Fame</Button></Link>}</div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-3 gap-3 mt-6">
          {[
            { icon: Calendar, label: "Events", value: `${completedEvents}/${events.length} done` },
            { icon: Trophy, label: "Points Logged", value: pointsLog.length },
            { icon: Users, label: "Organiser", value: tournament.organizer_name || "—" },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="bg-card border border-border/50 rounded-xl p-4">
              <Icon className="w-4 h-4 text-muted-foreground mb-1" />
              <p className="font-heading text-xl">{value}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <Tabs defaultValue="standings">
        <TabsList className="bg-secondary mb-6 flex-wrap h-auto">
          <TabsTrigger value="standings">Standings</TabsTrigger>
          <TabsTrigger value="programme">Programme</TabsTrigger>
          <TabsTrigger value="results">Results</TabsTrigger>
          <TabsTrigger value="athletes">Athletes</TabsTrigger>
          <TabsTrigger value="records">Records</TabsTrigger>
        </TabsList>

        <TabsContent value="standings">
          <ChampionshipStandings tournamentId={tournamentId} pointsLog={pointsLog} />
        </TabsContent>
        <TabsContent value="programme">
          <MeetProgramme events={events} tournamentId={tournamentId} />
        </TabsContent>
        <TabsContent value="results">
          <MeetResults events={events} tournamentId={tournamentId} />
        </TabsContent>
        <TabsContent value="athletes">
          <MeetAthletes tournamentId={tournamentId} />
        </TabsContent>
        <TabsContent value="records">
          <MeetRecords tournamentId={tournamentId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
