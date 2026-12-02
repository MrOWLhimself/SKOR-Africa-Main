import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ChevronLeft, User } from "lucide-react";
import AthleteOverviewTab from "@/components/athletics/athlete/AthleteOverviewTab";
import AthletePBsTab from "@/components/athletics/athlete/AthletePBsTab";
import AthleteHistoryTab from "@/components/athletics/athlete/AthleteHistoryTab";
import AthleteMedalsTab from "@/components/athletics/athlete/AthleteMedalsTab";
import AthleteStatsTab from "@/components/athletics/athlete/AthleteStatsTab";

export default function AthleticsAthlete() {
  const urlParams = new URLSearchParams(window.location.search);
  const registrationId = urlParams.get("id"); // AthleticsRegistration id or profile_id
  const profileId = urlParams.get("profile"); // PlayerProfile id
  const { user } = useAuth();

  // Load by registration id
  const { data: registration } = useQuery({
    queryKey: ["athletics-reg", registrationId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ id: registrationId }),
    select: d => d?.[0],
    enabled: !!registrationId && !profileId,
  });

  const resolvedProfileId = profileId || registration?.profile_id;

  // Load all registrations for this profile (career across meets)
  const { data: allRegistrations = [] } = useQuery({
    queryKey: ["athletics-regs-profile", resolvedProfileId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ profile_id: resolvedProfileId }, "-created_date", 100),
    enabled: !!resolvedProfileId,
  });

  // Personal bests
  const { data: pbs = [] } = useQuery({
    queryKey: ["athlete-pbs", resolvedProfileId],
    queryFn: () => skor.entities.AthletePersonalBest.filter({ profile_id: resolvedProfileId }, "discipline", 50),
    enabled: !!resolvedProfileId,
  });

  // All entries (results) linked to this athlete across tournaments
  const athleteId = registrationId || (allRegistrations[0]?.id);
  const tournamentIds = [...new Set(allRegistrations.map(r => r.tournament_id))];

  const { data: allEntries = [] } = useQuery({
    queryKey: ["athlete-entries", profileId || registration?.profile_id],
    queryFn: async () => {
      if (!allRegistrations.length) return [];
      const regIds = allRegistrations.map(r => r.id);
      const results = await Promise.all(
        regIds.map(id => skor.entities.AthleticsEntry.filter({ athlete_id: id }, "-created_date", 50))
      );
      return results.flat();
    },
    enabled: allRegistrations.length > 0,
  });

  // Championship points
  const { data: pointsLog = [] } = useQuery({
    queryKey: ["athlete-points", profileId || registration?.profile_id],
    queryFn: async () => {
      if (!allRegistrations.length) return [];
      const results = await Promise.all(
        allRegistrations.map(r =>
          skor.entities.ChampionshipPointsLog.filter({ athlete_name: r.athlete_name }, "-created_date", 50)
        )
      );
      return results.flat();
    },
    enabled: allRegistrations.length > 0,
  });

  // Load tournaments for labels
  const { data: tournaments = [] } = useQuery({
    queryKey: ["athletics-tournaments-athlete", tournamentIds.join(",")],
    queryFn: () => skor.entities.Tournament.list("-created_date", 100),
    enabled: tournamentIds.length > 0,
  });

  const tournamentMap = Object.fromEntries(tournaments.map(t => [t.id, t]));

  // Events for labels
  const { data: events = [] } = useQuery({
    queryKey: ["athletics-events-all"],
    queryFn: () => skor.entities.AthleticsEvent.list("-created_date", 300),
    enabled: allEntries.length > 0,
  });
  const eventMap = Object.fromEntries(events.map(e => [e.id, e]));

  const displayReg = registration || allRegistrations[0];

  if (!displayReg) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const athleteName = displayReg.athlete_name;
  const teamName = displayReg.team_name;
  const gender = displayReg.gender;

  // Medals from entries
  const medals = allEntries.filter(e => e.position && e.position <= 3 && !e.special_code);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => window.history.back()} className="mb-6 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" /><span className="text-sm">Back</span>
      </button>

      {/* Hero */}
      <div className="bg-card border border-border/50 rounded-2xl p-6 mb-6 flex items-start gap-5">
        <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center font-heading text-4xl text-primary shrink-0 overflow-hidden">
          {displayReg.photo_url
            ? <img src={displayReg.photo_url} alt={athleteName} className="w-full h-full object-cover" />
            : athleteName?.charAt(0)?.toUpperCase() || <User className="w-8 h-8" />
          }
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="font-heading text-3xl sm:text-4xl">{athleteName}</h1>
          <div className="flex flex-wrap gap-2 mt-2">
            {teamName && <Badge variant="outline" className="text-xs">{teamName}</Badge>}
            <Badge variant="outline" className="text-xs capitalize">{gender}</Badge>
            {pbs.length > 0 && (
              <Badge className="text-xs bg-primary/10 text-primary border border-primary/30">
                {pbs.length} PB{pbs.length !== 1 ? "s" : ""}
              </Badge>
            )}
          </div>
          <div className="flex gap-4 mt-3 text-sm text-muted-foreground">
            <span>{allRegistrations.length} meet{allRegistrations.length !== 1 ? "s" : ""}</span>
            <span>{medals.filter(e => e.position === 1).length} 🥇 {medals.filter(e => e.position === 2).length} 🥈 {medals.filter(e => e.position === 3).length} 🥉</span>
          </div>
        </div>
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="bg-secondary mb-6 flex-wrap h-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="pbs">PBs</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="medals">Medals</TabsTrigger>
          <TabsTrigger value="stats">Stats</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <AthleteOverviewTab
            registrations={allRegistrations}
            entries={allEntries}
            pbs={pbs}
            pointsLog={pointsLog}
            tournamentMap={tournamentMap}
            eventMap={eventMap}
          />
        </TabsContent>
        <TabsContent value="pbs">
          <AthletePBsTab pbs={pbs} tournamentMap={tournamentMap} />
        </TabsContent>
        <TabsContent value="history">
          <AthleteHistoryTab
            registrations={allRegistrations}
            entries={allEntries}
            tournamentMap={tournamentMap}
            eventMap={eventMap}
          />
        </TabsContent>
        <TabsContent value="medals">
          <AthleteMedalsTab entries={medals} eventMap={eventMap} tournamentMap={tournamentMap} />
        </TabsContent>
        <TabsContent value="stats">
          <AthleteStatsTab entries={allEntries} pbs={pbs} pointsLog={pointsLog} tournamentMap={tournamentMap} eventMap={eventMap} registrations={allRegistrations} />
        </TabsContent>
      </Tabs>
    </div>
  );
}