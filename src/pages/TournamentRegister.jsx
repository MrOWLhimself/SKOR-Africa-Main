import React, { useState, useEffect } from "react";
import { withMyContact } from "@/lib/playerContacts";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MapPin, Zap, CheckCircle2, LogIn, Users, Calendar, MessageCircle, Copy, Shield, ChevronRight } from "lucide-react";
import { SPORT_ICONS, STATUS_COLORS, formatCurrency } from "@/lib/constants";
import { registerClubForTournamentFlow, registerNewTeamForTournamentFlow } from "@/lib/competitionFlow";
import { toast } from "sonner";
import { isValidMobile, MOBILE_HINT } from "@/lib/phone";

const LS_RETURN_KEY = "skor_register_return_url";

// Steps: "card" -> "club_select" (if user has clubs) -> "form" (if no clubs) -> "payment_choice" -> "success"
export default function TournamentRegister() {
  const urlParams = new URLSearchParams(window.location.search);
  const params = useParams();
  const id = urlParams.get("id");
  const slug = urlParams.get("slug") || params.slug;
  const seasonId = urlParams.get("season_id") || urlParams.get("season");
  const { user } = useAuth();

  const [step, setStep] = useState("card");
  const [selectedClub, setSelectedClub] = useState(null);
  const [form, setForm] = useState({
    name: "", colors: "", captain_name: "", captain_whatsapp: "", payer_email: "", home_town: ""
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [createdTeam, setCreatedTeam] = useState(null);

  // ── Tournament data ─────────────────────────────────────────────────────────
  const { data: season, isLoading: loadingSeason } = useQuery({
    queryKey: ["registration-season", seasonId],
    queryFn: () => skor.entities.Season.filter({ id: seasonId }, "", 1),
    select: data => data?.[0],
    enabled: !!seasonId,
  });

  const { data: competition } = useQuery({
    queryKey: ["registration-competition", season?.competition_id],
    queryFn: () => skor.entities.Competition.filter({ id: season.competition_id }, "", 1),
    select: data => data?.[0],
    enabled: !!season?.competition_id,
  });

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["tournament-register", id || slug || season?.tournament_id],
    queryFn: () => {
      if (season?.tournament_id) return skor.entities.Tournament.filter({ id: season.tournament_id }, "", 1);
      return slug ? skor.entities.Tournament.filter({ slug }, "", 1) : skor.entities.Tournament.filter({ id }, "", 1);
    },
    select: data => data?.[0],
    enabled: !!(id || slug || season?.tournament_id),
  });

  const tournamentId = tournament?.id || season?.tournament_id || id;

  const { data: teams = [] } = useQuery({
    queryKey: ["tournament-register-teams", tournamentId],
    queryFn: () => skor.entities.Team.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const { data: playerProfiles = [] } = useQuery({
    queryKey: ["player-profile-register", user?.id],
    queryFn: async () => withMyContact(await skor.entities.PlayerProfile.filter({ user_id: user.id })),
    enabled: !!user?.id,
  });
  const playerProfile = playerProfiles[0];

  // ── Clubs this user runs (owner, manager, staff role or approved claim), resolved server-side ──
  const { data: managedClubs = [] } = useQuery({
    queryKey: ["my-clubs", user?.id],
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("skor_my_clubs");
      if (error) throw error;
      return (Array.isArray(data) ? data : []).filter(c => ["owner", "manager", "admin"].includes(String(c.role || "").toLowerCase()));
    },
    enabled: !!user?.id,
  });

  // Check which of user's clubs are already registered in this tournament
  const alreadyRegisteredClubIds = new Set(
    teams.filter(t => t.club_id).map(t => t.club_id)
  );

  // ── Restore state after login redirect ─────────────────────────────────────
  useEffect(() => {
    localStorage.removeItem(LS_RETURN_KEY);
    const returnStep = urlParams.get("returnStep");
    if (user && returnStep === "form") setStep("form");
    if (user && returnStep === "club_select") setStep("club_select");
  }, [user]);

  // Pre-fill form when moving to form step
  useEffect(() => {
    if (step !== "form" || !user) return;
    setForm(prev => ({
      ...prev,
      captain_name: prev.captain_name || user.full_name || "",
      payer_email: prev.payer_email || user.email || "",
      captain_whatsapp: prev.captain_whatsapp || playerProfile?.whatsapp || "",
    }));
  }, [step, user, playerProfile]);

  const update = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) setFieldErrors(prev => ({ ...prev, [field]: "" }));
  };

  // ── Click "Register Your Team" ──────────────────────────────────────────────
  const handleRegisterClick = () => {
    if (!user) {
      const returnUrl = `${window.location.pathname}${window.location.search}${window.location.search ? "&" : "?"}returnStep=club_select`;
      localStorage.setItem(LS_RETURN_KEY, returnUrl);
      skor.auth.redirectToLogin(returnUrl);
      return;
    }
    // If user has clubs → show club selection
    if (managedClubs.length > 0) {
      setStep("club_select");
    } else {
      // No clubs → create new team
      setStep("form");
    }
  };

  // ── One-click register with existing club ───────────────────────────────────
  const handleJoinWithClub = async (club) => {
    if (alreadyRegisteredClubIds.has(club.id)) {
      toast.info(`${club.name} is already registered for this tournament.`);
      return;
    }
    setSelectedClub(club);
    setSubmitting(true);
    try {
      const { team } = await registerClubForTournamentFlow({
        club,
        user,
        tournament,
        season,
        competition,
      });

      setCreatedTeam(team);
      setForm(prev => ({ ...prev, name: club.name }));
      setSubmitting(false);

      if (fee > 0) {
        setStep("payment_choice");
      } else {
        setStep("success");
      }
    } catch (e) {
      setSubmitting(false);
      setSelectedClub(null);
      toast.error(e?.message || "Registration failed. Please try again.");
    }
  };

  // ── Standard new team form submit ───────────────────────────────────────────
  const validateForm = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = "Team name is required";
    if (!form.captain_whatsapp.trim()) errors.captain_whatsapp = "Your WhatsApp number is required";
    else if (!isValidMobile(form.captain_whatsapp)) errors.captain_whatsapp = MOBILE_HINT;
    if (!form.payer_email.trim()) errors.payer_email = "Email is required";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const createTeamAndStanding = async () => {
    return registerNewTeamForTournamentFlow({
      form,
      user,
      tournament,
      season,
      competition,
      playerProfile,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) { toast.error("Please fill in all required fields"); return; }
    // Duplicate check: prevent same team name in same tournament
    const dupByName = teams.find(t => t.name?.trim().toLowerCase() === form.name?.trim().toLowerCase());
    if (dupByName) {
      toast.error(`A team named "${form.name}" is already registered for this tournament.`);
      return;
    }
    setSubmitting(true);
    const team = await createTeamAndStanding();
    setCreatedTeam(team);
    setSubmitting(false);
    if (fee > 0) setStep("payment_choice");
    else setStep("success");
  };

  const handlePayOnline = async () => {
    if (!createdTeam) return;
    setSubmitting(true);
    const res = await skor.functions.invoke("paystackInit", {
      email: form.payer_email || user?.email,
      amount_kobo: fee * 100,
      team_id: createdTeam.id,
      tournament_id: tournamentId,
      callback_url: `${window.location.origin}/tournament?id=${tournamentId}`,
      organizer_email: tournament.created_by,
    });
    setSubmitting(false);
    const { authorization_url } = res.data || {};
    if (authorization_url) window.location.href = authorization_url;
  };

  // ── Loading / error states ──────────────────────────────────────────────────
  if (!id && !slug && !seasonId) return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <p className="text-muted-foreground">Invalid registration link.</p>
    </div>
  );
  if (isLoading || loadingSeason) return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );
  if (!tournament) return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <p className="text-muted-foreground">Tournament not found.</p>
    </div>
  );

  // A missing team limit means "no limit", not "full" (0 >= null is true in JS).
  const maxTeams = Number(tournament.max_teams || season?.max_teams) || null;
  const isFull = maxTeams ? teams.length >= maxTeams : false;
  const isOpen = tournament.status === "Open" || tournament.status === "Draft";
  const fee = tournament.registration_fee || 0;
  const teamJoinLink = createdTeam ? `${window.location.origin}/join/team?team=${createdTeam.id}` : "";
  const organizerWaLink = tournament.organizer_whatsapp
    ? `https://wa.me/${tournament.organizer_whatsapp.replace(/\D/g, "")}`
    : null;
  const formatDate = (d) => d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border/50 py-4 px-6">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <Zap className="w-5 h-5 text-primary" />
          <span className="font-heading text-lg tracking-wide">SKÔR AFRICA</span>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-8">

        {/* Tournament Card */}
        <div className="mb-5 rounded-2xl overflow-hidden border border-border/50"
          style={{ background: "linear-gradient(135deg, #161B22 0%, #1a2332 100%)" }}>
          {tournament.banner_url && (
            <div className="w-full h-32 overflow-hidden">
              <img src={tournament.banner_url} alt="" className="w-full h-full object-cover opacity-60" />
            </div>
          )}
          <div className="p-5">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-3xl">{SPORT_ICONS[tournament.sport] || "🏆"}</span>
              <Badge className={`${STATUS_COLORS[tournament.status] || ""} text-sm`}>{tournament.status}</Badge>
            </div>
            <h1 className="font-heading text-3xl mb-3 text-white">{tournament.name}</h1>
            <div className="space-y-1.5 text-sm mb-4">
              {tournament.organizer_name && (
                <div className="flex items-center gap-2 text-white/70">
                  <span className="text-white/40 text-xs uppercase tracking-wider w-16 shrink-0">Organiser</span>
                  <span className="font-medium text-white">{tournament.organizer_name}</span>
                </div>
              )}
              {(tournament.start_date || tournament.end_date) && (
                <div className="flex items-center gap-2 text-white/70">
                  <Calendar className="w-3.5 h-3.5 text-white/40 shrink-0" />
                  <span>
                    {formatDate(tournament.start_date)}
                    {tournament.end_date && tournament.end_date !== tournament.start_date
                      ? ` — ${formatDate(tournament.end_date)}` : ""}
                  </span>
                </div>
              )}
              {!tournament.venue_name && tournament.location_city && (
                <div className="flex items-center gap-2 text-white/70">
                  <MapPin className="w-3.5 h-3.5 text-white/40 shrink-0" />
                  <span>{tournament.location_city}{tournament.location_state ? `, ${tournament.location_state}` : ""}</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-white/50 text-xs">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>{maxTeams ? `${teams.length}/${maxTeams}` : teams.length} teams registered</span>
                {fee > 0 && <span className="text-primary font-semibold">· Fee: {formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")}</span>}
              </div>
            </div>
            {organizerWaLink && (
              <a href={organizerWaLink} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl font-semibold text-sm"
                style={{ background: "rgba(37,211,102,0.1)", color: "#25D366", border: "1px solid rgba(37,211,102,0.2)" }}>
                <MessageCircle className="w-4 h-4" />
                Chat with Organiser on WhatsApp
              </a>
            )}
          </div>
        </div>

        {/* ── STEP: success ── */}
        {step === "success" && (
          <SuccessCard
            form={form}
            tournament={tournament}
            tournamentId={tournamentId}
            teamJoinLink={teamJoinLink}
            fee={fee}
            payLater={false}
          />
        )}

        {/* ── STEP: payment_choice ── */}
        {step === "payment_choice" && (
          <div className="rounded-2xl bg-card border border-border/50 p-6 space-y-5">
            <div className="text-center">
              <CheckCircle2 className="w-10 h-10 text-primary mx-auto mb-2" />
              <h2 className="font-heading text-2xl">Team Registered!</h2>
              <p className="text-sm text-muted-foreground mt-1">
                <strong className="text-foreground">{form.name || selectedClub?.name}</strong> is registered. Now complete payment of{" "}
                <strong className="text-primary">{formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")}</strong>.
              </p>
            </div>
            <Button onClick={handlePayOnline} disabled={submitting} className="w-full bg-primary text-primary-foreground h-12 text-base font-bold">
              {submitting ? "Loading..." : `Pay Online — ${formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")}`}
            </Button>
            <div className="relative flex items-center gap-3">
              <div className="flex-1 h-px bg-border" /><span className="text-xs text-muted-foreground">or</span><div className="flex-1 h-px bg-border" />
            </div>
            <div className="rounded-xl p-4 space-y-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <p className="text-sm font-semibold">Pay by Bank Transfer / Cash</p>
              {tournament.contacts_info && (
                <div className="text-sm text-muted-foreground whitespace-pre-wrap rounded-lg p-3 bg-secondary/50 text-xs">
                  {tournament.contacts_info}
                </div>
              )}
              {organizerWaLink && (
                <a href={`${organizerWaLink}?text=${encodeURIComponent(`Hi, I just registered ${form.name || selectedClub?.name} for ${tournament.name} and would like to make payment.`)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm"
                  style={{ background: "rgba(37,211,102,0.12)", color: "#25D366", border: "1px solid rgba(37,211,102,0.25)" }}>
                  <MessageCircle className="w-4 h-4" />
                  Message Organiser on WhatsApp
                </a>
              )}
            </div>
            <button onClick={() => setStep("success")}
              className="w-full text-sm text-muted-foreground hover:text-foreground underline text-center py-1">
              I'll sort payment later — show my team link
            </button>
          </div>
        )}

        {/* ── STEP: card ── */}
        {step === "card" && (
          <>
            {!isOpen ? (
              <div className="text-center py-8 rounded-2xl bg-card border border-border/50">
                <p className="text-muted-foreground">Registration is not currently open for this tournament.</p>
              </div>
            ) : isFull ? (
              <div className="text-center py-8 rounded-2xl bg-card border border-border/50">
                <p className="text-muted-foreground">This tournament is full ({maxTeams} teams).</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl bg-card border border-border/50 p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm">
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <span className="font-semibold text-green-400 uppercase tracking-wider text-xs">Registration Open</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {maxTeams ? `${Math.max(maxTeams - teams.length, 0)} of ${maxTeams} places left` : `${teams.length} teams registered so far`}
                    {fee > 0 && <span className="block mt-0.5">Registration fee: <strong className="text-foreground">{formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")}</strong> per team</span>}
                  </p>
                  <Button
                    className="w-full bg-primary text-primary-foreground h-12 text-base font-bold"
                    onClick={handleRegisterClick}
                  >
                    {!user ? (
                      <span className="flex items-center gap-2">
                        <LogIn className="w-4 h-4" /> Sign In to Register Your Team
                      </span>
                    ) : "REGISTER YOUR TEAM"}
                  </Button>
                  {!user && (
                    <p className="text-xs text-center text-muted-foreground">
                      Already have an account?{" "}
                      <button onClick={handleRegisterClick} className="text-primary underline font-medium">Sign in</button>
                    </p>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* ── STEP: club_select ── */}
        {step === "club_select" && (
          <div className="rounded-2xl bg-card border border-border/50 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-2xl">Register for {tournament.name}</h2>
              <button onClick={() => setStep("card")} className="text-xs text-muted-foreground hover:text-foreground underline">← Back</button>
            </div>

            <p className="text-sm text-muted-foreground">
              Select your club to register, or create a new team.
            </p>

            {/* User's clubs */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your Clubs</p>
              {managedClubs.map(club => {
                const alreadyIn = alreadyRegisteredClubIds.has(club.id);
                return (
                  <button
                    key={club.id}
                    onClick={() => !alreadyIn && !submitting && handleJoinWithClub(club)}
                    disabled={alreadyIn || submitting}
                    className={`w-full flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${
                      alreadyIn
                        ? "border-border/30 opacity-50 cursor-not-allowed"
                        : "border-border hover:border-primary/50 hover:bg-primary/5 cursor-pointer"
                    }`}
                  >
                    {/* Club logo / avatar */}
                    <div className="w-12 h-12 rounded-xl bg-secondary border border-border flex items-center justify-center overflow-hidden shrink-0">
                      {club.logo_url
                        ? <img src={club.logo_url} alt={club.name} className="w-full h-full object-cover" />
                        : <Shield className="w-6 h-6 text-muted-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm truncate">{club.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {club.city || club.state || "Football Club"}
                        {alreadyIn && " · Already registered"}
                      </p>
                    </div>
                    {submitting && selectedClub?.id === club.id ? (
                      <div className="w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin shrink-0" />
                    ) : alreadyIn ? (
                      <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
                    ) : (
                      <div className="shrink-0">
                        <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/30 rounded-full px-3 py-1">
                          {fee > 0 ? `Join · ${formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")}` : "Join Free"}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Divider */}
            <div className="relative flex items-center gap-3">
              <div className="flex-1 h-px bg-border" />
              <span className="text-xs text-muted-foreground">or</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            {/* Create new team */}
            <button
              onClick={() => setStep("form")}
              className="w-full flex items-center gap-3 p-4 rounded-xl border border-dashed border-border hover:border-primary/50 hover:bg-primary/5 transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-secondary border border-border flex items-center justify-center shrink-0">
                <span className="text-xl">➕</span>
              </div>
              <div className="flex-1 text-left">
                <p className="font-bold text-sm">Register a New Team</p>
                <p className="text-xs text-muted-foreground">Create a new team for this tournament</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </button>
          </div>
        )}

        {/* ── STEP: form (new team) ── */}
        {step === "form" && (
          <form onSubmit={handleSubmit} className="space-y-4 p-5 rounded-2xl bg-card border border-border/50" noValidate>
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-heading text-2xl">Register New Team</h2>
              <button type="button"
                onClick={() => managedClubs.length > 0 ? setStep("club_select") : setStep("card")}
                className="text-xs text-muted-foreground hover:text-foreground underline">
                ← Back
              </button>
            </div>

            <FormField
              label="Team Name *"
              error={fieldErrors.name}
              input={<Input value={form.name} onChange={e => update("name", e.target.value)} placeholder="e.g. Lagos FC" className={`bg-secondary mt-1 ${fieldErrors.name ? "border-destructive" : ""}`} />}
            />
            <FormField
              label="Team Colours (optional)"
              input={<Input value={form.colors} onChange={e => update("colors", e.target.value)} placeholder="e.g. Red and White" className="bg-secondary mt-1" />}
            />
            <FormField
              label="Your Name (Team Representative)"
              input={<Input value={form.captain_name} onChange={e => update("captain_name", e.target.value)} className="bg-secondary mt-1" />}
            />
            <FormField
              label={<span>Your WhatsApp * {playerProfile?.whatsapp && <span className="text-xs text-primary font-normal">(from your profile)</span>}</span>}
              error={fieldErrors.captain_whatsapp}
              note="Used for match day notifications and team communication."
              input={<Input value={form.captain_whatsapp} onChange={e => update("captain_whatsapp", e.target.value)} placeholder="+country code + number" className={`bg-secondary mt-1 ${fieldErrors.captain_whatsapp ? "border-destructive" : ""}`} />}
            />
            <FormField
              label="Home Town (optional)"
              input={<Input value={form.home_town} onChange={e => update("home_town", e.target.value)} placeholder="e.g. Owerri" className="bg-secondary mt-1" />}
            />
            <FormField
              label={<span>Email * {user?.email && <span className="text-xs text-primary font-normal">(from your account)</span>}</span>}
              error={fieldErrors.payer_email}
              input={<Input type="email" value={form.payer_email} onChange={e => update("payer_email", e.target.value)} className={`bg-secondary mt-1 ${fieldErrors.payer_email ? "border-destructive" : ""}`} />}
            />
            <Button type="submit" disabled={submitting} className="w-full bg-primary text-primary-foreground mt-2">
              {submitting ? "Registering..." : fee > 0 ? `Register Team — ${formatCurrency(fee, tournament?.currency_code || competition?.currency_code, tournament?.locale || competition?.locale || "en")} fee` : "Register Team"}
            </Button>
          </form>
        )}

      </div>
    </div>
  );
}

function FormField({ label, input, error, note }) {
  return (
    <div>
      <Label className="text-sm font-medium">{label}</Label>
      {input}
      {note && !error && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  );
}

function SuccessCard({ form, tournament, tournamentId, teamJoinLink, fee, payLater }) {
  const waShareText = encodeURIComponent(
    `Join ${form.name} for ${tournament?.name}!\nClick this link to register as a player:\n${teamJoinLink}`
  );
  const waShareLink = `https://wa.me/?text=${waShareText}`;

  return (
    <div className="space-y-4">
      <div className="text-center py-8 rounded-2xl bg-card border border-primary/30 px-6">
        <CheckCircle2 className="w-14 h-14 text-primary mx-auto mb-4" />
        <h2 className="font-heading text-3xl mb-2">You're Registered!</h2>
        <p className="text-muted-foreground">
          <span className="text-foreground font-medium">{form.name}</span> has been registered for{" "}
          <span className="text-foreground font-medium">{tournament?.name}</span>.
        </p>
        <Button
          className="mt-5 bg-primary text-primary-foreground"
          onClick={() => window.location.href = `/tournament?id=${tournamentId}`}
        >
          View Tournament
        </Button>
      </div>
      {teamJoinLink && (
        <div className="rounded-2xl bg-card border border-border/50 p-5 space-y-4">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-primary mb-1">Share with Your Players</p>
            <p className="text-sm text-muted-foreground">Use this link to invite your players to register themselves:</p>
          </div>
          <div className="flex items-center gap-2 p-3 rounded-xl bg-secondary/60 border border-border">
            <span className="text-xs text-foreground flex-1 break-all">{teamJoinLink}</span>
            <button
              onClick={() => { navigator.clipboard.writeText(teamJoinLink); toast.success("Link copied!"); }}
              className="shrink-0 p-1.5 rounded-lg hover:bg-secondary transition-colors">
              <Copy className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          <a href={waShareLink} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm"
            style={{ background: "rgba(37,211,102,0.12)", color: "#25D366", border: "1px solid rgba(37,211,102,0.25)" }}>
            <MessageCircle className="w-4 h-4" />
            Share on WhatsApp
          </a>
        </div>
      )}
      {fee > 0 && payLater && (
        <div className="rounded-2xl bg-card border border-border/50 p-5">
          <p className="text-sm font-semibold mb-2">⚠️ Payment Pending</p>
          <p className="text-xs text-muted-foreground">
            Your registration is pending. Contact the organiser to complete payment of {fee > 0 ? `₦${fee?.toLocaleString()}` : ""}.
          </p>
        </div>
      )}
    </div>
  );
}