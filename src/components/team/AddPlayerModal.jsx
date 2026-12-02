import React, { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { buildCanonicalTournamentPlayerPayload } from "@/lib/playerIdentity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { UserPlus, Mail, Phone, Search } from "lucide-react";
import { normalizeMobile, MOBILE_HINT } from "@/lib/phone";
import GuardianConsentFields from "@/components/team/GuardianConsentFields";
import { EMPTY_GUARDIAN, validateAgeConsent, saveAgeConsent } from "@/lib/guardianConsent";

const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Guard", "Center", "Other"];

export default function AddPlayerModal({ open, onClose, team, tournament }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState("manual");
  const [saving, setSaving] = useState(false);
  const [existingPlayers, setExistingPlayers] = useState([]);

  useEffect(() => {
    if (open && team?.id) {
      skor.entities.TournamentPlayer.filter({ team_id: team.id })
        .then(setExistingPlayers)
        .catch(() => {});
    }
  }, [open, team?.id]);

  // Manual form
  const [form, setForm] = useState({
    display_name: "",
    player_email: "",
    player_phone: "",
    position: "",
    jersey_number: "",
  });

  // Email-based form
  const [searchEmail, setSearchEmail] = useState("");
  const [emailPosition, setEmailPosition] = useState("");
  const [emailJersey, setEmailJersey] = useState("");
  const [foundPlayer, setFoundPlayer] = useState(null);
  const [searching, setSearching] = useState(false);
  const [age, setAge] = useState(EMPTY_GUARDIAN);

  // Saved after the squad entry exists; a failure is reported but does not undo the player.
  const saveAge = async (playerId) => {
    if (!age.date_of_birth) return;
    try { await saveAgeConsent(skor.supabase, playerId, age, "verbal_confirmed"); }
    catch (err) { toast.error(`Player added, but the date of birth / consent was not saved: ${err.message}`); }
  };
  const checkAge = () => { try { validateAgeConsent(age, { required: false }); return true; } catch (err) { toast.error(err.message); return false; } };

  const reset = () => {
    setForm({ display_name: "", player_email: "", player_phone: "", position: "", jersey_number: "" });
    setSearchEmail(""); setEmailPosition(""); setEmailJersey(""); setFoundPlayer(null); setAge(EMPTY_GUARDIAN);
  };

  const handleClose = () => { reset(); onClose(); };

  // Search by email
  const handleSearchEmail = async () => {
    if (!searchEmail.trim()) return;
    setSearching(true);
    setFoundPlayer(null);
    try {
      // Search PlayerProfile by created_by (email)
      const profiles = await skor.entities.PlayerProfile.filter({ 
        created_by: searchEmail.trim().toLowerCase()
      });

      if (profiles.length > 0) {
        setFoundPlayer({ _fromProfile: true, ...profiles[0] });
      } else {
        toast.error("No player profile found with that email");
      }
    } catch (err) {
      toast.error("Search failed");
      console.error(err);
    } finally {
      setSearching(false);
    }
  };

  // Submit manual
  const handleSubmitManual = async (e) => {
    e.preventDefault();
    if (!form.display_name.trim()) { toast.error("Player name is required"); return; }
    if (!form.player_email.trim()) { toast.error("Player email is required"); return; }
    const dupName = existingPlayers.find(p => p.display_name?.toLowerCase() === form.display_name.trim().toLowerCase());
    if (dupName) { toast.error(`${form.display_name} is already on this team.`); return; }
    const dupEmail = existingPlayers.find(p => p.player_email?.toLowerCase() === form.player_email.trim().toLowerCase());
    if (dupEmail) { toast.error(`A player with this email is already on the team (${dupEmail.display_name}).`); return; }
    const phone = normalizeMobile(form.player_phone);
    if (!phone) { toast.error(`WhatsApp number is required. ${MOBILE_HINT}`); return; }
    if (!checkAge()) return;
    setSaving(true);
    try {
      const player = await skor.entities.TournamentPlayer.create(
        await buildCanonicalTournamentPlayerPayload({
          tournament_id: tournament.id,
          team_id: team.id,
          display_name: form.display_name.trim(),
          player_email: form.player_email.trim() || undefined,
          player_phone: phone,
          position: form.position || undefined,
          jersey_number: form.jersey_number ? parseInt(form.jersey_number) : undefined,
          claim_status: "unclaimed",
        })
      );
      await saveAge(player.id);
      qc.invalidateQueries({ queryKey: ["team-players", team.id] });

      if (form.player_email.trim() || form.player_phone.trim()) {
        try {
          const res = await skor.functions.invoke("notifyPlayerRegistration", {
            player_id: player.id, team_id: team.id, tournament_id: tournament.id,
          });
          // If WhatsApp URL returned, open it so manager can send manually
          if (res?.data?.wa_url) {
            window.open(res.data.wa_url, "_blank");
            toast.success(`${form.display_name} added! WhatsApp message opened.`);
          } else {
            toast.success(`${form.display_name} added and emailed!`);
          }
        } catch {
          toast.success(`${form.display_name} added! (Notification failed)`);
        }
      } else {
        toast.success(`${form.display_name} added to squad!`);
      }
      handleClose();
    } catch (err) {
      toast.error(err.message || "Failed to add player");
    } finally {
      setSaving(false);
    }
  };

  // Submit via email
  const handleSubmitEmail = async (e) => {
    e.preventDefault();
    if (!foundPlayer) { toast.error("Search for a player first"); return; }
    const dupEmail = existingPlayers.find(p => (foundPlayer.id && p.profile_id === foundPlayer.id) || (p.player_email && p.player_email.toLowerCase() === String(foundPlayer.created_by || "").toLowerCase()));
    if (dupEmail) { toast.error(`${dupEmail.display_name} is already on this team.`); return; }
    if (!checkAge()) return;
    setSaving(true);
    try {
      const name = foundPlayer.full_name;
      const email = foundPlayer.created_by;
      const phone = foundPlayer.whatsapp;
      const profileId = foundPlayer.id;

      const player = await skor.entities.TournamentPlayer.create(
        await buildCanonicalTournamentPlayerPayload({
          tournament_id: tournament.id,
          team_id: team.id,
          display_name: name,
          player_email: email || undefined,
          player_phone: phone || undefined,
          position: emailPosition || foundPlayer.primary_position || undefined,
          jersey_number: emailJersey ? parseInt(emailJersey) : undefined,
          claim_status: "pending",
          profile_id: profileId || undefined,
        })
      );

      await saveAge(player.id);
      qc.invalidateQueries({ queryKey: ["team-players", team.id] });

      if (email) {
        try {
          await skor.functions.invoke("notifyPlayerRegistration", {
            player_id: player.id,
            team_id: team.id,
            tournament_id: tournament.id,
          });
        } catch {/* silent */}
      }

      toast.success(`${name} added to team — they'll receive an email notification.`);
      handleClose();
    } catch (err) {
      toast.error(err.message || "Failed to add player");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-card border-border max-w-md w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-primary" /> Add Player to {team?.name}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="mt-2">
          <TabsList className="w-full bg-secondary">
            <TabsTrigger value="manual" className="flex-1">New Player</TabsTrigger>
            <TabsTrigger value="email" className="flex-1">By Email</TabsTrigger>
          </TabsList>

          {/* Manual Tab */}
          <TabsContent value="manual">
            <form onSubmit={handleSubmitManual} className="space-y-4 mt-3">
              <p className="text-xs text-muted-foreground">For players not yet registered on the platform. They'll receive an email & WhatsApp invite to claim their profile.</p>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  Player Name <span className="text-destructive">*</span>
                </label>
                <Input value={form.display_name} onChange={e => setForm(f => ({ ...f, display_name: e.target.value }))}
                  placeholder="Full name" className="bg-secondary" required />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  <Mail className="w-3 h-3 inline mr-1" /> Email Address <span className="text-destructive">*</span>
                </label>
                <Input type="email" value={form.player_email} onChange={e => setForm(f => ({ ...f, player_email: e.target.value }))}
                  placeholder="player@email.com" className="bg-secondary" required />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  <Phone className="w-3 h-3 inline mr-1" /> WhatsApp Number (required)
                </label>
                <Input value={form.player_phone} onChange={e => setForm(f => ({ ...f, player_phone: e.target.value }))}
                  placeholder="+country-code 800 000 0000" className="bg-secondary" />
                <p className="text-xs text-muted-foreground mt-1">They'll receive a WhatsApp message to claim their profile.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Position</label>
                  <Select value={form.position} onValueChange={v => setForm(f => ({ ...f, position: v }))}>
                    <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>{POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Jersey #</label>
                  <Input type="number" value={form.jersey_number} onChange={e => setForm(f => ({ ...f, jersey_number: e.target.value }))}
                    placeholder="e.g. 10" className="bg-secondary" min={1} max={99} />
                </div>
              </div>


              <GuardianConsentFields value={age} onChange={setAge} required={false} managerMode />
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" onClick={handleClose} className="flex-1">Cancel</Button>
                <Button type="submit" disabled={saving} className="flex-1 bg-primary text-primary-foreground font-bold">
                  {saving ? "Adding..." : "Add & Notify"}
                </Button>
              </div>
            </form>
          </TabsContent>

          {/* Email Tab */}
          <TabsContent value="email">
            <form onSubmit={handleSubmitEmail} className="space-y-4 mt-3">
              <p className="text-xs text-muted-foreground">For players already on the platform. Enter their registered email address to find and add them to your team.</p>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  <Mail className="w-3 h-3 inline mr-1" /> Player Email
                </label>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={searchEmail}
                    onChange={e => { setSearchEmail(e.target.value); setFoundPlayer(null); }}
                    placeholder="player@email.com"
                    className="bg-secondary"
                  />
                  <Button type="button" onClick={handleSearchEmail} disabled={searching || !searchEmail.trim()} variant="outline" className="shrink-0 gap-1">
                    <Search className="w-4 h-4" /> {searching ? "..." : "Find"}
                  </Button>
                </div>
              </div>

              {foundPlayer && (
                <div className="p-3 rounded-xl bg-primary/10 border border-primary/30">
                  <p className="font-semibold text-primary">✅ Player Found</p>
                  <p className="text-sm font-medium mt-1">{foundPlayer.full_name}</p>
                  {foundPlayer.primary_position && <p className="text-xs text-muted-foreground">{foundPlayer.primary_position}</p>}
                  <p className="text-xs text-muted-foreground">{foundPlayer.created_by}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Position</label>
                  <Select value={emailPosition} onValueChange={setEmailPosition}>
                    <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>{POSITIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Jersey #</label>
                  <Input type="number" value={emailJersey} onChange={e => setEmailJersey(e.target.value)}
                    placeholder="e.g. 10" className="bg-secondary" min={1} max={99} />
                </div>
              </div>


              <GuardianConsentFields value={age} onChange={setAge} required={false} managerMode />
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" onClick={handleClose} className="flex-1">Cancel</Button>
                <Button type="submit" disabled={saving || !foundPlayer} className="flex-1 bg-primary text-primary-foreground font-bold">
                  {saving ? "Adding..." : "Add Player"}
                </Button>
              </div>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}