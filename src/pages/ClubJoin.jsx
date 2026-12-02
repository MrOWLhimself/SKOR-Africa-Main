import React, { useEffect, useMemo, useState } from "react";
import { withMyContact } from "@/lib/playerContacts";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { slugify } from "@/lib/clubStatsEngine";
import { toast } from "sonner";
import { Shield, CheckCircle2, LogIn, UserPlus, UserRoundCheck } from "lucide-react";

const safe = (p, f = []) => p.catch(() => f);
const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Guard", "Center", "Other"];
const S = {
  page: { minHeight: "100vh", background: "#05070A", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { width: "100%", maxWidth: 600, background: "#0D1117", border: "1px solid rgba(191,254,0,0.25)", borderRadius: 24, padding: 28 },
  inp: { width: "100%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: "12px 14px", color: "#fff", outline: "none", boxSizing: "border-box", fontSize: 14 },
  lbl: { display: "block", marginBottom: 6, fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.45)" },
  btn: (bg = "#BFFE00", col = "#0D1117") => ({ width: "100%", background: bg, color: col, border: "none", borderRadius: 12, padding: "13px 16px", fontWeight: 800, cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }),
};

export default function ClubJoin() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const clubId = searchParams.get("club_id") || searchParams.get("club");
  const { user, isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileForm, setProfileForm] = useState({ full_name: "", primary_position: "Forward", jersey_number: "", whatsapp: "" });
  const [joinForm, setJoinForm] = useState({ position: "Forward", jersey_number: "", player_phone: "" });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const { data: clubs = [], isLoading } = useQuery({
    queryKey: ["club-player-invite-clubs"],
    queryFn: () => safe(skor.entities.Club.list("-created_date", 3000), []),
  });

  const club = useMemo(() => clubs.find(c =>
    c.id === clubId || c.id === slug || c.slug === slug || c.subdomain === slug || slugify(c.name) === slug
  ), [clubs, slug, clubId]);

  const { data: playerProfiles = [], refetch: refetchProfile } = useQuery({
    queryKey: ["club-player-invite-profile", user?.id],
    queryFn: async () => withMyContact(await safe(skor.entities.PlayerProfile.filter({ user_id: user.id }, "", 5), [])),
    enabled: !!user?.id,
  });
  const profile = playerProfiles[0] || null;

  useEffect(() => {
    if (!user) return;
    setProfileForm(f => ({ ...f, full_name: f.full_name || user.full_name || "" }));
  }, [user]);

  useEffect(() => {
    if (!profile) return;
    setJoinForm(f => ({
      ...f,
      position: profile.primary_position || f.position || "Forward",
      jersey_number: profile.jersey_number || f.jersey_number || "",
      player_phone: profile.whatsapp || f.player_phone || "",
    }));
  }, [profile]);

  const createPermanentProfile = async () => {
    if (!user?.id) return;
    if (!profileForm.full_name.trim()) return toast.error("Your full name is required");
    setSaving(true);
    try {
      const existing = await safe(skor.entities.PlayerProfile.filter({ user_id: user.id }, "", 1), []);
      if (!existing.length) {
        await skor.entities.PlayerProfile.create({
          user_id: user.id,
          full_name: profileForm.full_name.trim(),
          primary_position: profileForm.primary_position || "Forward",
          jersey_number: profileForm.jersey_number ? Number(profileForm.jersey_number) : null,
          whatsapp: profileForm.whatsapp.trim() || null,
          availability: "Available",
          is_public: true,
        });
      }
      await refetchProfile();
      qc.invalidateQueries({ queryKey: ["player-profile"] });
      toast.success("Permanent SKOR player profile created");
    } catch (err) {
      toast.error(err?.message || "Could not create player profile");
    } finally {
      setSaving(false);
    }
  };

  const requestJoin = async (e) => {
    e.preventDefault();
    if (!club?.id || !user?.id || !profile?.id) return;
    // Email (from the account), phone and photo are required to register with a club.
    if (!user.email) return toast.error("Your SKOR account needs an email address. Add one in your profile settings first.");
    const phone = (joinForm.player_phone || profile.whatsapp || "").trim();
    if (phone.replace(/\D/g, "").length < 10) return toast.error("Enter a valid WhatsApp number");
    if (!profile.photo_url && !photoFile) return toast.error("Add your photo to register with the club");
    setSaving(true);
    try {
      let photoUrl = profile.photo_url || null;
      if (!photoUrl && photoFile) {
        const { addMyPlayerPhoto } = await import("@/lib/matchday");
        photoUrl = (await addMyPlayerPhoto(photoFile)).photo_url;
      }
      const existing = await safe(skor.entities.TeamPlayer.filter({ club_id: club.id, profile_id: profile.id }, "-created_date", 10), []);
      const open = existing.find(r => !["released", "rejected", "declined"].includes(String(r.status || "").toLowerCase()));
      if (open) {
        toast.info(`You already have a ${open.status || "pending"} request for this club.`);
        setDone(true);
        return;
      }

      await skor.entities.TeamPlayer.create({
        club_id: club.id,
        user_id: user.id,
        profile_id: profile.id,
        display_name: profile.full_name,
        player_email: user.email || null,
        player_phone: phone,
        photo_url: photoUrl,
        position: joinForm.position || profile.primary_position || "Forward",
        jersey_number: joinForm.jersey_number ? Number(joinForm.jersey_number) : (profile.jersey_number || null),
        status: "pending",
        source: "club_player_invite_link",
        requested_at: new Date().toISOString(),
        joined_date: new Date().toISOString().split("T")[0],
      });
      setDone(true);
      toast.success("Join request sent to the club manager");
    } catch (err) {
      toast.error(err?.message || "Could not send join request");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <div style={S.page}><p style={{ color: "rgba(255,255,255,0.5)" }}>Loading player invitation...</p></div>;
  if (!club) return <div style={S.page}><div style={{ ...S.card, textAlign: "center" }}><Shield style={{ width: 54, height: 54, color: "#BFFE00", margin: "0 auto 14px" }} /><h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36 }}>Club not found</h1><p style={{ color: "rgba(255,255,255,0.55)" }}>This player invitation link is invalid or the club no longer exists.</p></div></div>;

  if (done) return <div style={S.page}><div style={{ ...S.card, textAlign: "center" }}><CheckCircle2 style={{ width: 64, height: 64, color: "#BFFE00", margin: "0 auto 16px" }} /><p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", color: "#BFFE00", textTransform: "uppercase" }}>Request Sent</p><h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 38, margin: "8px 0" }}>{club.name}</h1><p style={{ color: "rgba(255,255,255,0.6)", marginBottom: 22 }}>Your permanent SKOR player profile has been attached to this request. The club manager will approve or reject it.</p><button onClick={() => window.location.href = `/club/${club.slug || slugify(club.name)}`} style={S.btn()}>View Club</button></div></div>;

  return <div style={S.page}><div style={S.card}>
    <div style={{ textAlign: "center", marginBottom: 24 }}>
      {club.logo_url ? <img src={club.logo_url} alt={club.name} style={{ width: 78, height: 78, borderRadius: 18, objectFit: "cover", margin: "0 auto 12px", display: "block" }} /> : <Shield style={{ width: 64, height: 64, color: "#BFFE00", margin: "0 auto 12px", display: "block" }} />}
      <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", color: "#BFFE00", textTransform: "uppercase" }}>Player Invitation</p>
      <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 40, margin: "8px 0 4px" }}>Join {club.name}</h1>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>One SKOR identity. One permanent career record.</p>
    </div>

    {!isAuthenticated ? <div style={{ textAlign: "center" }}><p style={{ color: "rgba(255,255,255,0.55)", fontSize: 14, marginBottom: 18 }}>Sign in or create your SKOR account first. Your player identity must belong to your account before you can join a club.</p><button onClick={() => skor.auth.redirectToLogin(window.location.href)} style={S.btn()}><LogIn size={16} /> Sign In / Create Account</button></div>
    : !profile ? <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      <div style={{ gridColumn: "1/-1", padding: 14, borderRadius: 14, background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.2)" }}><p style={{ fontWeight: 800, marginBottom: 4 }}>Create your permanent player profile</p><p style={{ color: "rgba(255,255,255,0.55)", fontSize: 13 }}>This profile will follow you across clubs, competitions, statistics and career history.</p></div>
      <div style={{ gridColumn: "1/-1" }}><label style={S.lbl}>Full Name *</label><input style={S.inp} value={profileForm.full_name} onChange={e => setProfileForm(f => ({ ...f, full_name: e.target.value }))} /></div>
      <div><label style={S.lbl}>Primary Position</label><select style={S.inp} value={profileForm.primary_position} onChange={e => setProfileForm(f => ({ ...f, primary_position: e.target.value }))}>{POSITIONS.map(p => <option key={p}>{p}</option>)}</select></div>
      <div><label style={S.lbl}>Preferred Jersey No.</label><input type="number" style={S.inp} value={profileForm.jersey_number} onChange={e => setProfileForm(f => ({ ...f, jersey_number: e.target.value }))} /></div>
      <div style={{ gridColumn: "1/-1" }}><label style={S.lbl}>WhatsApp number *</label><input type="tel" style={S.inp} value={profileForm.whatsapp} onChange={e => setProfileForm(f => ({ ...f, whatsapp: e.target.value }))} /></div>
      <button type="button" disabled={saving} onClick={createPermanentProfile} style={{ ...S.btn(), gridColumn: "1/-1", opacity: saving ? .65 : 1 }}><UserPlus size={16} /> {saving ? "Creating..." : "Create Permanent Player Profile"}</button>
    </div>
    : <form onSubmit={requestJoin} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.2)", borderRadius: 14, padding: 14, display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: "rgba(191,254,0,0.1)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>{profile.photo_url ? <img src={profile.photo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <UserRoundCheck color="#BFFE00" />}</div>
        <div><p style={{ fontWeight: 700, fontSize: 15 }}>{profile.full_name}</p><p style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{user.email}</p><p style={{ fontSize: 11, color: "#BFFE00", marginTop: 2 }}>Permanent SKOR profile linked</p></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}><div><label style={S.lbl}>Club Position</label><select style={S.inp} value={joinForm.position} onChange={e => setJoinForm(f => ({ ...f, position: e.target.value }))}>{POSITIONS.map(p => <option key={p}>{p}</option>)}</select></div><div><label style={S.lbl}>Jersey Number</label><input type="number" style={S.inp} value={joinForm.jersey_number} onChange={e => setJoinForm(f => ({ ...f, jersey_number: e.target.value }))} /></div><div style={{ gridColumn: "1/-1" }}><label style={S.lbl}>WhatsApp number *</label><input type="tel" required style={S.inp} value={joinForm.player_phone} onChange={e => setJoinForm(f => ({ ...f, player_phone: e.target.value }))} /></div>{!profile.photo_url && <div style={{ gridColumn: "1/-1" }}><label style={S.lbl}>Your photo *</label><label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", border: "1px dashed rgba(255,255,255,0.2)", borderRadius: 12, padding: 10 }}>{photoPreview ? <img src={photoPreview} alt="Your photo" style={{ width: 64, height: 76, objectFit: "cover", borderRadius: 10 }} /> : <span style={{ width: 64, height: 76, borderRadius: 10, background: "rgba(255,255,255,0.06)", display: "grid", placeItems: "center" }}><UserRoundCheck color="#BFFE00" /></span>}<span style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>{photoPreview ? "Change photo" : "Take or choose a clear, front-facing photo of you alone"}</span><input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) { setPhotoFile(f); setPhotoPreview(URL.createObjectURL(f)); } }} /></label></div>}<p style={{ gridColumn: "1/-1", fontSize: 11, color: "rgba(255,255,255,0.45)" }}>Email ({user.email || "missing"}), WhatsApp number and photo are required. Contact details are private to the club and organisers.</p></div>
      <button type="submit" disabled={saving} style={{ ...S.btn(), opacity: saving ? .65 : 1 }}><UserRoundCheck size={16} /> {saving ? "Sending..." : "Request to Join Club"}</button>
    </form>}
  </div></div>;
}
