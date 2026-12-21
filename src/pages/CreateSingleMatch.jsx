import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { ensureUnifiedMatchForSingleEvent } from "@/lib/singleMatchBridge";
import SkorClubSelector from "@/components/singlematch/SkorClubSelector";
import { useSportEngineCatalog } from "@/hooks/useSportEngineCatalog";
import {
  ChevronLeft, ChevronRight, Upload, Calendar,
  MapPin, Zap, Tv, Ticket
} from "lucide-react";
import { isSuperAdmin } from "@/lib/permissionEngine";

const EVENT_TYPES = [
  { id: "friendly", label: "Friendly Match", emoji: "⚽", desc: "Casual match between two teams" },
  { id: "novelty", label: "Novelty Match", emoji: "🎉", desc: "A special match for fun or a community occasion" },
  { id: "preseason", label: "Preseason Match", emoji: "📅", desc: "Prepare a team before the season begins" },
  { id: "training_match", label: "Training Match", emoji: "🏃", desc: "Practice and test a squad" },
  { id: "fundraiser", label: "Fundraiser Match", emoji: "🤝", desc: "Raise support for a project or cause" },
  { id: "memorial", label: "Memorial Match", emoji: "🕊️", desc: "Play in honour of someone" },
  { id: "celebration", label: "Celebration Match", emoji: "🎊", desc: "Mark a club or community milestone" },
  { id: "legends", label: "Legends Match", emoji: "🏅", desc: "Former stars return to the field" },
  { id: "other", label: "Other Match", emoji: "🏟️", desc: "Give your match its own name and purpose" },
  { id: "exhibition", label: "Exhibition Match", emoji: "🎪", desc: "High-profile showcase game" },
  { id: "rivalry_match", label: "Rivalry Match", emoji: "🔥", desc: "Historic rival teams face off" },
  { id: "derby", label: "Derby", emoji: "⚡", desc: "Local or regional derby" },
  { id: "charity_match", label: "Charity Match", emoji: "❤️", desc: "Game for a good cause" },
  { id: "all_star_match", label: "All-Star Match", emoji: "⭐", desc: "Best players from different teams" },
  { id: "super_cup", label: "Super Cup", emoji: "🏆", desc: "Champions vs Cup winners" },
  { id: "creator_match", label: "Creator Match", emoji: "🎬", desc: "Influencer or celebrity game" },
  { id: "alumni_match", label: "Alumni Match", emoji: "🎓", desc: "Former players reunion game" },
  { id: "finals_only", label: "Finals Only", emoji: "🥇", desc: "Single deciding final match" },
];


const NIGERIAN_STATES = [
  "Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno",
  "Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo",
  "Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa",
  "Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba",
  "Yobe","Zamfara"
];

const S = {
  bg: "#0D1117",
  surf: "#161B22",
  surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)",
  ac: "#BFFE00",
  acd: "rgba(191,254,0,0.08)",
  acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)",
  w3: "rgba(255,255,255,0.3)",
};

export default function CreateSingleMatch() {
  const { user } = useAuth();
  const { data: sportCatalog = [] } = useSportEngineCatalog();
  const navigate = useNavigate();
  const editId = new URLSearchParams(window.location.search).get('edit');
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);

  const [form, setForm] = useState({
    event_type: "",
    sport: "Football",
    event_name: "",
    home_team_name: "",
    home_club_id: "",
    home_team_id: "",
    home_team_badge_url: "",
    home_team_source: "external",
    home_team_color: "#E53935",
    away_team_name: "",
    away_club_id: "",
    away_team_id: "",
    away_team_badge_url: "",
    away_team_source: "external",
    away_team_color: "#1565C0",
    venue_name: "",
    venue_city: "",
    venue_state: "",
    kickoff_datetime: "",
    banner_url: "",
    description: "",
    hashtags: "",
    ticket_link: "",
    livestream_link: "",
    highlights_url: "",
    accent_color: "#BFFE00",
    allow_fan_comments: true,
    allow_fan_media: true,
    predict_score_enabled: true,
    mvp_voting_enabled: true,
    is_public: true,
  });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!editId || !user?.id) return;
    skor.entities.SingleMatchEvent.get(editId).then(event => {
      if (event.organizer_id !== user.id && event.created_by !== user.id && !isSuperAdmin(user)) {
        toast.error('You cannot edit this match.'); navigate(`/match/${event.event_slug || editId}`); return;
      }
      setForm(current => ({ ...current, ...Object.fromEntries(Object.keys(current).map(key => [key, key === 'kickoff_datetime' ? (event[key] || '').slice(0, 16) : event[key] ?? current[key]])) }));
    }).catch(error => toast.error(error.message || 'Could not load the match.'));
  }, [editId, user?.id, user?.role, navigate]);

  const slugify = (text) =>
    text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  const handleBannerUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setBannerUploading(true);
    try {
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      set("banner_url", file_url);
    } catch {
      toast.error("Banner upload failed");
    } finally {
      setBannerUploading(false);
    }
  };

  const handlePublish = async () => {
    if (!form.home_team_name || !form.away_team_name || !form.kickoff_datetime) {
      toast.error("Fill in both team names and kickoff time");
      return;
    }
    setSaving(true);
    try {
      const slug = slugify(form.event_name || `${form.home_team_name}-vs-${form.away_team_name}`);
      // Optional club references are foreign keys. Empty form values must be
      // stored as NULL so external teams can edit their fixture later.
      const payload = {
        ...form,
        home_club_id: form.home_club_id || null,
        away_club_id: form.away_club_id || null,
        home_team_id: form.home_team_id || null,
        away_team_id: form.away_team_id || null,
      };
      const event = editId
        ? await skor.entities.SingleMatchEvent.update(editId, { ...payload, event_name: form.event_name || `${form.home_team_name} vs ${form.away_team_name}` })
        : await skor.entities.SingleMatchEvent.create({
          ...payload,
          event_slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
          event_name: form.event_name || `${form.home_team_name} vs ${form.away_team_name}`,
          status: "upcoming",
          total_views: 0,
          follower_count: 0,
          source_type: "single_match",
          organizer_email: user?.email || "",
          organizer_id: user?.id || "",
        });
      await ensureUnifiedMatchForSingleEvent(event, user);
      toast.success(editId ? 'Match updated!' : 'Match event published!');
      navigate(editId ? `/match/${event.event_slug || event.id}` : `/match/manage?id=${event.id}&created=1`);
    } catch (e) {
      toast.error(e.message || "Failed to publish");
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    width: "100%",
    background: S.surf2,
    border: `1px solid ${S.bdr}`,
    borderRadius: 10,
    padding: "12px 14px",
    fontSize: 14,
    color: "#fff",
    fontFamily: "DM Sans, sans-serif",
    outline: "none",
  };

  const labelStyle = {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: S.w3,
    marginBottom: 6,
    display: "block",
  };

  return (
    <div style={{ minHeight: "100vh", background: S.bg, color: "#fff", paddingBottom: 100 }}>
      {/* Header */}
      <div style={{
        position: "sticky", top: 0, zIndex: 50,
        background: "rgba(13,17,23,0.95)", backdropFilter: "blur(20px)",
        borderBottom: `1px solid ${S.bdr}`,
        display: "flex", alignItems: "center", gap: 12, padding: "14px 16px"
      }}>
        <button onClick={() => step > 1 ? setStep(s => s - 1) : navigate(-1)}
          style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 10, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <ChevronLeft size={18} color="#fff" />
        </button>
        <div style={{ flex: 1 }}>
          <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 20, letterSpacing: 2 }}>
            CREATE MATCH EVENT
          </p>
          <p style={{ fontSize: 11, color: S.w6 }}>Step {step} of 3</p>
        </div>
        {/* Step dots */}
        <div style={{ display: "flex", gap: 6 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{
              width: i === step ? 20 : 8, height: 8, borderRadius: 4,
              background: i <= step ? S.ac : S.surf2,
              transition: "all 0.2s"
            }} />
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 600, margin: "0 auto", padding: "24px 16px" }}>

        {/* ── STEP 1: Event Type ── */}
        {step === 1 && (
          <div>
            <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, letterSpacing: 2, marginBottom: 6 }}>
              WHAT KIND OF MATCH?
            </h2>
            <p style={{ color: S.w6, fontSize: 14, marginBottom: 24 }}>
              Choose the type of match event you are organising.
            </p>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {EVENT_TYPES.map(et => (
                <button key={et.id} onClick={() => { set("event_type", et.id); setStep(2); }}
                  style={{
                    background: form.event_type === et.id ? S.acd : S.surf,
                    border: `1px solid ${form.event_type === et.id ? S.acb : S.bdr}`,
                    borderRadius: 14, padding: "16px 14px", textAlign: "left",
                    cursor: "pointer", transition: "all 0.15s"
                  }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>{et.emoji}</div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: form.event_type === et.id ? S.ac : "#fff", marginBottom: 4 }}>
                    {et.label}
                  </p>
                  <p style={{ fontSize: 11, color: S.w6, lineHeight: 1.4 }}>{et.desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── STEP 2: Match Details ── */}
        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, letterSpacing: 2 }}>
              MATCH DETAILS
            </h2>

            {/* Sport */}
            <div>
              <label style={labelStyle}>Sport</label>
              <select value={form.sport} onChange={e => set("sport", e.target.value)} style={{ ...inputStyle, appearance: "none" }}>
                {sportCatalog.map(s => <option key={s.slug} value={s.name}>{s.name}</option>)}
              </select>
            </div>

            {/* Teams */}
            <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 16 }}>
              <p style={{ ...labelStyle, color: S.ac, marginBottom: 14 }}>TEAMS</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 10, alignItems: "center" }}>
                <div>
                  <label style={labelStyle}>Home Team *</label>
                  <SkorClubSelector side="home" accent={S.ac} value={form.home_club_id ? { id: form.home_club_id, name: form.home_team_name } : null}
                    onSelect={({id,name,badge_url}) => setForm(f => ({...f, home_club_id:id, home_team_id:id, home_team_name:name, home_team_badge_url:badge_url, home_team_source:"skor_club"}))}
                    onExternal={(name) => setForm(f => ({...f, home_club_id:"", home_team_id:"", home_team_name:name, home_team_badge_url:"", home_team_source:"external"}))} />
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="color" value={form.home_team_color}
                      onChange={e => set("home_team_color", e.target.value)}
                      style={{ width: 32, height: 32, borderRadius: 8, border: "none", cursor: "pointer", background: "none" }} />
                    <span style={{ fontSize: 11, color: S.w3 }}>Kit colour</span>
                  </div>
                </div>
                <div style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color: S.w3, textAlign: "center" }}>VS</div>
                <div>
                  <label style={labelStyle}>Away Team *</label>
                  <SkorClubSelector side="away" accent={S.ac} value={form.away_club_id ? { id: form.away_club_id, name: form.away_team_name } : null}
                    onSelect={({id,name,badge_url}) => setForm(f => ({...f, away_club_id:id, away_team_id:id, away_team_name:name, away_team_badge_url:badge_url, away_team_source:"skor_club"}))}
                    onExternal={(name) => setForm(f => ({...f, away_club_id:"", away_team_id:"", away_team_name:name, away_team_badge_url:"", away_team_source:"external"}))} />
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="color" value={form.away_team_color}
                      onChange={e => set("away_team_color", e.target.value)}
                      style={{ width: 32, height: 32, borderRadius: 8, border: "none", cursor: "pointer", background: "none" }} />
                    <span style={{ fontSize: 11, color: S.w3 }}>Kit colour</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Event name */}
            <div>
              <label style={labelStyle}>Event Name</label>
              <input value={form.event_name}
                onChange={e => set("event_name", e.target.value)}
                placeholder={`${form.home_team_name || "Home"} vs ${form.away_team_name || "Away"} — ${EVENT_TYPES.find(e => e.id === form.event_type)?.label || "Match"}`}
                style={inputStyle} />
              <p style={{ fontSize: 11, color: S.w3, marginTop: 5 }}>Leave blank to auto-generate from team names</p>
            </div>

            {/* Kickoff */}
            <div>
              <label style={labelStyle}>Kickoff Date & Time *</label>
              <div style={{ position: "relative" }}>
                <Calendar size={16} color={S.w3} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input type="datetime-local" value={form.kickoff_datetime}
                  onChange={e => set("kickoff_datetime", e.target.value)}
                  style={{ ...inputStyle, paddingLeft: 36 }} />
              </div>
            </div>

            {/* Venue */}
            <div>
              <label style={labelStyle}>Venue</label>
              <div style={{ position: "relative", marginBottom: 8 }}>
                <MapPin size={16} color={S.w3} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input value={form.venue_name} onChange={e => set("venue_name", e.target.value)}
                  placeholder="Stadium or ground name" style={{ ...inputStyle, paddingLeft: 36 }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input value={form.venue_city} onChange={e => set("venue_city", e.target.value)}
                  placeholder="City" style={inputStyle} />
                <select value={form.venue_state} onChange={e => set("venue_state", e.target.value)}
                  style={{ ...inputStyle, appearance: "none" }}>
                  <option value="">State</option>
                  {NIGERIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            {/* Description */}
            <div>
              <label style={labelStyle}>Match Preview / Description</label>
              <textarea value={form.description} onChange={e => set("description", e.target.value)}
                placeholder="Tell fans the story behind this match..."
                rows={4} style={{ ...inputStyle, resize: "vertical" }} />
            </div>

            <button onClick={() => setStep(3)} style={{
              background: S.ac, color: "#0D1117", border: "none", borderRadius: 12,
              padding: "14px", fontSize: 15, fontWeight: 700, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              fontFamily: "Bebas Neue, sans-serif", letterSpacing: 1, fontSize: 18
            }}>
              NEXT <ChevronRight size={18} />
            </button>
          </div>
        )}

        {/* ── STEP 3: Media & Settings ── */}
        {step === 3 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, letterSpacing: 2 }}>
              MEDIA & SETTINGS
            </h2>

            {/* Banner upload */}
            <div>
              <label style={labelStyle}>Match Banner</label>
              {form.banner_url ? (
                <div style={{ position: "relative" }}>
                  <img src={form.banner_url} alt="banner" style={{ width: "100%", height: 160, objectFit: "cover", borderRadius: 12 }} />
                  <button onClick={() => set("banner_url", "")} style={{
                    position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.7)",
                    border: "none", borderRadius: 8, color: "#fff", padding: "4px 10px",
                    fontSize: 12, cursor: "pointer"
                  }}>Change</button>
                </div>
              ) : (
                <label style={{
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  height: 140, background: S.surf, border: `2px dashed ${S.bdr}`, borderRadius: 12,
                  cursor: "pointer", gap: 8
                }}>
                  <Upload size={24} color={S.w3} />
                  <span style={{ fontSize: 13, color: S.w3 }}>
                    {bannerUploading ? "Uploading..." : "Upload match banner"}
                  </span>
                  <span style={{ fontSize: 11, color: S.w3 }}>Recommended: 1200×600px</span>
                  <input type="file" accept="image/*" onChange={handleBannerUpload} style={{ display: "none" }} />
                </label>
              )}
            </div>

            {/* Hashtags */}
            <div>
              <label style={labelStyle}>Hashtags</label>
              <input value={form.hashtags} onChange={e => set("hashtags", e.target.value)}
                placeholder="#RivalryNight #SkorAfrica" style={inputStyle} />
            </div>

            {/* Links */}
            <div>
              <label style={labelStyle}>Ticket Link (Optional)</label>
              <div style={{ position: "relative" }}>
                <Ticket size={16} color={S.w3} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input value={form.ticket_link} onChange={e => set("ticket_link", e.target.value)}
                  placeholder="https://tickets.example.com" style={{ ...inputStyle, paddingLeft: 36 }} />
              </div>
            </div>

            <div>
              <label style={labelStyle}>Livestream Link (Optional)</label>
              <div style={{ position: "relative" }}>
                <Tv size={16} color={S.w3} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input value={form.livestream_link} onChange={e => set("livestream_link", e.target.value)}
                  placeholder="YouTube or Facebook Live URL" style={{ ...inputStyle, paddingLeft: 36 }} />
              </div>
            </div>

            <div>
              <label style={labelStyle}>Highlights Link (Optional)</label>
              <input value={form.highlights_url} onChange={e => set('highlights_url', e.target.value)}
                placeholder="Video highlights URL" style={inputStyle} />
            </div>

            {/* Theme color */}
            <div>
              <label style={labelStyle}>Event Accent Colour</label>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <input type="color" value={form.accent_color}
                  onChange={e => set("accent_color", e.target.value)}
                  style={{ width: 48, height: 48, borderRadius: 12, border: "none", cursor: "pointer" }} />
                <div>
                  <p style={{ fontSize: 14, fontWeight: 600 }}>{form.accent_color}</p>
                  <p style={{ fontSize: 11, color: S.w3 }}>Used for event page highlights</p>
                </div>
              </div>
            </div>

            {/* Fan engagement toggles */}
            <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 16 }}>
              <p style={{ ...labelStyle, color: S.ac, marginBottom: 14 }}>FAN ENGAGEMENT</p>
              {[
                { key: "allow_fan_comments", label: "Allow fan comments", sub: "Fans can comment during the match" },
                { key: "allow_fan_media", label: "Fan photo/video uploads", sub: "Fans can upload match photos" },
                { key: "predict_score_enabled", label: "Predict the score", sub: "Fans predict the final score before kickoff" },
                { key: "mvp_voting_enabled", label: "MVP voting", sub: "Fans vote for Man of the Match" },
                { key: "is_public", label: "Public event", sub: "Appears in Discover and search results" },
              ].map(({ key, label, sub }) => (
                <div key={key} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  paddingBottom: 12, marginBottom: 12, borderBottom: `1px solid ${S.bdr}`
                }}>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 500 }}>{label}</p>
                    <p style={{ fontSize: 11, color: S.w3 }}>{sub}</p>
                  </div>
                  <button onClick={() => set(key, !form[key])} style={{
                    width: 46, height: 26, borderRadius: 999, border: "none",
                    background: form[key] ? S.ac : S.surf2,
                    cursor: "pointer", position: "relative", transition: "all 0.2s", flexShrink: 0
                  }}>
                    <div style={{
                      width: 18, height: 18, borderRadius: "50%",
                      background: form[key] ? "#0D1117" : "rgba(255,255,255,0.4)",
                      position: "absolute", top: 4,
                      left: form[key] ? 24 : 4,
                      transition: "all 0.2s"
                    }} />
                  </button>
                </div>
              ))}
            </div>

            {/* Publish */}
            <button onClick={handlePublish} disabled={saving} style={{
              background: S.ac, color: "#0D1117", border: "none", borderRadius: 14,
              padding: "16px", fontFamily: "Bebas Neue, sans-serif", fontSize: 20,
              letterSpacing: 2, cursor: saving ? "not-allowed" : "pointer",
              opacity: saving ? 0.6 : 1, display: "flex", alignItems: "center",
              justifyContent: "center", gap: 8
            }}>
              <Zap size={20} />
              {saving ? "SAVING..." : editId ? 'SAVE MATCH CHANGES' : "PUBLISH MATCH EVENT"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
