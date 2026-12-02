import useCanManageTournament from '@/hooks/useCanManageTournament';
import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { useNavigate, Link } from "react-router-dom";
import { ChevronLeft, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STATUS_COLORS } from "@/lib/constants";
import EventSetupTab from "@/components/athletics/EventSetupTab";
import AthletesTab from "@/components/athletics/AthletesTab";
import ChampionshipStandings from "@/components/athletics/ChampionshipStandings";
import RelayTeamsTab from "@/components/athletics/RelayTeamsTab";
import { toast } from "sonner";

export default function AthleticsManage() {
  const urlParams = new URLSearchParams(window.location.search);
  const tournamentId = urlParams.get("id");
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = useCanManageTournament(tournamentId);

  const { data: tournament } = useQuery({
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
  const closeMeet = useMutation({
    mutationFn: () => skor.functions.invoke("closeSportTournament", { tournament_id: tournamentId }),
    onSuccess: result => {
      toast.success("Athletics meet closed and published to Hall of Fame");
      queryClient.invalidateQueries();
      if (result?.data?.competition_id) navigate(`/hall-of-fame?competition=${result.data.competition_id}`);
    },
    onError: error => toast.error(error.message || "Could not close athletics meet"),
  });

  if (!tournament) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const isOrganizer = canManage || user?.id === tournament.created_by || ["admin", "super_admin"].includes(user?.role);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back</span>
      </button>

      <div className="mb-8 flex items-start justify-between flex-wrap gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">🏃 Manage Athletics Meet</p>
          <h1 className="font-heading text-4xl">{tournament.name}</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {tournament.location_city}, {tournament.location_state}
            {tournament.start_date && ` · ${tournament.start_date}`}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Badge className={`${STATUS_COLORS[tournament.status] || ""}`}>{tournament.status}</Badge>
          {isOrganizer && <Button variant="destructive" size="sm" onClick={() => closeMeet.mutate()} disabled={closeMeet.isPending || tournament.status === "Completed"}>{tournament.status === "Completed" ? "Meet closed" : "Close meet"}</Button>}
          {tournament.competition_id && <Link to={`/hall-of-fame?competition=${tournament.competition_id}`}><Button variant="outline" size="sm">Hall of Fame</Button></Link>}
          <Link to={`/athletics?id=${tournamentId}`}>
            <Button variant="outline" size="sm" className="border-border gap-1">
              <Trophy className="w-4 h-4" /> Public Page
            </Button>
          </Link>
          <a href={`/athletics/report?id=${encodeURIComponent(tournamentId)}&mode=startlist`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm">Start lists</Button></a>
          <a href={`/athletics/report?id=${encodeURIComponent(tournamentId)}`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm">Results report</Button></a>
          <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/athletics/register?id=${tournamentId}`); }}>Copy registration link</Button>
        </div>
      </div>

      <Tabs defaultValue="events">
        <TabsList className="bg-secondary mb-6">
          <TabsTrigger value="events">Events ({events.length})</TabsTrigger>
          <TabsTrigger value="athletes">Athletes</TabsTrigger>
          <TabsTrigger value="standings">Standings</TabsTrigger>
          <TabsTrigger value="relays">Relays</TabsTrigger>
        </TabsList>

        <TabsContent value="events">
          <EventSetupTab
            tournamentId={tournamentId}
            events={events}
            isOrganizer={isOrganizer}
            onRefresh={() => queryClient.invalidateQueries({ queryKey: ["athletics-events", tournamentId] })}
          />
        </TabsContent>
        <TabsContent value="athletes">
          <AthletesTab tournamentId={tournamentId} isOrganizer={isOrganizer} />
        </TabsContent>
        <TabsContent value="standings">
          <ChampionshipStandings tournamentId={tournamentId} pointsLog={pointsLog} showBreakdown />
        </TabsContent>
        <TabsContent value="relays"><RelayTeamsTab tournamentId={tournamentId} events={events} isOrganizer={isOrganizer} /></TabsContent>
      </Tabs>
    </div>
  );
}
