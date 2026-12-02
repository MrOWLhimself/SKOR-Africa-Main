import React, { useState } from "react";
import { Link } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, Lock, Loader2, Users, Trophy, Megaphone, Eye, Shield, Upload, AlertTriangle, UserRound, EyeOff, ClipboardList } from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import AuthLayout from "@/components/AuthLayout";
import { toast } from "@/components/ui/use-toast";
import { useSportEngineCatalog } from "@/hooks/useSportEngineCatalog";
import { AfricaCountrySelect, AfricaRegionFields, InternationalPhoneInput } from "@/components/africa/AfricaInputs";
import { getAfricaCountries, countryByCode, applyCountryConfig } from "@/lib/africaLocale";

const ROLES = [
  { id: "fan", label: "Fan", icon: Eye, description: "Follow sport and earn rewards" },
  { id: "player", label: "Player", icon: Users, description: "Build your player identity" },
  { id: "organizer", label: "Organizer", icon: Trophy, description: "Run competitions and events" },
  { id: "referee", label: "Referee", icon: Megaphone, description: "Manage assigned matches" },
  { id: "coach", label: "Coach", icon: ClipboardList, description: "Lead your team, scout opponents, build your coach CV" },
  { id: "club_manager", label: "Club Manager", icon: Shield, description: "Create or manage a club" },
];

function GoogleMark() { return <span className="font-semibold text-[17px] leading-none text-white">G</span>; }

const slugify = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const normalize = (v) => String(v || "").toLowerCase().trim().replace(/\s+/g, " ");

const EMPTY_CLUB = {
  name: "", short_name: "", sport: "Football", country: "", country_code: "", currency_code: "", timezone: "", locale: "", admin_region_1: "", admin_region_2: "", city: "", state: "",
  logo_url: "", primary_color: "#BFFE00", description: "", manager_name: "", manager_whatsapp: "",
};

export default function Register() {
  const { data: sportCatalog = [] } = useSportEngineCatalog();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState("fan");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showOtp, setShowOtp] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [showClubSetup, setShowClubSetup] = useState(false);
  const [clubForm, setClubForm] = useState(EMPTY_CLUB);
  const [logoUploading, setLogoUploading] = useState(false);
  const [duplicateClub, setDuplicateClub] = useState(null);
  const [countries, setCountries] = useState([]);
  React.useEffect(() => { getAfricaCountries().then(setCountries).catch(() => {}); }, []);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("club_setup") === "1") {
      skor.auth.me().then(me => {
        if (me) {
          setFullName(me.full_name || me.user_metadata?.full_name || me.user_metadata?.name || "");
          setEmail(me.email || "");
          setClubForm(f => ({ ...f, manager_name: me.full_name || me.user_metadata?.full_name || me.user_metadata?.name || "" }));
          setSelectedRole("club_manager");
          setShowClubSetup(true);
        }
      }).catch(() => {});
    }
  }, []);

  const setClub = (key, val) => setClubForm(f => ({ ...f, [key]: val }));
  // Coaches get a normal account, then go straight to the Coach Hub to ask to join their team.
  const accountRole = selectedRole === "coach" ? "fan" : selectedRole;
  const afterSignup = selectedRole === "coach" ? "/coach" : "/dashboard";

  const completeOnboarding = async () => {
    const res = await skor.functions.invoke('completeUserOnboarding', { role: accountRole, full_name: fullName.trim() });
    return res?.data;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (fullName.trim().length < 2) { setError("Enter your full name."); return; }
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setLoading(true);
    try {
      const result = await skor.auth.register(email.trim().toLowerCase(), password, { full_name: fullName.trim(), name: fullName.trim(), role: accountRole });
      if (result?.session?.access_token) {
        await completeOnboarding();
        if (selectedRole === "club_manager") { setClubForm(f => ({ ...f, manager_name: fullName.trim() })); setShowClubSetup(true); return; }
        window.location.href = afterSignup;
        return;
      }
      setShowOtp(true);
    } catch (err) { setError(err.message || "Registration failed"); }
    finally { setLoading(false); }
  };

  const handleGoogleSignup = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      localStorage.setItem("skor_signup_role", accountRole);
      localStorage.setItem("skor_auth_next", selectedRole === "club_manager" ? "/register?club_setup=1" : afterSignup);
      await skor.auth.loginWithGoogle(`${window.location.origin}/auth/callback`);
    } catch (err) { setError(err.message || "Google sign up could not start."); setGoogleLoading(false); }
  };

  const handleVerify = async () => {
    setError(""); setLoading(true);
    try {
      const result = await skor.auth.verifyOtp({ email: email.trim().toLowerCase(), token: otpCode, type: "signup" });
      if (result?.session?.access_token) {
        await skor.auth.setToken(result.session.access_token);
        await completeOnboarding();
        if (selectedRole === "club_manager") { setClubForm(f => ({ ...f, manager_name: fullName.trim() })); setShowOtp(false); setShowClubSetup(true); return; }
      }
      window.location.href = afterSignup;
    } catch (err) { setError(err.message || "Invalid verification code"); }
    finally { setLoading(false); }
  };

  const handleResend = async () => {
    setError("");
    try { await skor.auth.resendOtp(email); toast({ title: "Code sent", description: "Check your email for the new code." }); }
    catch (err) { setError(err.message || "Failed to resend code"); }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploading(true);
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      setClub("logo_url", file_url);
    } catch {
      toast({ title: "Upload failed", description: "Could not upload logo." });
    } finally {
      setLogoUploading(false);
    }
  };

  const handleCreateClub = async (e) => {
    e.preventDefault();
    setError("");
    if (!clubForm.name.trim()) { setError("Club name is required"); return; }
    setLoading(true);
    try {
      // Check for duplicate
      const existing = await skor.entities.Club.filter({}, "-created_date", 500).catch(() => []);
      const found = existing.find(c => normalize(c.name) === normalize(clubForm.name));
      if (found) {
        setDuplicateClub(found);
        setLoading(false);
        return;
      }

      const slug = slugify(clubForm.name);
      const me = await skor.auth.me();

      await skor.entities.Club.create({
        name: clubForm.name.trim(),
        short_name: clubForm.short_name.trim() || undefined,
        sport: clubForm.sport,
        city: clubForm.city.trim() || undefined,
        state: clubForm.state.trim() || undefined,
        logo_url: clubForm.logo_url || undefined,
        description: clubForm.description.trim() || undefined,
        owner_email: me?.email || email,
        manager_email: me?.email || email,
        claim_status: "claimed",
        is_public: true,
        slug,
      });

      await skor.functions.invoke('syncUserProfile', {});
      window.location.href = "/club-manager-dashboard";
    } catch (err) {
      setError(err.message || "Failed to create club");
    } finally {
      setLoading(false);
    }
  };

  const handleClaimExisting = async () => {
    if (!duplicateClub) return;
    setLoading(true);
    try {
      const me = await skor.auth.me();
      await skor.entities.ClubClaim.create({
        club_id: duplicateClub.id,
        club_name: duplicateClub.name,
        claimant_email: me?.email || email,
        claimant_name: clubForm.manager_name || me?.full_name || "",
        role: "manager",
        proof_text: "Registered as Club Manager during sign-up",
        status: "pending",
      });
      await skor.functions.invoke('syncUserProfile', {});
      toast({ title: "Claim submitted", description: "Your claim is under review. You'll be notified once approved." });
      window.location.href = "/club-manager-dashboard";
    } catch (err) {
      setError(err.message || "Failed to submit claim");
    } finally {
      setLoading(false);
    }
  };

  const inp = "w-full bg-background border border-border/50 rounded-lg px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary transition-colors";

  // ── Club Setup Screen ──────────────────────────────────────────────────────
  if (showClubSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "#0A0A0A" }}>
        <div className="w-full max-w-lg">
          {/* Logo */}
          <div className="text-center mb-6">
            <h1 className="font-heading text-4xl tracking-widest mb-1" style={{ color: "#BFFE00" }}>SKÔR</h1>
            <p className="font-heading text-2xl text-white">Set Up Your Club</p>
            <p className="text-sm text-white/50 mt-1">Tell us about your club to get started</p>
          </div>

          <div className="rounded-2xl border border-border/40 p-6 space-y-4" style={{ background: "#111318" }}>
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-sm flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                {error}
              </div>
            )}

            {/* Duplicate club warning */}
            {duplicateClub && (
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-amber-400">This club already exists</p>
                    <p className="text-xs text-white/50 mt-0.5">
                      A club named "<strong className="text-white/70">{duplicateClub.name}</strong>" already exists. You can submit a claim request to become the manager.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleClaimExisting} disabled={loading} className="flex-1" style={{ background: "#BFFE00", color: "#0D1117" }}>
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit Claim Request"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDuplicateClub(null)} className="flex-1">
                    Use Different Name
                  </Button>
                </div>
              </div>
            )}

            {!duplicateClub && (
              <form onSubmit={handleCreateClub} className="space-y-4">
                {/* Manager info */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-3">Your Details</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-white/60 block mb-1">Full Name</label>
                      <input className={inp} placeholder="Your full name" value={clubForm.manager_name} onChange={e => setClub("manager_name", e.target.value)} />
                    </div>
                    <div><InternationalPhoneInput label="WhatsApp Number" country={countryByCode(countries, clubForm.country_code)} value={clubForm.manager_whatsapp} onChange={v => setClub("manager_whatsapp", v)} className="bg-white/5 border-white/10 text-white" /></div>
                  </div>
                </div>

                {/* Club info */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-3">Club Details</p>
                  <div className="space-y-3">
                    <AfricaCountrySelect required value={clubForm.country_code} onChange={(code,c)=>setClubForm(applyCountryConfig({...clubForm,country_code:code},c))} className="bg-white/5 border-white/10 text-white" />
                    <AfricaRegionFields country={countryByCode(countries,clubForm.country_code)} level1={clubForm.admin_region_1} level2={clubForm.admin_region_2} onLevel1={v=>setClubForm(f=>({...f,admin_region_1:v,state:v}))} onLevel2={v=>setClubForm(f=>({...f,admin_region_2:v}))} className="bg-white/5 border-white/10 text-white" />
                    <div>
                      <label className="text-xs font-medium text-white/60 block mb-1">Club Name <span style={{ color: "#BFFE00" }}>*</span></label>
                      <input className={inp} placeholder="e.g. Lagos City FC" value={clubForm.name} onChange={e => setClub("name", e.target.value)} required />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-white/60 block mb-1">Short Name</label>
                        <input className={inp} placeholder="e.g. LCFC" value={clubForm.short_name} onChange={e => setClub("short_name", e.target.value)} />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-white/60 block mb-1">Sport</label>
                        <select className={inp} value={clubForm.sport} onChange={e => setClub("sport", e.target.value)}>
                          {sportCatalog.map(s => <option key={s.slug} value={s.name}>{s.name}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-white/60 block mb-1">City</label>
                        <input className={inp} placeholder="Lagos" value={clubForm.city} onChange={e => setClub("city", e.target.value)} />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-white/60 block mb-1">State</label>
                        <input className={inp} placeholder="Lagos State" value={clubForm.state} onChange={e => setClub("state", e.target.value)} />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-white/60 block mb-1">About the Club</label>
                      <textarea className={inp + " resize-none"} rows={2} placeholder="Brief description..." value={clubForm.description} onChange={e => setClub("description", e.target.value)} />
                    </div>
                  </div>
                </div>

                {/* Logo & color */}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-white/40 mb-3">Branding (Optional)</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-white/60 block mb-1">Club Logo</label>
                      <div className="flex gap-2">
                        <input className={inp + " flex-1 min-w-0"} placeholder="Logo URL" value={clubForm.logo_url} onChange={e => setClub("logo_url", e.target.value)} />
                        <label className="flex items-center justify-center px-2.5 rounded-lg cursor-pointer border border-border/50 hover:border-primary/50 transition-colors shrink-0" style={{ background: "#0D1117" }}>
                          {logoUploading ? <Loader2 className="w-4 h-4 animate-spin text-white/40" /> : <Upload className="w-4 h-4 text-white/40" />}
                          <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} disabled={logoUploading} />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-white/60 block mb-1">Accent Color</label>
                      <div className="flex gap-2 items-center">
                        <input type="color" value={clubForm.primary_color} onChange={e => setClub("primary_color", e.target.value)} className="w-10 h-10 rounded-lg border border-border/50 cursor-pointer bg-transparent p-0.5" />
                        <input className={inp + " flex-1"} value={clubForm.primary_color} onChange={e => setClub("primary_color", e.target.value)} />
                      </div>
                    </div>
                  </div>
                </div>

                <Button type="submit" disabled={loading || !clubForm.name.trim()} className="w-full h-12 font-heading text-lg tracking-widest" style={{ background: "#BFFE00", color: "#0D1117" }}>
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "CREATE CLUB & CONTINUE"}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── OTP Screen ─────────────────────────────────────────────────────────────
  if (showOtp) {
    return (
      <AuthLayout eyebrow="One final step" storyTitle="Your place in the game is almost ready." storyText="Confirm your email so your identity, work and sporting story stay connected to you." icon={Mail} title="Verify your email" subtitle={`We sent a code to ${email}`}>
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>
        )}
        <div className="flex justify-center mb-6">
          <InputOTP maxLength={6} value={otpCode} onChange={setOtpCode} autoFocus autoComplete="one-time-code">
            <InputOTPGroup>
              <InputOTPSlot index={0} />
              <InputOTPSlot index={1} />
              <InputOTPSlot index={2} />
              <InputOTPSlot index={3} />
              <InputOTPSlot index={4} />
              <InputOTPSlot index={5} />
            </InputOTPGroup>
          </InputOTP>
        </div>
        <Button className="w-full h-12 font-medium" onClick={handleVerify} disabled={loading || otpCode.length < 6}>
          {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Verifying...</> : "Verify"}
        </Button>
        <p className="text-center text-sm text-muted-foreground mt-4">
          Didn't receive the code?{" "}
          <button onClick={handleResend} className="text-primary font-medium hover:underline">Resend</button>
        </p>
      </AuthLayout>
    );
  }

  // ── Registration Form ──────────────────────────────────────────────────────
  return (
    <AuthLayout eyebrow="Every journey needs a first whistle" storyTitle="Give your sporting story a place to live." storyText="Whether you play, organise, manage or support, this is where your contribution becomes part of African sport's lasting record." title="Create your SKOR account" subtitle="Choose your role and begin building your place in the game." footer={<>Already have an account? <Link to="/login" className="text-[#BFFE00] font-medium hover:underline">Sign in</Link></>}>
      {error && <div className="mb-4 p-3 rounded-xl border border-red-500/20 bg-red-500/10 text-red-300 text-sm">{error}</div>}

      <div className="mb-5">
        <Label className="mb-2.5 block text-xs uppercase tracking-[0.15em] text-white/60">I am joining as</Label>
        <div className="grid grid-cols-2 gap-2">
          {ROLES.map((role, idx) => {
            const Icon = role.icon;
            const isLast = idx === ROLES.length - 1 && ROLES.length % 2 !== 0;
            const active = selectedRole === role.id;
            return <button key={role.id} type="button" onClick={()=>setSelectedRole(role.id)} className={`rounded-xl border px-3 py-3 text-left transition-all ${active ? 'border-[#BFFE00]/55 bg-[#BFFE00]/10' : 'border-white/10 bg-white/[0.025] hover:border-white/20'} ${isLast ? 'col-span-2' : ''}`}>
              <div className="flex items-center gap-2"><Icon className={`w-4 h-4 ${active ? 'text-[#BFFE00]' : 'text-white/38'}`} /><span className="text-sm font-medium">{role.label}</span></div>
              <p className="text-[11px] text-white/60 mt-1.5 leading-4">{role.description}</p>
            </button>
          })}
        </div>
      </div>

      <button type="button" onClick={handleGoogleSignup} disabled={googleLoading || loading} className="w-full h-12 rounded-xl border border-white/12 bg-white/[0.035] hover:bg-white/[0.07] transition-colors flex items-center justify-center gap-3 text-sm font-medium disabled:opacity-60">
        {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />} Continue with Google
      </button>
      <div className="flex items-center gap-3 my-5"><div className="h-px bg-white/10 flex-1" /><span className="text-[11px] uppercase tracking-[0.18em] text-white/28">or use email</span><div className="h-px bg-white/10 flex-1" /></div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="space-y-2"><Label htmlFor="full-name" className="text-white/72">Full name</Label><div className="relative"><UserRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="full-name" autoComplete="name" autoFocus placeholder="Your full name" value={fullName} onChange={e=>setFullName(e.target.value)} className="pl-10 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required /></div></div>
        <div className="space-y-2"><Label htmlFor="email" className="text-white/72">Email address</Label><div className="relative"><Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="email" type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)} className="pl-10 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required /></div></div>
        <div className="space-y-2"><Label htmlFor="password" className="text-white/72">Password</Label><div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={e=>setPassword(e.target.value)} className="pl-10 pr-11 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required minLength={8} /><button type="button" onClick={()=>setShowPassword(v=>!v)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div></div>
        <div className="space-y-2"><Label htmlFor="confirm" className="text-white/72">Confirm password</Label><div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Repeat your password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="pl-10 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required minLength={8} /></div></div>
        <button type="submit" disabled={loading || googleLoading} className="w-full h-12 rounded-xl bg-[#BFFE00] text-[#090C10] font-semibold hover:bg-[#D0FF42] transition-colors flex items-center justify-center disabled:opacity-60">
          {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating account...</> : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}
