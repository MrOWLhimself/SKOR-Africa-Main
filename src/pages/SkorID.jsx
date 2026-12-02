import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ShieldCheck, ShieldOff, QrCode, Copy, Download, MapPin,
  ChevronRight, IdCard
} from "lucide-react";

const safe = (p, fallback = []) => p.catch(() => fallback);
const nameOf = (p) => p?.display_name || p?.name || p?.full_name || "Player";

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.14)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w3: "rgba(255,255,255,0.25)",
  green: "#4CAF50", red: "#E53935", gold: "#FFD700",
};

function StatBox({ label, value, color }) {
  return (
    <div style={{ textAlign: "center", background: S.surf2, borderRadius: 14, padding: "14px 8px" }}>
      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 32, color: color || S.ac, lineHeight: 1 }}>
        {value ?? 0}
      </p>
      <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: S.w4, marginTop: 4 }}>
        {label}
      </p>
    </div>
  );
}

export default function SkorID() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showQR, setShowQR] = useState(false);
  const [copied, setCopied] = useState(false);

  // Try both Player entity (by email) and PlayerProfile
  const { data: playerArr = [], isLoading: loadingPlayer } = useQuery({
    queryKey: ["skor-id-player", user?.email],
    queryFn: () => safe(skor.entities.Player.filter({ player_email: user.email }, "-created_date", 5), []),
    enabled: !!user?.email,
  });

  const { data: profileArr = [], isLoading: loadingProfile } = useQuery({
    queryKey: ["skor-id-profile", user?.id],
    queryFn: () => safe(skor.entities.PlayerProfile.filter({ user_id: user.id }, "-created_date", 1), []),
    enabled: !!user?.id,
  });

  const { data: trophies = [] } = useQuery({
    queryKey: ["skor-id-trophies", profileArr[0]?.id],
    queryFn: () => safe(skor.entities.PlayerTrophy.filter({ profile_id: profileArr[0].id }, "-created_date", 20), []),
    enabled: !!profileArr[0]?.id,
  });

  const { data: tournamentHistory = [] } = useQuery({
    queryKey: ["skor-id-history", profileArr[0]?.id],
    queryFn: () => safe(skor.entities.TournamentPlayer.filter({ profile_id: profileArr[0].id }, "-created_date", 50), []),
    enabled: !!profileArr[0]?.id,
  });

  const player = playerArr[0] || null;
  const profile = profileArr[0] || null;
  const isLoading = loadingPlayer || loadingProfile;

  const displayName = nameOf(player || profile);
  const position = player?.position || profile?.position || "Player";
  const team = player?.club_name || player?.team_name || profile?.current_team || "Free Agent";
  const uniqueCode = profile?.unique_code || player?.unique_code || profile?.id?.slice(0, 8).toUpperCase() || "—";
  const isVerified = player?.verification_status === "verified" || profile?.verification_status === "verified";
  const city = player?.city || profile?.city || profile?.location_city || null;
  const age = player?.age || profile?.age || null;
  const nationality = player?.nationality || profile?.nationality || "Nigeria";

  const goals = player?.career_goals ?? profile?.career_goals ?? 0;
  const assists = player?.career_assists ?? profile?.career_assists ?? 0;
  const apps = player?.career_matches ?? player?.career_appearances ?? profile?.career_appearances ?? 0;
  const yellowCards = player?.career_yellow_cards ?? profile?.career_yellow_cards ?? 0;
  const redCards = player?.career_red_cards ?? profile?.career_red_cards ?? 0;

  const profileUrl = `${window.location.origin}/player?id=${profile?.id || player?.id || ""}`;
  const qrUrl = profile?.id || player?.id
    ? `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(profileUrl)}&bgcolor=0D1117&color=BFFE00`
    : null;

  const copyProfileLink = () => {
    navigator.clipboard.writeText(profileUrl);
    setCopied(true);
    toast.success("Profile link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadIDCard = () => {
    if (!qrUrl) return;
    const fullQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(profileUrl)}&bgcolor=0D1117&color=BFFE00`;
    window.open(fullQrUrl, '_blank');
  };

  if (isLoading) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", background: S.bg }}>
        <div style={{ width: 32, height: 32, border: `2px solid ${S.bdr}`, borderTopColor: S.ac, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      </div>
    );
  }

  if (!player && !profile) {
    return (
      <div style={{ minHeight: "70vh", background: S.bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 20px", textAlign: "center" }}>
        <div style={{ width: 80, height: 80, borderRadius: "50%", background: S.surf, border: `1px solid ${S.bdr2}`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
          <IdCard size={36} color={S.w3} />
        </div>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36, letterSpacing: 3, color: "#fff", marginBottom: 8 }}>
          NO SKÔR ID YET
        </h1>
        <p style={{ fontSize: 14, color: S.w6, maxWidth: 320, lineHeight: 1.6, marginBottom: 28 }}>
          Create your digital football identity. Stand out to scouts, clubs and coaches across Africa.
        </p>
        <button
          onClick={() => navigate("/dashboard")}
          style={{ background: S.ac, color: "#0D1117", border: "none", borderRadius: 12, padding: "14px 28px", fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 2, cursor: "pointer" }}>
          CREATE PLAYER PROFILE
        </button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: S.bg, color: "#fff", paddingBottom: 60 }}>
      {/* Header */}
      <div style={{ padding: "16px 16px 0", maxWidth: 600, margin: "0 auto" }}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.15em", color: S.w3, textTransform: "uppercase", marginBottom: 4 }}>
          Skôr Africa
        </p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36, letterSpacing: 3, color: "#fff" }}>
          SKÔR ID
        </h1>
      </div>

      <div style={{ maxWidth: 600, margin: "0 auto", padding: "16px" }}>

        {/* ID CARD */}
        <div style={{
          background: `linear-gradient(135deg, ${S.surf} 0%, #1C2128 100%)`,
          border: `1px solid ${isVerified ? "rgba(76,175,80,0.4)" : S.bdr2}`,
          borderRadius: 20, overflow: "hidden", marginBottom: 16, position: "relative"
        }}>
          {/* Card top accent */}
          <div style={{ height: 4, background: `linear-gradient(90deg, ${S.ac} 0%, #00E5FF 100%)` }} />

          <div style={{ padding: "20px 20px 16px" }}>
            {/* Name + verification */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  {isVerified ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 4, background: "rgba(76,175,80,0.15)", border: "1px solid rgba(76,175,80,0.35)", borderRadius: 999, padding: "3px 10px" }}>
                      <ShieldCheck size={12} color={S.green} />
                      <span style={{ fontSize: 10, fontWeight: 800, color: S.green, letterSpacing: "0.08em" }}>VERIFIED</span>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 4, background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 999, padding: "3px 10px" }}>
                      <ShieldOff size={12} color={S.w4} />
                      <span style={{ fontSize: 10, fontWeight: 700, color: S.w4, letterSpacing: "0.06em" }}>UNVERIFIED</span>
                    </div>
                  )}
                </div>
                <h2 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 34, letterSpacing: 2, lineHeight: 1, color: "#fff", marginBottom: 4 }}>
                  {displayName}
                </h2>
                <p style={{ fontSize: 13, color: S.w6 }}>
                  {position} · {team}
                </p>
                <div style={{ display: "flex", gap: 12, marginTop: 8, flexWrap: "wrap" }}>
                  {city && (
                    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: S.w4 }}>
                      <MapPin size={10} /> {city}
                    </span>
                  )}
                  {nationality && (
                    <span style={{ fontSize: 11, color: S.w4 }}>🇳🇬 {nationality}</span>
                  )}
                  {age && (
                    <span style={{ fontSize: 11, color: S.w4 }}>Age {age}</span>
                  )}
                </div>
              </div>

              {/* Photo / avatar */}
              <div style={{
                width: 72, height: 72, borderRadius: 16,
                background: S.acd, border: `2px solid ${S.acb}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: "Bebas Neue, sans-serif", fontSize: 32, color: S.ac,
                overflow: "hidden", flexShrink: 0, marginLeft: 12
              }}>
                {profile?.photo_url || player?.photo_url ? (
                  <img src={profile?.photo_url || player?.photo_url} alt={displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  displayName[0]
                )}
              </div>
            </div>

            {/* Unique code */}
            <div style={{
              background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 10,
              padding: "8px 12px", display: "flex", justifyContent: "space-between", alignItems: "center"
            }}>
              <div>
                <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.12em", color: S.w3, textTransform: "uppercase" }}>Player Code</p>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 4, color: S.ac }}>{uniqueCode}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.12em", color: S.w3, textTransform: "uppercase" }}>Platform</p>
                <p style={{ fontSize: 12, fontWeight: 700, color: S.w6 }}>Skôr Africa</p>
              </div>
            </div>
          </div>

          {/* Stats bar */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", borderTop: `1px solid ${S.bdr}` }}>
            {[
              ["Goals", goals, S.ac],
              ["Assists", assists, "#4488FF"],
              ["Apps", apps, S.w6],
              ["YC", yellowCards, "#F57F17"],
              ["RC", redCards, S.red],
            ].map(([label, value, color]) => (
              <div key={label} style={{ textAlign: "center", padding: "12px 4px", borderRight: `1px solid ${S.bdr}` }}>
                <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, color, lineHeight: 1 }}>{value}</p>
                <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: S.w3, textTransform: "uppercase", marginTop: 2 }}>{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
          <button onClick={() => setShowQR(v => !v)} style={{
            background: showQR ? S.acd : S.surf, border: `1px solid ${showQR ? S.acb : S.bdr}`,
            borderRadius: 14, padding: "14px", cursor: "pointer",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 6
          }}>
            <QrCode size={22} color={showQR ? S.ac : S.w6} />
            <span style={{ fontSize: 12, fontWeight: 700, color: showQR ? S.ac : S.w6 }}>QR Code</span>
          </button>

          <button onClick={copyProfileLink} style={{
            background: copied ? S.acd : S.surf, border: `1px solid ${copied ? S.acb : S.bdr}`,
            borderRadius: 14, padding: "14px", cursor: "pointer",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 6
          }}>
            <Copy size={22} color={copied ? S.ac : S.w6} />
            <span style={{ fontSize: 12, fontWeight: 700, color: copied ? S.ac : S.w6 }}>
              {copied ? "Copied!" : "Copy Link"}
            </span>
          </button>

          <button onClick={downloadIDCard} style={{
            background: S.surf, border: `1px solid ${S.bdr}`,
            borderRadius: 14, padding: "14px", cursor: qrUrl ? "pointer" : "not-allowed",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 4, opacity: qrUrl ? 1 : 0.5
          }}>
            <Download size={22} color={S.w6} />
            <span style={{ fontSize: 12, fontWeight: 700, color: S.w6 }}>Open QR Code</span>
            <span style={{ fontSize: 9, color: S.w3, textAlign: "center", lineHeight: 1.3 }}>Long press to save on mobile</span>
          </button>

          <button
            onClick={() => {
              const url = `${window.location.origin}/player?id=${profile?.id || ""}`;
              window.open(`https://wa.me/?text=${encodeURIComponent(`Check out my Skôr Africa profile!\n\n${displayName} · ${position}\n${url}`)}`, "_blank");
            }}
            style={{
              background: "rgba(37,211,102,0.1)", border: "1px solid rgba(37,211,102,0.25)",
              borderRadius: 14, padding: "14px", cursor: "pointer",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 6
            }}>
            <span style={{ fontSize: 22 }}>📲</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#25D366" }}>Share Profile</span>
          </button>
        </div>

        {/* QR Code display */}
        {showQR && qrUrl && (
          <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 24, textAlign: "center", marginBottom: 16 }}>
            <img src={qrUrl} alt="Skôr ID QR Code" style={{ width: 200, height: 200, borderRadius: 12, margin: "0 auto" }} />
            <p style={{ fontSize: 12, color: S.w4, marginTop: 12 }}>
              Scan to view {displayName}'s Skôr Africa profile
            </p>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 3, color: S.ac, marginTop: 6 }}>
              {uniqueCode}
            </p>
          </div>
        )}

        {/* Trophies */}
        {trophies.length > 0 && (
          <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16, marginBottom: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.gold, textTransform: "uppercase", marginBottom: 14 }}>
              {"🏆 Trophies & Awards"}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {trophies.slice(0, 5).map((t, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", background: S.surf2, borderRadius: 10 }}>
                  <span style={{ fontSize: 20 }}>{t.award_type === "winner" ? "🥇" : t.award_type === "runner_up" ? "🥈" : "⭐"}</span>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{t.award_name || t.title || "Award"}</p>
                    <p style={{ fontSize: 11, color: S.w4 }}>{t.tournament_name || ""} {t.season_year ? `· ${t.season_year}` : ""}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tournament history */}
        {tournamentHistory.length > 0 && (
          <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16, marginBottom: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.ac, textTransform: "uppercase", marginBottom: 14 }}>
              📋 Tournament History
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {tournamentHistory.slice(0, 6).map((tp, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: S.surf2, borderRadius: 10 }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{tp.tournament_name || "Tournament"}</p>
                    <p style={{ fontSize: 11, color: S.w4 }}>{tp.team_name || ""}</p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: S.ac }}>{tp.goals || 0}g {tp.assists || 0}a</p>
                    <p style={{ fontSize: 10, color: S.w4 }}>{tp.appearances || 1} app{(tp.appearances || 1) !== 1 ? "s" : ""}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* View full profile link */}
        {profile?.id && (
          <button
            onClick={() => navigate(`/player?id=${profile.id}`)}
            style={{
              width: "100%", background: S.acd, border: `1px solid ${S.acb}`,
              borderRadius: 14, padding: "14px", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 2, color: S.ac
            }}>
            VIEW FULL PLAYER PROFILE <ChevronRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}