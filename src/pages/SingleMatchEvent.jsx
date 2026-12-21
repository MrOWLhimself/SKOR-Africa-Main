import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import {
  ChevronLeft, Share2, Bell, BellOff, MapPin, Calendar,
  Tv, Ticket, Users, Send,
  Clock, Camera
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { ensureUnifiedMatchForSingleEvent } from "@/lib/singleMatchBridge";
import { usePageMeta } from "@/hooks/usePageMeta";
import { socialMetadata } from "@/lib/socialMetadata";
import { getPublicSingleMatchSponsors } from "@/lib/publicCommercialData";
import './singleMatchPublic.css';
import { isSuperAdmin } from "@/lib/permissionEngine";

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.12)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w2: "rgba(255,255,255,0.2)",
  red: "#E53935", gold: "#FFD700", green: "#25D366",
};

const EVENT_TYPE_LABELS = {
  friendly: "Friendly", exhibition: "Exhibition", rivalry_match: "Rivalry Match",
  novelty: "Novelty Match", preseason: "Preseason Match", training_match: "Training Match",
  fundraiser: "Fundraiser Match", memorial: "Memorial Match", celebration: "Celebration Match",
  legends: "Legends Match", other: "Special Match",
  derby: "Derby", charity_match: "Charity Match", all_star_match: "All-Star Match",
  super_cup: "Super Cup", creator_match: "Creator Match", alumni_match: "Alumni Match",
  finals_only: "Final"
};

const EVENT_TYPE_EMOJIS = {
  friendly: "⚽", exhibition: "🎪", rivalry_match: "🔥", derby: "⚡",
  charity_match: "❤️", all_star_match: "⭐", super_cup: "🏆",
  creator_match: "🎬", alumni_match: "🎓", finals_only: "🥇"
};

const TABS = ["OVERVIEW", "LINEUP", "EVENTS", "FAN ZONE", "MEDIA"];

function Countdown({ kickoff }) {
  const [timeLeft, setTimeLeft] = useState({});

  useEffect(() => {
    const calc = () => {
      const diff = new Date(kickoff) - new Date();
      if (diff <= 0) return setTimeLeft(null);
      setTimeLeft({
        d: Math.floor(diff / 86400000),
        h: Math.floor((diff % 86400000) / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      });
    };
    calc();
    const t = setInterval(calc, 1000);
    return () => clearInterval(t);
  }, [kickoff]);

  if (!timeLeft) return null;
  const { d, h, m, s } = timeLeft;

  return (
    <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
      {[["DAYS", d], ["HRS", h], ["MIN", m], ["SEC", s]].map(([label, val]) => (
        <div key={label} style={{
          background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 12,
          padding: "10px 16px", textAlign: "center", minWidth: 60
        }}>
          <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: S.ac, lineHeight: 1 }}>
            {String(val).padStart(2, "0")}
          </p>
          <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.12em", color: S.w4, marginTop: 2 }}>
            {label}
          </p>
        </div>
      ))}
    </div>
  );
}

function TeamCrest({ src, name, color }) {
  const [failed, setFailed] = useState(false);
  const initials = (name || "TEAM").split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase();
  return (
    <div style={{
      width: 86, height: 86, borderRadius: 24, margin: "0 auto 12px", padding: 12,
      background: "linear-gradient(145deg, rgba(255,255,255,.11), rgba(255,255,255,.035))",
      border: "1px solid rgba(255,255,255,.13)", boxShadow: "0 18px 45px rgba(0,0,0,.28)",
      display: "grid", placeItems: "center", overflow: "hidden"
    }}>
      {src && !failed ? (
        <img src={src} alt={`${name || "Club"} logo`} onError={() => setFailed(true)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : (
        <div style={{
          width: "100%", height: "100%", borderRadius: 18, background: color || "#222",
          display: "grid", placeItems: "center", fontFamily: "Bebas Neue, sans-serif",
          fontSize: 24, letterSpacing: 1, color: "#fff"
        }}>{initials}</div>
      )}
    </div>
  );
}

function LiveScoreDisplay({ event }) {
  const isLive = event.status === "live";
  const isCompleted = event.status === "completed";
  const ac = event.accent_color || S.ac;
  const kickoff = event.kickoff_datetime ? new Date(event.kickoff_datetime) : null;
  const dateText = kickoff && !Number.isNaN(kickoff.getTime())
    ? kickoff.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    : "";
  const timeText = kickoff && !Number.isNaN(kickoff.getTime())
    ? kickoff.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })
    : "";
  const statusLabel = isLive ? "LIVE" : isCompleted ? "FULL TIME" : (EVENT_TYPE_LABELS[event.event_type] || "FIXTURE").toUpperCase();

  return (
    <div className="single-match-scorecard">
      <div style={{
        position: "relative", overflow: "hidden", borderRadius: 28,
        border: "1px solid rgba(255,255,255,.11)",
        background: "radial-gradient(circle at 50% 0%, rgba(191,254,0,.12), transparent 35%), linear-gradient(145deg,#111820 0%,#0B0F14 52%,#111820 100%)",
        boxShadow: "0 28px 80px rgba(0,0,0,.38)", padding: "18px 18px 20px"
      }}>
        <div style={{ position: "absolute", width: 220, height: 220, borderRadius: "50%", background: `${event.home_team_color || "#E53935"}18`, filter: "blur(4px)", left: -100, top: 90 }} />
        <div style={{ position: "absolute", width: 220, height: 220, borderRadius: "50%", background: `${event.away_team_color || "#1565C0"}18`, filter: "blur(4px)", right: -100, top: 90 }} />

        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <p style={{ margin: 0, fontSize: 10, fontWeight: 900, letterSpacing: ".18em", color: ac }}>SKOR AFRICA</p>
            <p style={{ margin: "4px 0 0", fontSize: 10, fontWeight: 700, letterSpacing: ".1em", color: S.w4 }}>
              {event.event_name || "SINGLE MATCH"}
            </p>
          </div>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 999, padding: "6px 11px",
            background: isLive ? "rgba(229,57,53,.14)" : isCompleted ? "rgba(255,255,255,.07)" : `${ac}12`,
            border: `1px solid ${isLive ? "rgba(229,57,53,.32)" : isCompleted ? "rgba(255,255,255,.1)" : `${ac}35`}`,
            fontSize: 10, fontWeight: 900, letterSpacing: ".12em", color: isLive ? S.red : isCompleted ? S.w6 : ac
          }}>
            {isLive && <span style={{ width: 6, height: 6, borderRadius: "50%", background: S.red, animation: "pulse 1.4s ease-in-out infinite" }} />}
            {statusLabel}
          </div>
        </div>

        <div style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)", gap: 10, alignItems: "center", padding: "28px 0 20px" }}>
          <div style={{ textAlign: "center", minWidth: 0 }}>
            <TeamCrest src={event.home_team_badge_url} name={event.home_team_name} color={event.home_team_color} />
            <p style={{ margin: 0, fontFamily: "Bebas Neue, sans-serif", fontSize: 20, lineHeight: 1.05, letterSpacing: .7, overflowWrap: "anywhere" }}>{event.home_team_name}</p>
          </div>

          <div style={{ textAlign: "center", minWidth: 94 }}>
            {(isLive || isCompleted) ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 58, lineHeight: 1, color: "#fff" }}>{event.home_score ?? 0}</span>
                <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 24, color: ac }}>-</span>
                <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 58, lineHeight: 1, color: "#fff" }}>{event.away_score ?? 0}</span>
              </div>
            ) : (
              <div>
                <p style={{ margin: 0, fontFamily: "Bebas Neue, sans-serif", fontSize: 30, color: ac, letterSpacing: 4 }}>VS</p>
                {timeText && <p style={{ margin: "5px 0 0", fontSize: 11, fontWeight: 800, color: S.w6 }}>{timeText}</p>}
              </div>
            )}
            {event.went_to_pens && <p style={{ margin: "5px 0 0", fontSize: 10, color: S.w4 }}>{event.home_score_pens}-{event.away_score_pens} PEN</p>}
          </div>

          <div style={{ textAlign: "center", minWidth: 0 }}>
            <TeamCrest src={event.away_team_badge_url} name={event.away_team_name} color={event.away_team_color} />
            <p style={{ margin: 0, fontFamily: "Bebas Neue, sans-serif", fontSize: 20, lineHeight: 1.05, letterSpacing: .7, overflowWrap: "anywhere" }}>{event.away_team_name}</p>
          </div>
        </div>

        <div style={{ position: "relative", borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 13, display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "5px 12px", textAlign: "center" }}>
          {dateText && <span style={{ fontSize: 10, fontWeight: 700, color: S.w4 }}>{dateText}{isCompleted ? "" : timeText ? ` · ${timeText}` : ""}</span>}
          {(event.venue_name || event.venue_city) && <span style={{ fontSize: 10, fontWeight: 700, color: S.w4 }}>{[event.venue_name, event.venue_city].filter(Boolean).join(" · ")}</span>}
          <span style={{ width: "100%", fontSize: 9, fontWeight: 900, letterSpacing: ".16em", color: "rgba(255,255,255,.22)", marginTop: 3 }}>SKOR.AFRICA</span>
        </div>
      </div>
    </div>
  );
}

function OverviewTab({ event, matchEvents, lineups, sponsors, isOrganizer, user }) {
  const isUpcoming = event.status === "upcoming";
  const isCompleted = event.status === "completed";
  const ac = event.accent_color || S.ac;

  const homeGoals = matchEvents.filter(e => e.event_type === "goal" && e.team_side === "home");
  const awayGoals = matchEvents.filter(e => e.event_type === "goal" && e.team_side === "away");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

      {/* Countdown for upcoming */}
      {isUpcoming && event.kickoff_datetime && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 20, textAlign: "center" }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.w4, marginBottom: 12, textTransform: "uppercase" }}>
            Kickoff in
          </p>
          <Countdown kickoff={event.kickoff_datetime} />
        </div>
      )}

      {/* Match completed result */}
      {isCompleted && event.man_of_match_name && (
        <div style={{ background: "rgba(255,215,0,0.06)", border: "1px solid rgba(255,215,0,0.2)", borderRadius: 16, padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 28 }}>⭐</span>
          <div>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", color: "rgba(255,215,0,0.7)", textTransform: "uppercase" }}>Man of the Match</p>
            <p style={{ fontSize: 17, fontWeight: 700, color: "#fff" }}>{event.man_of_match_name}</p>
          </div>
        </div>
      )}

      {/* Goal scorers */}
      {(homeGoals.length > 0 || awayGoals.length > 0) && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 12, textTransform: "uppercase" }}>⚽ Goals</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <p style={{ fontSize: 11, color: S.w4, marginBottom: 8 }}>{event.home_team_name}</p>
              {homeGoals.map((g, i) => (
                <p key={i} style={{ fontSize: 13, color: "#fff", marginBottom: 4 }}>
                  {g.player_name} <span style={{ color: S.w4 }}>{g.minute}'</span>
                </p>
              ))}
            </div>
            <div style={{ textAlign: "right" }}>
              <p style={{ fontSize: 11, color: S.w4, marginBottom: 8 }}>{event.away_team_name}</p>
              {awayGoals.map((g, i) => (
                <p key={i} style={{ fontSize: 13, color: "#fff", marginBottom: 4 }}>
                  {g.player_name} <span style={{ color: S.w4 }}>{g.minute}'</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Match info */}
      <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 14, textTransform: "uppercase" }}>Match Info</p>
        {[
          event.kickoff_datetime && {
            icon: <Calendar size={14} />, label: "Date & Time",
            value: new Date(event.kickoff_datetime).toLocaleString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })
          },
          event.venue_name && {
            icon: <MapPin size={14} />, label: "Venue",
            value: [event.venue_name, event.venue_city, event.venue_state].filter(Boolean).join(", ")
          },
          event.livestream_link && {
            icon: <Tv size={14} />, label: "Livestream",
            value: "Watch Live", href: event.livestream_link
          },
          event.ticket_link && {
            icon: <Ticket size={14} />, label: "Tickets",
            value: "Get Tickets", href: event.ticket_link
          },
        ].filter(Boolean).map(({ icon, label, value, href }, i) => (
          <div key={i} style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "flex-start" }}>
            <span style={{ color: S.w4, marginTop: 2, flexShrink: 0 }}>{icon}</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 11, color: S.w4 }}>{label}</p>
              {href ? (
                <a href={href} target="_blank" rel="noreferrer"
                  style={{ fontSize: 13, fontWeight: 600, color: ac }}>
                  {value} →
                </a>
              ) : (
                <p style={{ fontSize: 13, fontWeight: 500, color: "#fff" }}>{value}</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Description */}
      {event.description && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 10, textTransform: "uppercase" }}>About This Match</p>
          <p style={{ fontSize: 14, color: S.w6, lineHeight: 1.65 }}>{event.description}</p>
        </div>
      )}

      {/* Post match report */}
      {isCompleted && event.post_match_report && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.gold, marginBottom: 10, textTransform: "uppercase" }}>📋 Match Report</p>
          <p style={{ fontSize: 14, color: S.w6, lineHeight: 1.65 }}>{event.post_match_report}</p>
        </div>
      )}

      {/* Sponsors */}
      {sponsors.length > 0 && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.w4, marginBottom: 14, textTransform: "uppercase" }}>Sponsors</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {sponsors.map(sp => (
              <div key={sp.id} style={{
                background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 10, padding: "8px 14px",
                display: "flex", alignItems: "center", gap: 8
              }}>
                {sp.logo_url && <img src={sp.logo_url} alt={sp.company_name} style={{ width: 24, height: 24, objectFit: "contain", borderRadius: 4 }} />}
                <span style={{ fontSize: 12, fontWeight: 600, color: "#fff" }}>{sp.company_name}</span>
                <span style={{ fontSize: 10, color: S.w4, textTransform: "capitalize" }}>{sp.tier}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Organiser actions */}
      {isOrganizer && (
        <div style={{ background: S.acd, border: `1px solid ${S.acb}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.ac, marginBottom: 14, textTransform: "uppercase" }}>Organiser Actions</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <a href={`/match/manage?id=${event.id}`} style={{
              background: S.ac, color: "#0D1117", borderRadius: 10, padding: "11px 16px",
              fontFamily: "Bebas Neue, sans-serif", fontSize: 16, letterSpacing: 1,
              textDecoration: "none", textAlign: "center", display: "block"
            }}>
              ⚡ MANAGE MATCH
            </a>
            <a href={event.match_id ? `/matches/${event.match_id}` : `/match/${event.event_slug || event.id}`} target="_blank" rel="noreferrer" style={{
              background: S.surf, border: `1px solid ${S.bdr}`, color: "#fff", borderRadius: 10,
              padding: "11px 16px", fontSize: 14, fontWeight: 600,
              textDecoration: "none", textAlign: "center", display: "block"
            }}>
              📺 Open Match Center
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function LineupTab({ event, lineups }) {
  const home = lineups.filter(p => p.team_side === "home" && p.is_starter);
  const away = lineups.filter(p => p.team_side === "away" && p.is_starter);
  const homeSubs = lineups.filter(p => p.team_side === "home" && !p.is_starter);
  const awaySubs = lineups.filter(p => p.team_side === "away" && !p.is_starter);
  const ac = event.accent_color || S.ac;

  if (lineups.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: S.w4 }}>
        <Users size={40} style={{ marginBottom: 12, opacity: 0.4 }} />
        <p style={{ fontSize: 16, fontWeight: 600 }}>Lineups pending</p>
        <p style={{ fontSize: 13, marginTop: 6 }}>Check back closer to kickoff</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {(event.home_lineup_status !== 'submitted' || event.away_lineup_status !== 'submitted') && <p style={{ color: S.w6, fontSize: 13 }}>
        {event.home_lineup_status !== 'submitted' ? `${event.home_team_name} lineup pending` : ''}{event.home_lineup_status !== 'submitted' && event.away_lineup_status !== 'submitted' ? ' · ' : ''}{event.away_lineup_status !== 'submitted' ? `${event.away_team_name} lineup pending` : ''}
      </p>}
      {/* Starting lineup side by side */}
      <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 14, textTransform: "uppercase" }}>{event.sport?.toLowerCase() === 'football' ? 'Starting XI' : event.sport?.toLowerCase() === 'volleyball' ? 'Starting six' : 'Starting lineup'}</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: "#fff", marginBottom: 10, borderBottom: `1px solid ${S.bdr}`, paddingBottom: 6 }}>{event.home_team_name}</p>
            {home.map((p, i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: S.w4, width: 18 }}>{p.jersey_number}</span>
                <span style={{ fontSize: 12, color: "#fff" }}>{p.player_name} {p.is_captain ? "(C)" : ""}</span>
              </div>
            ))}
          </div>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, color: "#fff", marginBottom: 10, borderBottom: `1px solid ${S.bdr}`, paddingBottom: 6 }}>{event.away_team_name}</p>
            {away.map((p, i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: S.w4, width: 18 }}>{p.jersey_number}</span>
                <span style={{ fontSize: 12, color: "#fff" }}>{p.player_name} {p.is_captain ? "(C)" : ""}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Substitutes */}
      {(homeSubs.length > 0 || awaySubs.length > 0) && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.w4, marginBottom: 14, textTransform: "uppercase" }}>Substitutes</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              {homeSubs.map((p, i) => (
                <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: S.w4, width: 18 }}>{p.jersey_number}</span>
                  <span style={{ fontSize: 12, color: S.w6 }}>{p.player_name}</span>
                </div>
              ))}
            </div>
            <div>
              {awaySubs.map((p, i) => (
                <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: S.w4, width: 18 }}>{p.jersey_number}</span>
                  <span style={{ fontSize: 12, color: S.w6 }}>{p.player_name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EventsTab({ matchEvents, event }) {
  const ac = event.accent_color || S.ac;

  if (matchEvents.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: S.w4 }}>
        <Clock size={40} style={{ marginBottom: 12, opacity: 0.4 }} />
        <p style={{ fontSize: 16, fontWeight: 600 }}>No events yet</p>
        <p style={{ fontSize: 13, marginTop: 6 }}>Events will appear here once the match begins</p>
      </div>
    );
  }

  const icons = {
    goal: { emoji: "⚽", color: ac },
    own_goal: { emoji: "⚽", color: S.red },
    penalty_goal: { emoji: "⚽🎯", color: ac },
    assist: { emoji: "🅰️", color: "#4488FF" },
    yellow_card: { emoji: "🟨", color: "#F57F17" },
    red_card: { emoji: "🟥", color: S.red },
    sub_on: { emoji: "🔄", color: "#4CAF50" },
    sub_off: { emoji: "🔄", color: S.red },
    injury: { emoji: "🩹", color: S.red },
  };

  const sorted = [...matchEvents].sort((a, b) => (a.minute || 0) - (b.minute || 0));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {sorted.map((ev, i) => {
        const cfg = icons[ev.event_type] || { emoji: "•", color: S.w4 };
        const isHome = ev.team_side === "home";
        return (
          <div key={i} style={{
            background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 12,
            padding: "12px 14px", display: "grid",
            gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "center"
          }}>
            <div style={{ textAlign: isHome ? "left" : "right", order: isHome ? 0 : 2 }}>
              {(ev.event_type !== "sub_off" || isHome) && (
                <p style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{ev.player_name}</p>
              )}
              {ev.related_player_name && (
                <p style={{ fontSize: 11, color: S.w4 }}>{ev.related_player_name}</p>
              )}
            </div>
            <div style={{ textAlign: "center", order: 1 }}>
              <p style={{ fontSize: 20 }}>{cfg.emoji}</p>
              <p style={{ fontSize: 11, fontWeight: 700, color: S.w4 }}>{ev.minute}'</p>
            </div>
            <div style={{ textAlign: isHome ? "right" : "left", order: isHome ? 2 : 0 }}>
              <p style={{ fontSize: 11, color: S.w4, textTransform: "capitalize" }}>
                {isHome ? event.home_team_name : event.away_team_name}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FanZoneTab({ event, user }) {
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [predHome, setPredHome] = useState("");
  const [predAway, setPredAway] = useState("");
  const ac = event.accent_color || S.ac;

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["single-match-posts", event.id],
    queryFn: () => skor.entities.FanPost.filter({ tournament_id: event.id, is_approved: true }, "-created_date", 30),
    refetchInterval: 15000,
  });

  const { data: followerData } = useQuery({
    queryKey: ["single-match-follower", event.id, user?.id],
    queryFn: () => user ? skor.entities.SingleMatchFollower.filter({ event_id: event.id, user_id: user.id }).then(r => r[0] || null) : null,
    enabled: !!user,
  });

  const postMutation = useMutation({
    mutationFn: () => skor.entities.FanPost.create({
      tournament_id: event.id,
      user_id: user?.id || "anon",
      user_name: user?.full_name || "Fan",
      content: comment,
      post_type: "text",
      is_approved: true,
      likes_count: 0,
    }),
    onSuccess: () => { qc.invalidateQueries(["single-match-posts", event.id]); setComment(""); },
    onError: () => toast.error("Failed to post"),
  });

  const predictMutation = useMutation({
    mutationFn: () => {
      const data = {
        event_id: event.id,
        user_id: user.id,
        user_name: user.full_name || "Fan",
        score_prediction_home: parseInt(predHome) || 0,
        score_prediction_away: parseInt(predAway) || 0,
      };
      return followerData
        ? skor.entities.SingleMatchFollower.update(followerData.id, data)
        : skor.entities.SingleMatchFollower.create(data);
    },
    onSuccess: () => { qc.invalidateQueries(["single-match-follower", event.id, user?.id]); toast.success("Prediction saved!"); },
    onError: () => toast.error("Failed to save prediction"),
  });

  const timeAgo = (date) => {
    if (!date) return "";
    const d = Date.now() - new Date(date).getTime();
    const m = Math.floor(d / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m}m ago`;
    if (m < 1440) return `${Math.floor(m / 60)}h ago`;
    return `${Math.floor(m / 1440)}d ago`;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Predict the score */}
      {event.predict_score_enabled && event.status === "upcoming" && (
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 14, textTransform: "uppercase" }}>🎯 Predict the Score</p>
          {followerData?.score_prediction_home !== undefined ? (
            <p style={{ fontSize: 14, color: S.w6 }}>
              Your prediction: {event.home_team_name} {followerData.score_prediction_home} — {followerData.score_prediction_away} {event.away_team_name}
            </p>
          ) : user ? (
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "center", marginBottom: 12 }}>
                <div style={{ textAlign: "center" }}>
                  <p style={{ fontSize: 11, color: S.w4, marginBottom: 6 }}>{event.home_team_name}</p>
                  <input type="number" min={0} max={20} value={predHome} onChange={e => setPredHome(e.target.value)}
                    style={{ width: "100%", background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px", textAlign: "center", fontSize: 24, fontFamily: "Bebas Neue, sans-serif", color: "#fff", outline: "none" }} />
                </div>
                <span style={{ fontSize: 18, color: S.w4, textAlign: "center" }}>–</span>
                <div style={{ textAlign: "center" }}>
                  <p style={{ fontSize: 11, color: S.w4, marginBottom: 6 }}>{event.away_team_name}</p>
                  <input type="number" min={0} max={20} value={predAway} onChange={e => setPredAway(e.target.value)}
                    style={{ width: "100%", background: S.surf2, border: `1px solid ${S.bdr2}`, borderRadius: 10, padding: "10px", textAlign: "center", fontSize: 24, fontFamily: "Bebas Neue, sans-serif", color: "#fff", outline: "none" }} />
                </div>
              </div>
              <button onClick={() => predictMutation.mutate()} disabled={predHome === "" || predAway === ""} style={{
                width: "100%", background: ac, color: "#0D1117", border: "none", borderRadius: 10,
                padding: "11px", fontSize: 14, fontWeight: 700, cursor: "pointer"
              }}>Submit Prediction</button>
            </div>
          ) : (
            <button onClick={() => skor.auth.redirectToLogin(window.location.href)} style={{
              width: "100%", background: S.acd, border: `1px solid ${S.acb}`, color: ac,
              borderRadius: 10, padding: "11px", fontSize: 14, fontWeight: 600, cursor: "pointer"
            }}>Sign in to predict</button>
          )}
        </div>
      )}

      {/* Comments */}
      {event.allow_fan_comments && (
        <div>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: ac, marginBottom: 14, textTransform: "uppercase" }}>💬 Fan Comments</p>

          {user ? (
            <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 12, marginBottom: 12, display: "flex", gap: 8 }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: S.acd, border: `1px solid ${S.acb}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: ac, flexShrink: 0 }}>
                {(user.full_name || "Y")[0]}
              </div>
              <input value={comment} onChange={e => setComment(e.target.value)}
                placeholder="What do you think?"
                onKeyDown={e => e.key === "Enter" && comment.trim() && postMutation.mutate()}
                style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "#fff", fontSize: 14 }} />
              <button onClick={() => postMutation.mutate()} disabled={!comment.trim() || postMutation.isPending}
                style={{ background: ac, border: "none", borderRadius: 8, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                <Send size={14} color="#0D1117" />
              </button>
            </div>
          ) : (
            <button onClick={() => skor.auth.redirectToLogin(window.location.href)} style={{
              width: "100%", background: S.acd, border: `1px solid ${S.acb}`, color: ac,
              borderRadius: 12, padding: "12px", fontSize: 14, fontWeight: 600,
              cursor: "pointer", marginBottom: 12
            }}>Sign in to comment 💬</button>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {posts.map(p => (
              <div key={p.id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 12, padding: "10px 12px", display: "flex", gap: 10 }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: S.surf2, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0, color: S.w6 }}>
                  {(p.user_name || "F")[0]}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>{p.user_name}</span>
                    <span style={{ fontSize: 10, color: S.w4 }}>{timeAgo(p.created_date)}</span>
                  </div>
                  <p style={{ fontSize: 13, color: S.w6, marginTop: 3 }}>{p.content}</p>
                </div>
              </div>
            ))}
            {posts.length === 0 && (
              <p style={{ textAlign: "center", fontSize: 13, color: S.w4, padding: "20px 0" }}>Be the first to comment! 🎙️</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── MAIN PAGE ──────────────────────────────────────────────────────────────

export default function SingleMatchEventPage() {
  const { slug: routeSlug } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = new URLSearchParams(window.location.search);
  const eventId = params.get("id") || routeSlug;
  const [activeTab, setActiveTab] = useState("OVERVIEW");

  const { data: event, isLoading } = useQuery({
    queryKey: ["single-match-event", eventId],
    queryFn: async () => {
      const byId = await skor.entities.SingleMatchEvent.filter({ id: eventId }).catch(() => []);
      if (byId[0]) return byId[0];
      const bySlug = await skor.entities.SingleMatchEvent.filter({ event_slug: eventId }).catch(() => []);
      return bySlug[0];
    },
    enabled: !!eventId,
    refetchInterval: 15000,
  });

  usePageMeta({
    title: event ? `${event.home_team_name || "Home"} vs ${event.away_team_name || "Away"} | Skôr Africa` : undefined,
    description: event
      ? `${event.home_team_name || "Home"} vs ${event.away_team_name || "Away"}${event.home_score != null ? ` — ${event.home_score}-${event.away_score}` : ""} on Skôr Africa.`
      : undefined,
    image: event?.poster_url || event?.banner_url || undefined,
    url: event ? `https://skor.africa/match/${event.event_slug || event.id}` : undefined,
  });
  useEffect(() => {
    if (!routeSlug && event?.event_slug && window.location.pathname === '/match-event') window.history.replaceState({}, '', `/match/${event.event_slug}`);
  }, [routeSlug, event?.event_slug]);


  useEffect(() => {
    if (event?.id && !event.match_id) {
      ensureUnifiedMatchForSingleEvent(event, user).then(() => {
        qc.invalidateQueries(["single-match-event", eventId]);
      }).catch(() => null);
    }
  }, [event?.id, event?.match_id, eventId, qc, user]);

  const { data: matchEvents = [] } = useQuery({
    queryKey: ["single-match-events", event?.id, event?.match_id],
    queryFn: async () => {
      const byLegacy = await skor.entities.MatchEvent.filter({ tournament_id: event.id }, "minute").catch(() => []);
      if (!event?.match_id) return byLegacy;
      const byUnified = await skor.entities.MatchEvent.filter({ match_id: event.match_id }, "minute").catch(() => []);
      const seen = new Set();
      return [...byLegacy, ...byUnified].filter(row => {
        if (!row?.id || seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      }).sort((a, b) => Number(a.minute || 0) - Number(b.minute || 0));
    },
    enabled: !!event?.id,
    refetchInterval: event?.status === "live" ? 10000 : false,
  });

  const { data: lineups = [] } = useQuery({
    queryKey: ["single-match-lineup", event?.id],
    queryFn: () => skor.entities.SingleMatchLineup.filter({ event_id: event.id }),
    enabled: !!event?.id,
    refetchInterval: event?.status === 'live' ? 10000 : 30000,
  });

  const { data: sportEngineEvent } = useQuery({
    queryKey: ['public-single-match-engine', event?.match_id],
    queryFn: async () => {
      const { data, error } = await supabase.from('sport_engine_events').select('*').eq('match_id', event.match_id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!event?.match_id,
    refetchInterval: event?.status === 'live' ? 10000 : false,
  });
  const { data: sportUnits = [] } = useQuery({
    queryKey: ['public-single-match-units', sportEngineEvent?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('sport_engine_event_units').select('*').eq('event_id', sportEngineEvent.id).order('unit_number');
      if (error) throw error;
      return data || [];
    },
    enabled: !!sportEngineEvent?.id,
    refetchInterval: event?.status === 'live' ? 10000 : false,
  });
  const { data: matchOfficials = [] } = useQuery({
    queryKey: ['public-single-match-officials', sportEngineEvent?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('sport_engine_event_officials').select('id,official_name,role_code').eq('event_id', sportEngineEvent.id);
      if (error) throw error;
      return data || [];
    },
    enabled: !!sportEngineEvent?.id,
  });

  const { data: sponsors = [] } = useQuery({
    queryKey: ["single-match-sponsors", event?.id],
    queryFn: () => getPublicSingleMatchSponsors(event.id),
    enabled: !!event?.id,
  });

  const { data: followerRecord } = useQuery({
    queryKey: ["single-match-follow", eventId, user?.id],
    queryFn: () => skor.entities.SingleMatchFollower.filter({ event_id: eventId, user_id: user.id }).then(r => r[0] || null),
    enabled: !!user && !!eventId,
  });

  const isOrganizer = user && event && (
    user.id === event.organizer_id || user.id === event.created_by || isSuperAdmin(user)
  );
  const { data: lineupAccess } = useQuery({
    queryKey: ['public-single-lineup-access', event?.id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('single_match_lineup_access', { p_event_id: event.id });
      if (error) throw error;
      return data;
    },
    enabled: !!event?.id && !!user?.id,
  });

  const isFollowing = !!followerRecord;

  const toggleFollow = async () => {
    if (!user) { skor.auth.redirectToLogin(window.location.href); return; }
    try {
      if (isFollowing) {
        await skor.entities.SingleMatchFollower.delete(followerRecord.id);
        toast.success("Unfollowed");
      } else {
        await skor.entities.SingleMatchFollower.create({
          event_id: eventId, user_id: user.id,
          user_email: user.email, user_name: user.full_name || "Fan",
          notify_kickoff: true, notify_goals: true, notify_fulltime: true,
        });
        toast.success("Following! You'll get match updates.");
      }
      qc.invalidateQueries(["single-match-follow", eventId, user?.id]);
    } catch { toast.error("Failed"); }
  };

  const shareEvent = () => {
    const url = `${window.location.origin}/match/${event?.event_slug || event?.id || eventId}`;
    const msg = `🏟️ ${event?.event_name || "Match"}\n${event?.kickoff_datetime ? new Date(event.kickoff_datetime).toLocaleDateString("en-NG") : ""}\n${event?.venue_name ? `📍 ${event.venue_name}` : ""}\n\n${url}`;
    void socialMetadata.track({entity_type:'match',entity_id:event?.id||eventId,platform:'whatsapp',canonical_path:new URL(url).pathname});
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  if (isLoading) return (
    <div style={{ minHeight: "100vh", background: S.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 32, height: 32, border: `2px solid ${S.bdr}`, borderTopColor: S.ac, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    </div>
  );

  if (!event) return (
    <div style={{ minHeight: "100vh", background: S.bg, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12 }}>
      <p style={{ fontSize: 18, color: S.w6 }}>Match event not found</p>
      <button onClick={() => navigate("/discover")} style={{ background: S.ac, color: "#0D1117", border: "none", borderRadius: 10, padding: "10px 20px", fontWeight: 700, cursor: "pointer" }}>
        Back to Discover
      </button>
    </div>
  );

  const ac = event.accent_color || S.ac;
  const titleSponsor = sponsors.find(s => s.tier === "title");

  return (
    <div className="single-match-public" style={{ "--match-accent": ac }}>

      <div className="single-match-shell">
        <nav className="single-match-nav" aria-label="Match navigation">
          <button onClick={() => navigate('/discover')} className="single-match-back"><ChevronLeft size={18} /> Discover</button>
          <a className="single-match-brand" href="/">SKOR<span>AFRICA</span></a>
          <div className="single-match-nav-actions">
            <button onClick={shareEvent} aria-label="Share match" className="single-match-icon"><Share2 size={17} /></button>
            <button onClick={toggleFollow} className="single-match-follow">{isFollowing ? <BellOff size={15} /> : <Bell size={15} />}{isFollowing ? 'Following' : 'Follow match'}</button>
          </div>
        </nav>

        <header className="single-match-hero">
          {event.banner_url && <img className="single-match-hero-image" src={event.banner_url} alt="" />}
          <div className="single-match-hero-shade" />
          <div className="single-match-hero-content">
            <div className="single-match-eyebrow"><span className="single-match-eyebrow-dot" /> SKOR MATCH CENTER <span className="single-match-eyebrow-separator">/</span> {event.sport || 'Sport'}</div>
            <div className="single-match-tags"><span>{EVENT_TYPE_LABELS[event.event_type] || 'Single Match'}</span><span className={event.status === 'live' ? 'single-match-live' : ''}>{event.status === 'completed' ? 'Full time' : event.status === 'live' ? 'Live now' : 'Upcoming'}</span></div>
            <h1>{event.event_name || `${event.home_team_name} vs ${event.away_team_name}`}</h1>
            <p className="single-match-hero-subtitle">{event.home_team_name} <span>vs</span> {event.away_team_name}</p>
            <div className="single-match-hero-meta">
              {event.kickoff_datetime && <span><Calendar size={16} /> {new Date(event.kickoff_datetime).toLocaleString('en-NG', { dateStyle: 'full', timeStyle: 'short', timeZone: event.timezone || 'Africa/Lagos' })}</span>}
              {(event.venue_name || event.venue_city) && <span><MapPin size={16} /> {[event.venue_name,event.venue_city,event.venue_state].filter(Boolean).join(', ')}</span>}
            </div>
            {titleSponsor && <p className="single-match-presented">Presented by {titleSponsor.company_name}</p>}
          </div>
        </header>

        <div className="single-match-layout">
          <main className="single-match-primary">
            <LiveScoreDisplay event={event} />
            {sportUnits.length > 0 && <div className="single-match-score-details"><span>Set results</span>{sportUnits.map(unit => <span key={unit.id}>Set {unit.unit_number}: {unit.home_score}-{unit.away_score}</span>)}</div>}
            {!isOrganizer && (lineupAccess?.home || lineupAccess?.away) && <a href={`/match/manage?id=${event.id}`} className="single-match-manage-link">Manage your team's lineup</a>}

      {/* Tabs */}
      <div className="single-match-tabs">
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            background: "none", border: "none", padding: "12px 14px", fontSize: 12,
            fontWeight: 700, letterSpacing: "0.06em", cursor: "pointer", whiteSpace: "nowrap",
            color: activeTab === tab ? ac : S.w4,
            borderBottom: `2px solid ${activeTab === tab ? ac : "transparent"}`,
            transition: "all 0.15s"
          }}>{tab}</button>
        ))}
      </div>

      {/* Tab content */}
      <div className="single-match-content">
        {activeTab === "OVERVIEW" && <OverviewTab event={event} matchEvents={matchEvents} lineups={lineups} sponsors={sponsors} isOrganizer={isOrganizer} user={user} />}
        {activeTab === "LINEUP" && <LineupTab event={event} lineups={lineups} />}
        {activeTab === "EVENTS" && <EventsTab matchEvents={matchEvents} event={event} />}
        {activeTab === "FAN ZONE" && <FanZoneTab event={event} user={user} />}
        {activeTab === "MEDIA" && (
          <div style={{ textAlign: "center", padding: "60px 20px", color: S.w4 }}>
            <Camera size={40} style={{ marginBottom: 12, opacity: 0.4 }} />
            <p style={{ fontSize: 16, fontWeight: 600 }}>Match media</p>
            {event.highlights_url && /^https?:\/\//i.test(event.highlights_url)
              ? <a href={event.highlights_url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 12, color: S.ac }}>Watch highlights</a>
              : <p style={{ fontSize: 13, marginTop: 6 }}>Highlights have not been added yet.</p>}
          </div>
        )}
      </div>
          </main>
          <aside className="single-match-aside" aria-label="Match information">
            <section className="single-match-side-card">
              <p className="single-match-side-kicker">THE FIXTURE</p>
              <h2>Match details</h2>
              <dl>
                <div><dt>Sport</dt><dd>{event.sport || 'Not specified'}</dd></div>
                <div><dt>Match type</dt><dd>{EVENT_TYPE_LABELS[event.event_type] || 'Single Match'}</dd></div>
                <div><dt>Kickoff</dt><dd>{event.kickoff_datetime ? new Date(event.kickoff_datetime).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: event.timezone || 'Africa/Lagos' }) : 'To be announced'}</dd></div>
                <div><dt>Venue</dt><dd>{[event.venue_name,event.venue_city].filter(Boolean).join(', ') || 'To be announced'}</dd></div>
                <div><dt>Lineups</dt><dd>{event.home_lineup_status === 'submitted' && event.away_lineup_status === 'submitted' ? 'Both announced' : event.home_lineup_status === 'submitted' || event.away_lineup_status === 'submitted' ? 'One team announced' : 'Pending'}</dd></div>
              </dl>
            </section>
            {matchOfficials.length > 0 && <section className="single-match-side-card"><p className="single-match-side-kicker">ON MATCHDAY</p><h2>Officials</h2>{matchOfficials.map(o => <p className="single-match-official" key={o.id}>{o.official_name}<span>{o.role_code.replaceAll('_',' ')}</span></p>)}</section>}
            {(event.livestream_link || event.ticket_link || event.highlights_url) && <section className="single-match-side-card"><p className="single-match-side-kicker">MATCH LINKS</p><h2>Follow the action</h2>{[['Watch live',event.livestream_link],['Get tickets',event.ticket_link],['Watch highlights',event.highlights_url]].filter(([,href]) => /^https?:\/\//i.test(href || '')).map(([label,href]) => <a className="single-match-external" key={label} href={href} target="_blank" rel="noopener noreferrer">{label} <span>↗</span></a>)}</section>}
            {isOrganizer && <a className="single-match-organizer-link" href={`/match/manage?id=${event.id}`}>Open organizer Match Center <span>↗</span></a>}
            <div className="single-match-powered">A permanent match record on SKOR Africa</div>
          </aside>
        </div>
      </div>
    </div>
  );
}
