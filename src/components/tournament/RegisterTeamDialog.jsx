import React, { useState, useEffect } from "react";
import { withMyContact } from "@/lib/playerContacts";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { skor } from "@/api/skorClient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { formatCurrency } from "@/lib/constants";
import { toast } from "sonner";
import { Search, PlusCircle } from "lucide-react";
import { isValidMobile, MOBILE_HINT } from "@/lib/phone";



const registerSlugify = (v = "") =>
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

export default function RegisterTeamDialog({ open, onClose, tournament, organizerMode = false }) {
  const [form, setForm] = useState({ name: "", captain_name: "", captain_whatsapp: "", payer_email: "" });
  const [mode, setMode] = useState("existing");
  const [clubSearch, setClubSearch] = useState("");
  const [selectedClub, setSelectedClub] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const fee = tournament?.registration_fee || 0;
  const money = (v) => formatCurrency(v, tournament?.currency_code, tournament?.locale || "en");

  // Fetch player profile for pre-filling whatsapp
  const { data: playerProfiles = [] } = useQuery({
    queryKey: ["player-profile-dialog", user?.id],
    queryFn: async () => withMyContact(await skor.entities.PlayerProfile.filter({ user_id: user.id })),
    enabled: !!user?.id && open,
  });
  const playerProfile = playerProfiles[0];

  const { data: clubResults = [] } = useQuery({
    queryKey: ["register-team-club-search", clubSearch],
    queryFn: async () => {
      if (clubSearch.trim().length < 2) return [];
      const rows = await skor.entities.Club.list?.("name", 1000) || [];
      const q = clubSearch.trim().toLowerCase();
      return rows.filter(c => String(c.name || "").toLowerCase().includes(q)).slice(0, 8);
    },
    enabled: open && mode === "existing" && clubSearch.trim().length >= 2,
  });

  // Pre-fill from user account + player profile
  useEffect(() => {
    if (!open || !user) return;
    setForm(prev => ({
      ...prev,
      captain_name: prev.captain_name || (organizerMode ? "" : user.full_name || ""),
      payer_email: prev.payer_email || (organizerMode ? "" : user.email || ""),
      captain_whatsapp: prev.captain_whatsapp || (organizerMode ? "" : playerProfile?.whatsapp || ""),
    }));
  }, [open, user, playerProfile, organizerMode]);

  const handleSubmit = async () => {
    const organizerExisting = organizerMode && mode === "existing";
    const effectiveName = organizerExisting ? selectedClub?.name : form.name;
    const effectiveCaptain = organizerExisting ? (selectedClub?.captain_name || "") : form.captain_name;
    const effectiveWhatsapp = organizerExisting ? (selectedClub?.captain_whatsapp || "") : form.captain_whatsapp;
    const effectiveEmail = organizerExisting ? (selectedClub?.manager_email || user?.email || "") : form.payer_email;
    if (!effectiveName?.trim()) { toast.error(organizerExisting ? "Search and select an existing SKOR club" : "Team name is required"); return; }
    if (!organizerExisting && !effectiveWhatsapp?.trim()) { toast.error("Captain WhatsApp is required"); return; }
    if (!organizerExisting && !isValidMobile(effectiveWhatsapp)) { toast.error(`Captain WhatsApp number is not valid. ${MOBILE_HINT}`); return; }
    if (!organizerExisting && !effectiveEmail?.trim()) { toast.error("Email is required"); return; }
    setSubmitting(true);
    try {
      let club = selectedClub || await first(skor.entities.Club, { name: effectiveName });
      if (!club && mode === "existing") { toast.error("Select an existing SKOR club or choose Register new club"); setSubmitting(false); return; }
      if (!club) {
        club = await skor.entities.Club.create({
          name: form.name,
          slug: `${registerSlugify(form.name)}-${Math.random().toString(36).slice(2, 6)}`,
          // An organiser adding a club to their own competition does not become its manager: the club stays
          // unclaimed until the real club claims it. A team registering itself manages its own club.
          manager_user_id: organizerMode ? null : (user?.id || ""),
          manager_email: organizerMode ? null : (user?.email || effectiveEmail),
          claim_status: organizerMode ? "unclaimed" : "claimed",
          captain_name: effectiveCaptain,
          captain_whatsapp: effectiveWhatsapp,
          is_public: true,
          registration_kind: "club",
        });
      }

      const existingTournamentTeams = await skor.entities.Team.filter({ tournament_id: tournament.id });
      const duplicate = (existingTournamentTeams || []).find(t =>
        (club?.id && t.club_id === club.id) ||
        String(t.name || "").trim().toLowerCase() === String(effectiveName || "").trim().toLowerCase()
      );
      if (duplicate) {
        toast.error(`${effectiveName} is already registered in this tournament`);
        setSubmitting(false);
        return;
      }

      const team = await skor.entities.Team.create({
        tournament_id: tournament.id,
        competition_id: tournament.competition_id || "",
        season_id: tournament.season_id || "",
        club_id: club?.id || "",
        name: effectiveName,
        captain_name: effectiveCaptain,
        captain_whatsapp: effectiveWhatsapp,
        payer_email: effectiveEmail,
        manager_user_id: organizerMode ? null : (user?.id || ""),
        manager_email: organizerMode ? null : (user?.email || effectiveEmail),
        amount_due: fee,
        amount_paid: 0,
        registration_status: organizerMode ? "Confirmed" : (fee > 0 ? "Pending" : "Confirmed"),
        registration_kind: "tournament_registration",
        is_permanent: false,
      });

      let registration = null;
      if (club?.id && skor.entities.TeamRegistration?.create) {
        registration = await skor.entities.TeamRegistration.create({
          club_id: club.id,
          team_id: team.id,
          tournament_id: tournament.id,
          competition_id: tournament.competition_id || "",
          season_id: tournament.season_id || "",
          display_name: effectiveName,
          manager_user_id: organizerMode ? null : (user?.id || ""),
          manager_email: organizerMode ? null : (user?.email || effectiveEmail),
          captain_name: effectiveCaptain,
          captain_whatsapp: effectiveWhatsapp,
          registration_status: organizerMode ? "approved" : (fee > 0 ? "pending" : "approved"),
          payment_status: fee > 0 ? "pending" : "paid",
          amount_due_kobo: toKobo(fee),
          amount_paid_kobo: 0,
        });
      }

      if (club?.id && tournament.season_id && tournament.competition_id && skor.entities.SeasonClub?.create) {
        const existingSeasonClub = await first(skor.entities.SeasonClub, {
          club_id: club.id,
          season_id: tournament.season_id,
        });
        if (!existingSeasonClub) {
          await skor.entities.SeasonClub.create({
            club_id: club.id,
            team_id: team.id,
            season_id: tournament.season_id,
            competition_id: tournament.competition_id,
            season_manager_id: organizerMode ? null : (user?.id || ""),
            season_manager_email: organizerMode ? null : (user?.email || effectiveEmail),
            season_coach_name: form.captain_name,
            registration_status: organizerMode ? "approved" : (fee > 0 ? "pending" : "approved"),
            payment_status: fee > 0 ? "pending" : "paid",
            amount_due_kobo: toKobo(fee),
            amount_paid_kobo: 0,
          });
        }
      }

      if (registration?.id) {
        await skor.entities.Team.update(team.id, { team_registration_id: registration.id });
      }

      await skor.entities.Standing.create({
        tournament_id: tournament.id,
        team_id: team.id,
        team_name: effectiveName,
        club_id: club?.id || "",
        competition_id: tournament.competition_id || "",
        season_id: tournament.season_id || "",
      });

      queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      queryClient.invalidateQueries({ queryKey: ["tournament-standings"] });
      queryClient.invalidateQueries({ queryKey: ["season-teams"] });

      if (fee > 0 && !organizerMode) {
        const res = await skor.functions.invoke("paystackInit", {
          email: form.payer_email,
          amount_kobo: fee * 100,
          team_id: team.id,
          tournament_id: tournament.id,
          callback_url: `${window.location.origin}/manage?id=${tournament.id}`,
          organizer_email: tournament.created_by,
        });
        const { authorization_url } = res.data;
        setForm({ name: "", captain_name: "", captain_whatsapp: "", payer_email: "" });
        onClose();
        if (authorization_url) window.open(authorization_url, "_blank");
      } else {
        toast.success(`${effectiveName} registered successfully!`);
        setForm({ name: "", captain_name: "", captain_whatsapp: "", payer_email: "" });
        onClose();
      }
    } catch (err) {
      console.error("Team registration failed:", err);
      toast.error(err?.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const update = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md bg-card border-border fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">{organizerMode ? "Add Team to Tournament" : "Register Your Team"}</DialogTitle>
          {fee > 0 && <p className="text-sm text-muted-foreground">Registration fee: {money(fee)}</p>}
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-1">
            <Button type="button" variant={mode === "existing" ? "default" : "ghost"} onClick={()=>{setMode("existing");setSelectedClub(null);setForm(v=>({...v,name:""}))}} className="gap-2"><Search className="w-4 h-4"/>Existing SKOR club</Button>
            <Button type="button" variant={mode === "new" ? "default" : "ghost"} onClick={()=>{setMode("new");setSelectedClub(null)}} className="gap-2"><PlusCircle className="w-4 h-4"/>New club</Button>
          </div>
          {mode === "existing" ? <div>
            <Label>Search clubs</Label>
            <Input value={clubSearch} onChange={e=>{setClubSearch(e.target.value);setSelectedClub(null)}} placeholder="Search SKOR club name" className="bg-secondary" />
            {selectedClub ? <div className="mt-2 space-y-3"><div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"><span className="font-semibold">{selectedClub.name}</span><span className="ml-2 text-xs text-muted-foreground">SKOR club selected</span></div>{!organizerMode && <div><Label>Team / squad name</Label><Input value={form.name} onChange={e=>update("name",e.target.value)} placeholder={`${selectedClub.name} or e.g. ${selectedClub.name} U17`} className="bg-secondary"/><p className="mt-1 text-xs text-muted-foreground">Use the club name for its first team, or enter U17, U19, Women, B Team or another squad identity.</p></div>}</div> : clubResults.length > 0 && <div className="mt-2 max-h-48 overflow-auto rounded-xl border border-border bg-card">{clubResults.map(c=><button type="button" key={c.id} onClick={()=>{setSelectedClub(c);setForm(v=>({...v,name:c.name||v.name}));setClubSearch(c.name||"")}} className="w-full border-b border-border/60 px-3 py-3 text-left text-sm hover:bg-secondary last:border-0">{c.name}</button>)}</div>}
          </div> : <div>
            <Label>Club / team name</Label>
            <Input value={form.name} onChange={e => update("name", e.target.value)} placeholder="e.g. Lagos FC" className="bg-secondary" />
            <p className="mt-1 text-xs text-muted-foreground">A new SKOR club identity will be created and reused in future seasons.</p>
          </div>}
          {!(organizerMode && mode === "existing") && <>
          <div>
            <Label>Captain Name</Label>
            <Input value={form.captain_name} onChange={e => update("captain_name", e.target.value)} className="bg-secondary" />
          </div>
          <div>
            <Label>
              Captain WhatsApp *
              {playerProfile?.whatsapp && <span className="text-xs text-primary ml-1">(from your profile)</span>}
            </Label>
            <Input value={form.captain_whatsapp} onChange={e => update("captain_whatsapp", e.target.value)} placeholder="+country code + number" className="bg-secondary" />
          </div>
          <div>
            <Label>
              Email *
              {user?.email && <span className="text-xs text-primary ml-1">(from your account)</span>}
            </Label>
            <Input type="email" value={form.payer_email} onChange={e => update("payer_email", e.target.value)} className="bg-secondary" />
          </div>
          </>}
        </div>
        <Button onClick={handleSubmit} disabled={submitting || (mode === "existing" ? !selectedClub : !form.name) || (!(organizerMode && mode === "existing") && (!form.captain_whatsapp || !form.payer_email))} className="w-full bg-primary text-primary-foreground">
          {submitting ? "Processing..." : organizerMode ? "Add Team" : fee > 0 ? `Register & Pay ${money(fee)} via Paystack` : "Register Team"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}