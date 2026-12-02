
import React, { useState } from "react";
import { withPlayerContacts } from "@/lib/playerContacts";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Shield, ArrowRight, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

const slugify = (v = "") =>
  String(v || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const toKobo = (value = 0) => {
  const n = Number(value || 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

async function first(entity, filter) {
  try {
    const rows = await entity.filter(filter);
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

export default function ConvertToClubButton({ team, tournament }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [converting, setConverting] = useState(false);
  const [done, setDone] = useState(false);

  const handleConvert = async () => {
    setConverting(true);

    try {
      // 1. Create/reuse permanent Club identity.
      // IMPORTANT: Club is now the permanent identity, not Team.is_permanent.
      let club = team.club_id
        ? await first(skor.entities.Club, { id: team.club_id })
        : null;

      if (!club) {
        const existingByName = await first(skor.entities.Club, { name: team.name });
        club = existingByName || await skor.entities.Club.create({
          name: team.name,
          slug: `${slugify(team.name)}-${Math.random().toString(36).slice(2, 6)}`,
          logo_url: team.logo_url || "",
          city: team.city || "",
          state: team.state || "",
          description: team.description || "",
          is_public: true,
          // The competition organiser converting a team does not become the club's manager.
          ...(user?.id && String(tournament?.created_by || "") === String(user.id)
            ? { manager_user_id: team.manager_user_id || null, manager_email: team.manager_email || null, claim_status: "unclaimed" }
            : { manager_user_id: user?.id || team.manager_user_id || "", manager_email: user?.email || team.manager_email || team.payer_email || "" }),
          captain_name: team.captain_name || "",
          captain_whatsapp: team.captain_whatsapp || "",
          registration_kind: "club",
          total_seasons: 0,
          total_matches: 0,
          total_wins: 0,
          total_draws: 0,
          total_losses: 0,
          total_goals_scored: 0,
          total_goals_conceded: 0,
          total_trophies: 0,
        });
      }

      if (!club?.id) throw new Error("Club could not be created.");

      // 2. Link old tournament Team row to permanent Club.
      // This Team row remains the tournament registration used by existing match/fixture code.
      await skor.entities.Team.update(team.id, {
        ...team,
        club_id: club.id,
        tournament_id: team.tournament_id || tournament?.id || "",
        competition_id: team.competition_id || tournament?.competition_id || "",
        season_id: team.season_id || tournament?.season_id || "",
        registration_kind: "tournament_registration",
        is_permanent: false,
      });

      // 3. Create clean TeamRegistration row.
      let registration = null;
      if (skor.entities.TeamRegistration?.filter) {
        registration = await first(skor.entities.TeamRegistration, {
          club_id: club.id,
          tournament_id: team.tournament_id || tournament?.id,
        });

        if (!registration) {
          registration = await skor.entities.TeamRegistration.create({
            club_id: club.id,
            team_id: team.id,
            tournament_id: team.tournament_id || tournament?.id || "",
            competition_id: team.competition_id || tournament?.competition_id || "",
            season_id: team.season_id || tournament?.season_id || "",
            display_name: team.name,
            manager_user_id: user?.id || team.manager_user_id || "",
            manager_email: user?.email || team.manager_email || team.payer_email || "",
            captain_name: team.captain_name || "",
            captain_whatsapp: team.captain_whatsapp || "",
            registration_status: team.registration_status || "approved",
            payment_status: team.payment_status || "pending",
            amount_due_kobo: toKobo(team.amount_due || tournament?.registration_fee || 0),
            amount_paid_kobo: toKobo(team.amount_paid || 0),
          });
        }
      }

      // 4. Also create SeasonClub bridge for pages that already read SeasonClub.
      if (skor.entities.SeasonClub?.create && (team.season_id || tournament?.season_id) && (team.competition_id || tournament?.competition_id)) {
        const existingSeasonClub = await first(skor.entities.SeasonClub, {
          club_id: club.id,
          season_id: team.season_id || tournament?.season_id,
        });
        if (!existingSeasonClub) {
          await skor.entities.SeasonClub.create({
            club_id: club.id,
            season_id: team.season_id || tournament?.season_id,
            competition_id: team.competition_id || tournament?.competition_id,
            season_manager_id: user?.id || team.manager_user_id || "",
            season_manager_email: user?.email || team.manager_email || team.payer_email || "",
            season_coach_name: team.captain_name || "",
            registration_status: team.registration_status === "Confirmed" ? "approved" : "pending",
            payment_status: Number(team.amount_paid || 0) >= Number(team.amount_due || 0) ? "paid" : "pending",
            amount_due_kobo: toKobo(team.amount_due || tournament?.registration_fee || 0),
            amount_paid_kobo: toKobo(team.amount_paid || 0),
          });
        }
      }

      if (registration?.id) {
        await skor.entities.Team.update(team.id, { team_registration_id: registration.id, club_id: club.id });
      }

      // 5. Copy tournament players as permanent squad players into club.
      const tournamentPlayers = await skor.entities.TournamentPlayer.filter({
        team_id: team.id,
        tournament_id: team.tournament_id || tournament?.id,
      });

      if (skor.entities.TeamPlayer?.create) {
        const withContacts = await withPlayerContacts("tournament_players", tournamentPlayers);
        await Promise.all(withContacts.map(async (tp) => {
          const existing = await first(skor.entities.TeamPlayer, {
            team_id: club.id,
            display_name: tp.display_name,
          });
          if (existing) return existing;
          return skor.entities.TeamPlayer.create({
            team_id: club.id,
            club_id: club.id,
            player_id: tp.player_id || undefined,
            profile_id: tp.profile_id || undefined,
            display_name: tp.display_name,
            photo_url: tp.photo_url || undefined,
            position: tp.position || undefined,
            jersey_number: tp.jersey_number || undefined,
            player_email: tp.player_email || undefined,
            player_phone: tp.player_phone || undefined,
            status: "active",
          });
        }));
      }

      qc.invalidateQueries({ queryKey: ["my-clubs"] });
      qc.invalidateQueries({ queryKey: ["my-permanent-teams"] });
      qc.invalidateQueries({ queryKey: ["my-registered-teams"] });
      qc.invalidateQueries({ queryKey: ["my-team-registrations"] });
      setDone(true);
      toast.success(`${team.name} is now linked to a permanent club.`);
    } catch (error) {
      console.error(error);
      toast.error(error?.message || "Failed to convert team to club.");
    } finally {
      setConverting(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        className="gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
      >
        <Shield className="w-3.5 h-3.5" /> Convert to Club
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card border-border max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Convert to Permanent Club</DialogTitle>
          </DialogHeader>

          {done ? (
            <div className="text-center py-6">
              <CheckCircle2 className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="font-heading text-lg">Conversion Complete</p>
              <p className="text-sm text-muted-foreground mt-1">
                <strong>{team.name}</strong> is now a permanent Club. This tournament entry remains as its TeamRegistration.
              </p>
              <Button className="mt-4 w-full" onClick={() => { setOpen(false); setDone(false); }}>Done</Button>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-xl bg-secondary/50 space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  <span>Create/reuse permanent <strong>Club</strong> identity</span>
                </div>
                <div className="flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  <span>Keep old Team row as this tournament registration</span>
                </div>
                <div className="flex items-center gap-2">
                  <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  <span>Create TeamRegistration / SeasonClub bridge</span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Clean structure after conversion: Club → TeamRegistration/TournamentTeam → TournamentPlayer.
              </p>
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setOpen(false)} className="flex-1">Cancel</Button>
                <Button onClick={handleConvert} disabled={converting} className="flex-1 bg-primary text-primary-foreground">
                  {converting ? "Converting..." : "Convert Now"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
