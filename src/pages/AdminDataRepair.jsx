
import React, { useMemo, useState } from "react";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Wrench, Users, Activity, Database, CheckCircle2, AlertTriangle } from "lucide-react";

const safeList = async (entity, filter = {}, limit = 1000) => {
  try {
    if (!entity?.filter) return [];
    return await entity.filter(filter, "", limit);
  } catch (error) {
    console.warn("[AdminDataRepair]", error);
    return [];
  }
};

const normalize = (value = "") =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

const emailOf = (row = {}) =>
  normalize(row.email || row.player_email || row.created_by || row.user_email || "");

const nameOf = (row = {}) =>
  normalize(row.full_name || row.display_name || row.name || row.player_name || "");

function buildProfileIndexes(profiles = []) {
  const byEmail = new Map();
  const byName = new Map();
  const byId = new Map();

  profiles.forEach((profile) => {
    if (!profile?.id) return;
    byId.set(profile.id, profile);

    const email = emailOf(profile);
    if (email && !byEmail.has(email)) byEmail.set(email, profile);

    const name = nameOf(profile);
    if (name && !byName.has(name)) byName.set(name, profile);
  });

  return { byEmail, byName, byId };
}

function resolveProfileForTournamentPlayer(tp, indexes) {
  if (!tp) return null;

  if (tp.profile_id && indexes.byId.has(tp.profile_id)) {
    return indexes.byId.get(tp.profile_id);
  }

  const email = emailOf(tp);
  if (email && indexes.byEmail.has(email)) {
    return indexes.byEmail.get(email);
  }

  const name = nameOf(tp);
  if (name && indexes.byName.has(name)) {
    return indexes.byName.get(name);
  }

  return null;
}

function resolveProfileForMatchEvent(event, tournamentPlayerMap, indexes) {
  if (!event) return null;

  if (event.profile_id && indexes.byId.has(event.profile_id)) {
    return indexes.byId.get(event.profile_id);
  }

  if (event.tournament_player_id && tournamentPlayerMap.has(event.tournament_player_id)) {
    const tp = tournamentPlayerMap.get(event.tournament_player_id);
    const profile = resolveProfileForTournamentPlayer(tp, indexes);
    if (profile) return profile;
  }

  const name = nameOf(event);
  if (name && indexes.byName.has(name)) {
    return indexes.byName.get(name);
  }

  return null;
}

async function incrementPlayerStats({ profile, event, existingStats }) {
  if (!profile?.id || !skor.entities.PlayerStats?.create) return false;

  const key = [
    profile.id,
    event.tournament_id || "global",
    event.season_id || "",
  ].join("::");

  let stat = existingStats.get(key);
  const patch = {
    profile_id: profile.id,
    player_profile_id: profile.id,
    player_name: profile.full_name || profile.display_name || profile.name || event.player_name || "Player",
    tournament_id: event.tournament_id || "",
    season_id: event.season_id || "",
    team_id: event.team_id || "",
  };

  const type = normalize(event.event_type);
  const currentGoals = Number(stat?.goals || 0);
  const currentAssists = Number(stat?.assists || 0);
  const currentYellow = Number(stat?.yellow_cards || 0);
  const currentRed = Number(stat?.red_cards || 0);

  if (type === "goal" || type === "penalty_goal") patch.goals = currentGoals + 1;
  if (type === "assist") patch.assists = currentAssists + 1;
  if (type === "yellow_card") patch.yellow_cards = currentYellow + 1;
  if (type === "red_card") patch.red_cards = currentRed + 1;

  try {
    if (stat?.id && skor.entities.PlayerStats.update) {
      await skor.entities.PlayerStats.update(stat.id, { ...stat, ...patch });
      existingStats.set(key, { ...stat, ...patch });
    } else {
      const created = await skor.entities.PlayerStats.create(patch);
      existingStats.set(key, created);
    }
    return true;
  } catch (error) {
    console.warn("[AdminDataRepair] PlayerStats sync failed", error);
    return false;
  }
}

export default function AdminDataRepair() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const summary = useMemo(() => result || {
    tournamentPlayersLinked: 0,
    matchEventsLinked: 0,
    statsSynced: 0,
    skippedEvents: 0,
    errors: 0,
  }, [result]);

  const runRepair = async () => {
    setRunning(true);
    setResult(null);

    const report = {
      tournamentPlayersLinked: 0,
      matchEventsLinked: 0,
      statsSynced: 0,
      skippedEvents: 0,
      errors: 0,
      notes: [],
    };

    try {
      const [
        profiles,
        tournamentPlayers,
        matchEvents,
        existingPlayerStats,
      ] = await Promise.all([
        safeList(skor.entities.PlayerProfile, {}, 5000),
        safeList(skor.entities.TournamentPlayer, {}, 5000),
        safeList(skor.entities.MatchEvent, {}, 10000),
        safeList(skor.entities.PlayerStats, {}, 10000),
      ]);

      const indexes = buildProfileIndexes(profiles);
      const tournamentPlayerMap = new Map(tournamentPlayers.map((tp) => [tp.id, tp]));
      const statsMap = new Map();

      existingPlayerStats.forEach((stat) => {
        const key = [
          stat.profile_id || stat.player_profile_id || stat.player_id || "",
          stat.tournament_id || "global",
          stat.season_id || "",
        ].join("::");
        if (!statsMap.has(key)) statsMap.set(key, stat);
      });

      for (const tp of tournamentPlayers) {
        if (tp.profile_id) continue;
        const profile = resolveProfileForTournamentPlayer(tp, indexes);
        if (!profile?.id) continue;

        try {
          await skor.entities.TournamentPlayer.update(tp.id, {
            ...tp,
            profile_id: profile.id,
          });
          tournamentPlayerMap.set(tp.id, { ...tp, profile_id: profile.id });
          report.tournamentPlayersLinked += 1;
        } catch (error) {
          console.warn("[AdminDataRepair] TournamentPlayer update failed", error);
          report.errors += 1;
        }
      }

      for (const event of matchEvents) {
        const profile = resolveProfileForMatchEvent(event, tournamentPlayerMap, indexes);

        if (!profile?.id) {
          report.skippedEvents += 1;
          continue;
        }

        let repairedEvent = event;

        if (!event.profile_id && skor.entities.MatchEvent?.update) {
          try {
            repairedEvent = {
              ...event,
              profile_id: profile.id,
              player_profile_id: profile.id,
            };
            await skor.entities.MatchEvent.update(event.id, repairedEvent);
            report.matchEventsLinked += 1;
          } catch (error) {
            console.warn("[AdminDataRepair] MatchEvent update failed", error);
            report.errors += 1;
          }
        }

        const synced = await incrementPlayerStats({
          profile,
          event: repairedEvent,
          existingStats: statsMap,
        });

        if (synced) report.statsSynced += 1;
      }

      report.notes.push(`Scanned ${profiles.length} profiles, ${tournamentPlayers.length} tournament players, and ${matchEvents.length} match events.`);
      setResult(report);
      toast.success("Identity/stat repair completed");
    } catch (error) {
      console.error(error);
      report.errors += 1;
      report.notes.push(error?.message || "Repair failed.");
      setResult(report);
      toast.error("Repair failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-black text-white flex items-center justify-center">
          <Wrench className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-3xl font-black">Data Repair</h1>
          <p className="text-slate-500">
            Backfill old player, tournament player, match event, and stat records into the new canonical PlayerProfile identity system.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Run Player Identity + Stats Backfill</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-slate-600">
            Use this after uploading the new code. It connects old records that were created before <code>profile_id</code> became the single source of truth.
          </p>

          <Button onClick={runRepair} disabled={running} className="gap-2">
            <Database className="w-4 h-4" />
            {running ? "Repairing..." : "Run Repair Now"}
          </Button>

          <div className="grid md:grid-cols-5 gap-4 pt-4">
            <Metric icon={Users} label="Tournament Players Linked" value={summary.tournamentPlayersLinked} />
            <Metric icon={Activity} label="Match Events Linked" value={summary.matchEventsLinked} />
            <Metric icon={CheckCircle2} label="Stats Synced" value={summary.statsSynced} />
            <Metric icon={AlertTriangle} label="Skipped Events" value={summary.skippedEvents} />
            <Metric icon={AlertTriangle} label="Errors" value={summary.errors} danger={summary.errors > 0} />
          </div>

          {summary.notes?.length > 0 && (
            <div className="rounded-xl border p-4 bg-slate-50">
              <div className="font-semibold mb-2">Repair Notes</div>
              <ul className="list-disc pl-5 text-sm text-slate-600">
                {summary.notes.map((note, index) => <li key={index}>{note}</li>)}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Why this page is needed</CardTitle>
        </CardHeader>
        <CardContent className="text-slate-600 space-y-2">
          <p>Uploading new code only affects new records. Old match events still need to be repaired once.</p>
          <p>After running this, old events should start appearing correctly in player stats, rankings, Golden Boot, and public player pages.</p>
          <Badge variant="outline">Canonical ID: PlayerProfile.id</Badge>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value, danger = false }) {
  return (
    <div className="rounded-2xl border p-4 bg-white">
      <div className="flex items-center gap-2 text-sm text-slate-500 mb-2">
        <Icon className={danger ? "w-4 h-4 text-red-500" : "w-4 h-4"} />
        {label}
      </div>
      <div className={danger ? "text-3xl font-black text-red-600" : "text-3xl font-black"}>
        {value || 0}
      </div>
    </div>
  );
}
