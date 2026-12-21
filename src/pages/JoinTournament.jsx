import { Navigate } from 'react-router-dom';
import React, { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { SPORT_ICONS, formatCurrency } from "@/lib/constants";
import { Phone, CheckCircle2, ChevronLeft, Upload, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { isValidMobile, MOBILE_HINT } from "@/lib/phone";

const ATHLETE_SPORTS = ['tennis', 'table tennis', 'badminton', 'squash', 'taekwondo', 'judo', 'boxing', 'karate', 'wrestling', 'chess', 'scrabble', 'ayo', 'snooker'];

export default function JoinTournament() {
  const params = new URLSearchParams(window.location.search);
  // supports ?id=xxx (direct) or /join/:slug via slug query
  const tournamentId = params.get("id");
  const slug = params.get("slug");
  const { user } = useAuth();
  const qc = useQueryClient();

  const [step, setStep] = useState("landing"); // landing | form | success
  const [payMethod, setPayMethod] = useState("manual");
  const [form, setForm] = useState({
    name: "", team_colours: "", coach_name: "", captain_name: "",
    captain_whatsapp: "", payer_email: "", home_town: "", logo_url: ""
  });
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [registeredTeam, setRegisteredTeam] = useState(null);
  const fileRef = useRef();
  const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const { data: tournament, isLoading } = useQuery({
    queryKey: ["join-tournament", tournamentId || slug],
    queryFn: async () => {
      if (tournamentId) {
        const r = await skor.entities.Tournament.filter({ id: tournamentId });
        return r[0];
      }
      const r = await skor.entities.Tournament.filter({ slug });
      return r[0];
    },
    enabled: !!(tournamentId || slug),
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["join-teams", tournament?.id],
    queryFn: () => skor.entities.Team.filter({ tournament_id: tournament?.id }),
    enabled: !!tournament?.id,
  });

  // Pre-fill user info and profile data when logged in
  useEffect(() => {
    const prefillForm = async () => {
      if (user && form.payer_email === "") {
        const updated = { ...form, payer_email: user.email || "", captain_name: form.captain_name || user.full_name || "" };
        
        // Try to fetch user's PlayerProfile for additional info
        try {
          const { withMyContact } = await import("@/lib/playerContacts");
          const profiles = await withMyContact(await skor.entities.PlayerProfile.filter({ created_by: user.id }));
          if (profiles.length > 0) {
            const profile = profiles[0];
            updated.captain_whatsapp = updated.captain_whatsapp || profile.whatsapp || "";
          }
        } catch (error) { console.warn('[SKOR recovery] src/pages/JoinTournament.jsx', error); }
        
        setForm(updated);
      }
    };
    prefillForm();
  }, [user]);

  // Check if user already registered a team
  const myTeam = user ? teams.find(t =>
    t.manager_user_id === user.id ||
    t.created_by === user.id ||
    (t.payer_email && user.email && t.payer_email.toLowerCase() === user.email.toLowerCase())
  ) : null;

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await skor.integrations.Core.UploadFile({ file });
    update("logo_url", file_url);
    setUploading(false);
  };

  const handleRegister = async () => {
    if (!form.name.trim() || !form.captain_name.trim() || !form.captain_whatsapp.trim()) {
      toast.error("Please fill in all required fields");
      return;
    }
    if (!isValidMobile(form.captain_whatsapp)) { toast.error(`Captain WhatsApp number is not valid. ${MOBILE_HINT}`); return; }
    if (!user) {
      skor.auth.redirectToLogin(window.location.href);
      return;
    }
    if (myTeam) {
      toast.error(`You already registered "${myTeam.name}" for this tournament. One team per user per tournament.`);
      return;
    }

    setSubmitting(true);
    try {
      const fee = Number(tournament?.registration_fee || 0);
      const team = await skor.entities.Team.create({
        tournament_id: tournament.id,
        name: form.name.trim(),
        logo_url: form.logo_url || null,
        team_colours: form.team_colours.trim() || null,
        coach_name: form.coach_name.trim() || null,
        captain_name: form.captain_name.trim(),
        captain_whatsapp: form.captain_whatsapp.trim(),
        payer_email: (form.payer_email || user.email || "").trim(),
        home_town: form.home_town.trim() || null,
        amount_due: fee,
        amount_paid: 0,
        payment_method: payMethod,
        payment_status: payMethod === "manual" ? "pending_manual" : "pending",
        registration_status: "Pending",
        player_registration_open: false,
        manager_user_id: user.id,
        manager_email: user.email || null,
        registration_source: "public_join",
      });

      try {
        const existing = await skor.entities.Standing.filter({ tournament_id: tournament.id, team_id: team.id });
        if (existing.length === 0) {
          await skor.entities.Standing.create({
            tournament_id: tournament.id,
            team_id: team.id,
            team_name: team.name,
          });
        }
      } catch (standingError) {
        console.error("Failed to create Standing record:", standingError);
      }

      await qc.invalidateQueries({ queryKey: ["join-teams", tournament.id] });
      setRegisteredTeam(team);

      if (fee > 0 && payMethod === "paystack") {
        const res = await skor.functions.invoke("paystackInit", {
          email: form.payer_email || user.email,
          amount_kobo: Math.round(fee * 100),
          team_id: team.id,
          tournament_id: tournament.id,
          callback_url: `${window.location.origin}/tournament?id=${tournament.id}`,
          organizer_email: tournament.created_by,
        });
        if (!res?.data?.authorization_url) {
          throw new Error("Payment initialization failed. Your team is registered, but payment could not be started.");
        }
        window.location.href = res.data.authorization_url;
        return;
      }

      setStep("success");
    } catch (error) {
      console.error("Join tournament registration failed", {
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        error,
      });

      if (error?.code === "23505") {
        toast.error("You already have a team registered for this tournament.");
      } else if (error?.code === "42703" || error?.code === "PGRST204") {
        toast.error("Registration data is out of sync. Please refresh and try again.");
      } else {
        toast.error(error?.message || "Registration failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const contacts = (() => { try { return JSON.parse(tournament?.contacts_info || "null"); } catch { return null; } })();
  const fee = tournament?.registration_fee || 0;
  const slotsLeft = tournament ? (tournament.max_teams || 16) - teams.length : 0;
  const isFull = slotsLeft <= 0;
  const isOpen = tournament?.status === "Open" || tournament?.status === "Draft";

  const shareText = registeredTeam
    ? `🏆 ${registeredTeam.name} has registered for ${tournament?.name}! Follow the tournament: ${window.location.origin}/tournament?id=${tournament?.id}`
    : "";

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0D1117" }}>
        <div className="w-8 h-8 border-2 border-white/10 border-t-[#BFFE00] rounded-full animate-spin" />
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0D1117" }}>
        <div className="text-center px-6">
          <p className="text-white/50 mb-2">Tournament not found.</p>
          <a href="/" className="text-[#BFFE00] text-sm">Go to Home</a>
        </div>
      </div>
    );
  }

  if (String(tournament.sport || "").trim().toLowerCase() === "athletics" && step !== "success") {
    return <Navigate replace to={`/athletics/register?id=${encodeURIComponent(tournament.id)}`} />;
  }
  // Individual sports: athletes (and doubles pairs) enter themselves.
  if (ATHLETE_SPORTS.includes(String(tournament.sport || "").trim().toLowerCase()) && step !== "success") {
    return <Navigate replace to={`/register/athlete?tournament=${encodeURIComponent(tournament.id)}`} />;
  }

  // SUCCESS
  if (step === "success" && registeredTeam) {
    return (
      <FullPageDark>
        <div className="text-center max-w-sm mx-auto px-6 pt-16">
          <div className="w-16 h-16 rounded-full mx-auto mb-6 flex items-center justify-center text-3xl"
            style={{ background: "rgba(191,254,0,0.12)", border: "1px solid rgba(191,254,0,0.3)" }}>
            ✅
          </div>
          <h1 className="font-heading text-4xl text-white mb-2">REGISTRATION SUBMITTED</h1>
          <p className="text-white/60 text-sm mb-6">
            <strong className="text-white">{registeredTeam.name}</strong> has been registered for <strong className="text-white">{tournament.name}</strong>.
          </p>
          <div className="rounded-2xl p-4 mb-6 space-y-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
            <StatusRow label="Status" value="PENDING APPROVAL" color="#F59E0B" />
            <StatusRow label="Payment" value={payMethod === "manual" ? "AWAITING PAYMENT" : "PENDING"} color={payMethod === "manual" ? "#E53935" : "#BFFE00"} />
          </div>
          <div className="rounded-2xl p-4 mb-6 text-left" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#BFFE00] mb-3">WHAT HAPPENS NEXT</p>
            {["Pay the organizer (if manual payment)", "Organizer reviews and approves your team", "Once approved, send your players the link below"].map((s, i) => (
              <div key={i} className="flex gap-3 mb-2">
                <span className="font-heading text-[#BFFE00] text-sm w-4 shrink-0">{i + 1}</span>
                <p className="text-sm text-white/70">{s}</p>
              </div>
            ))}
          </div>
          {/* Team player link: players register themselves into this squad. */}
          {(() => {
            const playerLink = `${window.location.origin}/join/team?${new URLSearchParams({ team: registeredTeam.id, tournament: tournament.id })}`;
            const copyLink = async () => { try { await navigator.clipboard.writeText(playerLink); toast.success("Player link copied"); } catch { toast.error("Could not copy. Press and hold the link to copy it."); } };
            return (
              <div className="rounded-2xl p-4 mb-6 text-left" style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.25)" }}>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#BFFE00] mb-2">YOUR TEAM'S PLAYER LINK</p>
                <p className="text-xs text-white/60 mb-3">Send this to your players. Each player registers themselves into {registeredTeam.name}. It starts working once the organizer approves your team and opens player registration.</p>
                <p className="select-all break-all rounded-lg px-3 py-2 text-xs text-white/80 mb-3" style={{ background: "rgba(0,0,0,0.3)" }}>{playerLink}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={copyLink} className="min-h-11 rounded-xl text-sm font-bold text-white/90" style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)" }}>Copy link</button>
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Register as a player for ${registeredTeam.name} in ${tournament.name} on SKOR: ${playerLink}`)}`} target="_blank" rel="noopener noreferrer"
                    className="flex min-h-11 items-center justify-center rounded-xl text-sm font-bold" style={{ background: "#25D366", color: "#04210F" }}>Send to players</a>
                </div>
              </div>
            );
          })()}
          <div className="space-y-3">
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank"
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm"
              style={{ background: "rgba(37,211,102,0.12)", color: "#25D366", border: "1px solid rgba(37,211,102,0.25)" }}>
              💚 Share on WhatsApp
            </a>
            <a href={`/tournament?id=${tournament.id}`}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm text-white/80"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
              View Tournament
            </a>
            <a href="/dashboard"
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm"
              style={{ background: "#BFFE00", color: "#0D1117" }}>
              Go to My Dashboard
            </a>
          </div>
        </div>
      </FullPageDark>
    );
  }

  // REGISTRATION FORM
   if (step === "form") {
     const manualPaymentDetails = (() => { try { return JSON.parse(tournament?.manual_payment_details || "null"); } catch { return null; } })();
     return (
      <FullPageDark>
        <div className="max-w-lg mx-auto px-4 pb-16">
          <button onClick={() => setStep("landing")} className="flex items-center gap-1 text-white/50 hover:text-white py-4 text-sm">
            <ChevronLeft className="w-4 h-4" /> Back
          </button>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#BFFE00] mb-1">REGISTER FOR</p>
          <h1 className="font-heading text-3xl text-white mb-6">{tournament.name}</h1>

          {/* Team Details */}
          <SectionLabel label="TEAM DETAILS" />
          <div className="rounded-2xl p-5 mb-4 space-y-4" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
            {/* Logo upload */}
            <div className="flex items-center gap-4">
              <button onClick={() => fileRef.current?.click()}
                className="w-16 h-16 rounded-xl flex items-center justify-center overflow-hidden shrink-0"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.15)" }}>
                {form.logo_url ? <img src={form.logo_url} className="w-full h-full object-cover" alt="logo" />
                  : uploading ? <div className="w-4 h-4 border-2 border-[#BFFE00] border-t-transparent rounded-full animate-spin" />
                  : <Upload className="w-5 h-5 text-white/30" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              <div>
                <p className="text-sm text-white font-medium">Team Logo</p>
                <p className="text-xs text-white/40">Optional · 200×200 recommended</p>
              </div>
            </div>
            <FormField label="Team Name *" value={form.name} onChange={v => update("name", v)} placeholder="e.g. Lagos Warriors FC" />
            <FormField label="Team Colours" value={form.team_colours} onChange={v => update("team_colours", v)} placeholder="e.g. Red and White" />
            <FormField label="Coach Name" value={form.coach_name} onChange={v => update("coach_name", v)} />
            <FormField label="Manager Name *" value={form.captain_name} onChange={v => update("captain_name", v)} />
            <FormField label="Manager WhatsApp *" value={form.captain_whatsapp} onChange={v => update("captain_whatsapp", v)} placeholder="+country code + number" type="tel" />
            <FormField label="Manager Email" value={form.payer_email} onChange={v => update("payer_email", v)} type="email" note="Auto-filled from your account" />
            <FormField label="Home Town / LGA" value={form.home_town} onChange={v => update("home_town", v)} />
          </div>

          {/* Payment */}
          {fee > 0 && (
            <>
              <SectionLabel label="PAYMENT" />
              <div className="rounded-2xl p-5 mb-4" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
                <p className="text-sm text-white/60 mb-4">Registration Fee: <strong className="text-[#BFFE00]">{formatCurrency(fee, tournament?.currency_code, tournament?.locale || "en")}</strong></p>
                <p className="text-sm text-white font-medium mb-3">How would you like to pay?</p>
                <div className="space-y-2">
                  {/* Paystack */}
                  <PayOption selected={payMethod === "paystack"} onClick={() => setPayMethod("paystack")}
                    label="Pay online via Paystack"
                    sub="Card, Transfer, USSD" />
                  {/* Manual */}
                  <PayOption selected={payMethod === "manual"} onClick={() => setPayMethod("manual")}
                    label="Pay the organizer directly"
                    sub="Cash / Manual Transfer" />
                  {/* Deposit */}
                  {tournament.allow_part_payment && (
                    <PayOption selected={payMethod === "deposit"} onClick={() => setPayMethod("deposit")}
                      label={`Pay deposit now (${formatCurrency(fee * (tournament.minimum_deposit_percent || 40) / 100)} min)`}
                      sub="Only available for this tournament" />
                  )}
                </div>
                {/* Manual payment info */}
                 {payMethod === "manual" && (
                   <div className="mt-4 p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.04)" }}>
                     <p className="text-sm font-semibold text-white mb-1">Manual Payment Details</p>
                     <p className="text-xs text-white/50 mb-3">Your registration will be submitted with payment status: AWAITING PAYMENT. Pay using the details below.</p>
                     {manualPaymentDetails ? (
                       <div className="text-xs text-white/50 space-y-0.5 mt-3 bg-black/30 p-3 rounded-lg border border-white/10">
                         <p><strong className="text-white">Bank:</strong> {manualPaymentDetails.bank_name}</p>
                         <p><strong className="text-white">Account:</strong> {manualPaymentDetails.account_number}</p>
                         <p><strong className="text-white">Name:</strong> {manualPaymentDetails.account_name}</p>
                         {manualPaymentDetails.whatsapp_contact && (
                           <a href={`https://wa.me/${manualPaymentDetails.whatsapp_contact.replace(/\D/g, "")}`} target="_blank"
                             className="flex items-center gap-2 text-[#25D366] mt-2 pt-2 border-t border-white/10">
                             <Phone className="w-3 h-3" /> {manualPaymentDetails.whatsapp_contact}
                           </a>
                         )}
                       </div>
                     ) : (
                       <p className="text-xs text-white/40 mt-2">⚠️ Organizer hasn't set up payment details yet. Contact them for payment instructions.</p>
                     )}
                   </div>
                 )}

              </div>
            </>
          )}

          {/* My previous registration warning */}
          {myTeam && (
            <div className="rounded-xl p-4 mb-4 flex items-start gap-3" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.25)" }}>
              <AlertCircle className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />
              <p className="text-sm text-yellow-300">You already registered <strong>{myTeam.name}</strong> for this tournament. You can only have one team per tournament.</p>
            </div>
          )}

          <button onClick={handleRegister}
            disabled={submitting || !!myTeam}
            className="w-full py-4 rounded-xl font-heading text-lg tracking-wider uppercase disabled:opacity-40"
            style={{ background: "#BFFE00", color: "#0D1117" }}>
            {myTeam ? "Already Registered" : submitting ? "Registering..." : "Submit Registration"}
          </button>
        </div>
      </FullPageDark>
    );
  }

  // LANDING PAGE
  return (
    <FullPageDark>
      {/* Banner */}
      <div className="relative" style={{ minHeight: 200 }}>
        {tournament.banner_url
          ? <img src={tournament.banner_url} alt="" className="w-full h-48 object-cover" />
          : <div className="w-full h-48" style={{ background: "linear-gradient(135deg,#1a2332,#0D1117)" }} />}
        <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, transparent 40%, #0D1117 100%)" }} />
      </div>
      <div className="max-w-lg mx-auto px-6 pb-16 -mt-12 relative">
        <span className="text-3xl">{SPORT_ICONS[tournament.sport] || "🏆"}</span>
        <h1 className="font-heading text-4xl text-white mt-2 mb-1">{tournament.name}</h1>
        <p className="text-sm text-white/50 mb-6">{tournament.sport} · {tournament.location_city}{tournament.location_state ? `, ${tournament.location_state}` : ""}</p>

        <div className="rounded-2xl p-5 mb-6" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
          {!isOpen ? (
            <div className="text-center py-4">
              <p className="font-heading text-xl text-white mb-2">REGISTRATION CLOSED</p>
              <p className="text-sm text-white/50 mb-4">Registration is currently closed. Contact the organizer.</p>
              {contacts?.whatsapp && (
                <a href={`https://wa.me/${contacts.whatsapp.replace(/\D/g, "")}`} target="_blank"
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-sm"
                  style={{ background: "rgba(37,211,102,0.1)", color: "#25D366", border: "1px solid rgba(37,211,102,0.2)" }}>
                  💚 WhatsApp Organizer
                </a>
              )}
            </div>
          ) : isFull ? (
            <div className="text-center py-4">
              <p className="font-heading text-xl text-white mb-2">TOURNAMENT IS FULL</p>
              <p className="text-sm text-white/50">All {tournament.max_teams} slots are taken.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-[#BFFE00] inline-block" />
                <span className="text-[#BFFE00] text-xs font-extrabold uppercase tracking-widest">REGISTRATION OPEN</span>
              </div>
              <p className="text-sm text-white/60 mb-1">{slotsLeft} of {tournament.max_teams} slots remaining</p>
              {fee > 0 && <p className="text-sm text-white/80 mb-4">Registration fee: <strong className="text-[#BFFE00]">{formatCurrency(fee, tournament?.currency_code, tournament?.locale || "en")}</strong> per team</p>}

              {myTeam ? (
                <div className="rounded-xl p-3 mb-4 flex items-center gap-3" style={{ background: "rgba(191,254,0,0.08)", border: "1px solid rgba(191,254,0,0.2)" }}>
                  <CheckCircle2 className="w-5 h-5 text-[#BFFE00]" />
                  <div>
                    <p className="text-sm font-semibold text-white">Already registered: {myTeam.name}</p>
                    <p className="text-xs text-white/50">Status: {myTeam.registration_status}</p>
                  </div>
                </div>
              ) : null}

              <button
                onClick={() => { if (!user) { skor.auth.redirectToLogin(window.location.href); return; } setStep("form"); }}
                className="w-full py-4 rounded-xl font-heading text-lg tracking-wider uppercase"
                style={{ background: "#BFFE00", color: "#0D1117" }}>
                Register Your Team
              </button>
              <p className="text-center text-xs text-white/30 mt-3">
                Already registered?{" "}
                <button onClick={() => skor.auth.redirectToLogin(window.location.href)} className="text-white/60 underline">Sign in</button>
              </p>
            </>
          )}
        </div>

        {/* Tournament info */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[[SPORT_ICONS[tournament.sport] || "🏆", tournament.sport], ["📅", [tournament.start_date, tournament.end_date].filter(Boolean).join(" – ") || "TBD"], ["📍", `${tournament.location_city || ""}${tournament.location_state ? `, ${tournament.location_state}` : ""}`], ["🏟", tournament.tournament_type]].map(([icon, val]) => val ? (
            <div key={val} className="rounded-xl px-3 py-2" style={{ background: "rgba(255,255,255,0.04)" }}>
              <span className="mr-1">{icon}</span>
              <span className="text-white/60">{val}</span>
            </div>
          ) : null)}
        </div>
      </div>
    </FullPageDark>
  );
}

// --- Shared subcomponents ---
function FullPageDark({ children }) {
  return <div className="min-h-screen" style={{ background: "#0D1117", color: "#fff" }}>{children}</div>;
}

function SectionLabel({ label }) {
  return <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#BFFE00] mb-3">{label}</p>;
}

function FormField({ label, value, onChange, placeholder, type = "text", note }) {
  return (
    <div>
      <label className="text-xs text-white/50 block mb-1">{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || ""}
        className="w-full px-3 py-2.5 rounded-xl text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#BFFE00]/50 transition-colors"
        style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }} />
      {note && <p className="text-xs text-white/30 mt-1">{note}</p>}
    </div>
  );
}

function PayOption({ selected, onClick, label, sub, warning }) {
  return (
    <button onClick={onClick} className="w-full text-left p-3 rounded-xl transition-all"
      style={{ background: selected ? "rgba(191,254,0,0.06)" : "rgba(255,255,255,0.03)", border: `1px solid ${selected ? "rgba(191,254,0,0.3)" : "rgba(255,255,255,0.08)"}` }}>
      <div className="flex items-start gap-3">
        <div className="w-4 h-4 rounded-full mt-0.5 shrink-0 flex items-center justify-center"
          style={{ border: `2px solid ${selected ? "#BFFE00" : "rgba(255,255,255,0.3)"}` }}>
          {selected && <div className="w-2 h-2 rounded-full bg-[#BFFE00]" />}
        </div>
        <div>
          <p className="text-sm font-medium text-white">{label}</p>
          {sub && <p className="text-xs text-white/40">{sub}</p>}
          {warning && <p className="text-xs text-yellow-400 mt-1">{warning}</p>}
        </div>
      </div>
    </button>
  );
}

function StatusRow({ label, value, color }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm text-white/50">{label}</span>
      <span className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
        style={{ background: `${color}18`, color }}>
        {value}
      </span>
    </div>
  );
}