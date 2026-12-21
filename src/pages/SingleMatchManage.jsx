import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { ChevronLeft, Plus, Trophy } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { recordLiveMatchEvent, syncCompletedMatch } from "@/lib/liveSyncEngine";
import { deleteEvent as deleteMatchEventById } from "@/services/data/eventService";
import { buildMainMatchEventFromSingle, createUnifiedLineupFromSingle, ensureUnifiedMatchForSingleEvent, updateSingleMatchBoth } from "@/lib/singleMatchBridge";
import SingleMatchSportControls from "@/components/singlematch/SingleMatchSportControls";
import { isSuperAdmin } from "@/lib/permissionEngine";

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.15)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w3: "rgba(255,255,255,0.3)",
  red: "#E53935",
};

const MANAGE_TABS = ["SCORE", "LINEUP", "SETTINGS"];

const EVENT_TYPES_EVENTS = [
  { id: "goal", label: "Goal", emoji: "⚽" },
  { id: "penalty_goal", label: "Penalty Goal", emoji: "⚽🎯" },
  { id: "own_goal", label: "Own Goal", emoji: "⚽🔴" },
  { id: "assist", label: "Assist", emoji: "🅰️" },
  { id: "yellow_card", label: "Yellow Card", emoji: "🟨" },
  { id: "red_card", label: "Red Card", emoji: "🟥" },
  { id: "sub_on", label: "Sub On", emoji: "🔄✅" },
  { id: "sub_off", label: "Sub Off", emoji: "🔄❌" },
  { id: "injury", label: "Injury", emoji: "🩹" },
];

export default function SingleMatchManage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = new URLSearchParams(window.location.search);
  const eventId = params.get("id");
  const [activeTab, setActiveTab] = useState(params.get('created') ? 'LINEUP' : 'SCORE');
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [eventForm, setEventForm] = useState({ event_type: "goal", player_name: "", player_id: "", team_side: "home", minute: "", related_player_name: "", related_player_id: "" });
  const [newPlayer, setNewPlayer] = useState({ player_name: "", player_id: "", photo_url: "", jersey_number: "", position: "Forward", team_side: "home", is_starter: true });
  const [saving, setSaving] = useState(false);
  const [reportText, setReportText] = useState("");
  const [motmName, setMotmName] = useState("");

  const { data: event } = useQuery({
    queryKey: ["sme-manage", eventId],
    queryFn: () => skor.entities.SingleMatchEvent.filter({ id: eventId }).then(r => r[0]),
    enabled: !!eventId,
    refetchInterval: 10000,
  });
  const { data: lineupAccess } = useQuery({
    queryKey: ['single-match-lineup-access', eventId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('single_match_lineup_access', { p_event_id: eventId });
      if (error) throw error;
      return data;
    },
    enabled: !!eventId && !!user?.id,
  });

  React.useEffect(() => {
    if (event?.id && !event.match_id) {
      ensureUnifiedMatchForSingleEvent(event, user).then(() => {
        qc.invalidateQueries(["sme-manage", eventId]);
      }).catch(() => null);
    }
  }, [event?.id, event?.match_id, eventId, qc, user]);

  const { data: matchEvents = [] } = useQuery({
    queryKey: ["sme-events", eventId],
    queryFn: () => skor.entities.MatchEvent.filter({ tournament_id: eventId }, "minute"),
    enabled: !!eventId,
  });

  const { data: lineups = [] } = useQuery({
    queryKey: ["sme-lineup", eventId],
    queryFn: () => skor.entities.SingleMatchLineup.filter({ event_id: eventId }),
    enabled: !!eventId,
  });

  const selectedClubId = newPlayer.team_side === "home" ? (event?.home_club_id || event?.home_team_id) : (event?.away_club_id || event?.away_team_id);
  const { data: clubRoster = [] } = useQuery({
    queryKey: ["single-match-club-roster", selectedClubId],
    queryFn: () => skor.entities.Player.filter({ club_id: selectedClubId }, "full_name", 200),
    enabled: !!selectedClubId,
    staleTime: 30000,
  });
  const eventSideLineup = lineups.filter(p => p.team_side === eventForm.team_side);

  // Same owner rule as the database: creator, organiser account, organiser email, or admin.
  const isOrganizer = !!(user && event && (user.id === event.organizer_id || user.id === event.created_by || isSuperAdmin(user)
    || (user.email && event.organizer_email && user.email.toLowerCase() === event.organizer_email.toLowerCase()) || lineupAccess?.organizer));
  const canManageLineup = !!(lineupAccess?.home || lineupAccess?.away || isOrganizer);
  React.useEffect(() => { if (canManageLineup && !isOrganizer) setActiveTab('LINEUP'); }, [canManageLineup, isOrganizer]);
  React.useEffect(() => {
    if (lineupAccess?.away && !lineupAccess?.home) setNewPlayer(p => ({ ...p, team_side: 'away' }));
  }, [lineupAccess?.away, lineupAccess?.home]);
  const submitLineup = async (side, status) => {
    try {
      const { error } = await supabase.rpc('submit_single_match_lineup', { p_event_id: eventId, p_side: side, p_status: status });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['sme-manage', eventId] });
      toast.success(status === 'submitted' ? 'Lineup submitted and visible on the public page.' : 'Lineup returned to draft.');
    } catch (error) { toast.error(error.message || 'Could not update lineup.'); }
  };

  const ac = event?.accent_color || S.ac;

  // Status change
  const updateStatus = async (status) => {
    try {
      await updateSingleMatchBoth(event, { status }, user);
      qc.invalidateQueries(["sme-manage", eventId]);
      toast.success(status === "live" ? "Match is now LIVE!" : `Status updated to ${status}`);
      if (status === "live") {
        skor.functions.invoke("notifyFollowers", {
          tournament_id: eventId,
          type: "live",
          match_name: event?.event_name,
        }).catch(() => null);
      }
    } catch (e) { toast.error(e.message); }
  };

  // Add match event
  const addEventMutation = useMutation({
    mutationFn: async () => {
      const linked = await ensureUnifiedMatchForSingleEvent(event, user);
      const payload = buildMainMatchEventFromSingle({ ...event, match_id: linked?.id || event?.match_id }, eventForm);
      return recordLiveMatchEvent(payload, {
        match_id: payload.match_id,
        tournament_id: payload.tournament_id,
        placement: "live_match",
        page_path: `/match-event?id=${eventId}`,
      });
    },
    onSuccess: async () => {
      // Update score if goal
      // Read the latest score first, so two devices (or an old page) don't overwrite each other's goals.
      const fresh = await skor.entities.SingleMatchEvent.get(eventId).catch(() => null);
      if (fresh) Object.assign(event, { home_score: fresh.home_score, away_score: fresh.away_score });
      if (["goal", "penalty_goal"].includes(eventForm.event_type)) {
        const isHome = eventForm.team_side === "home";
        const updates = isHome
          ? { home_score: (event.home_score || 0) + 1 }
          : { away_score: (event.away_score || 0) + 1 };
        await updateSingleMatchBoth(event, updates, user);
        // Notify followers of goal
        skor.functions.invoke("notifyFollowers", {
          tournament_id: eventId,
          type: "goal",
          match_name: event?.event_name,
          home_score: isHome ? (event.home_score || 0) + 1 : event.home_score || 0,
          away_score: isHome ? event.away_score || 0 : (event.away_score || 0) + 1,
        }).catch(() => null);
      }
      if (eventForm.event_type === "own_goal") {
        const isHome = eventForm.team_side === "home";
        const updates = isHome
          ? { away_score: (event.away_score || 0) + 1 }
          : { home_score: (event.home_score || 0) + 1 };
        await updateSingleMatchBoth(event, updates, user);
      }
      qc.invalidateQueries(["sme-manage", eventId]);
      qc.invalidateQueries(["sme-events", eventId]);
      setEventForm({ event_type: "goal", player_name: "", player_id: "", team_side: "home", minute: "", related_player_name: "", related_player_id: "" });
      setShowAddEvent(false);
      toast.success("Event recorded!");
    },
    onError: (e) => toast.error(e.message),
  });

  // Delete event
  const deleteEvent = async (ev) => {
    if (!confirm(`Delete: ${ev.event_type} by ${ev.player_name}?`)) return;
    try {
      await deleteMatchEventById(ev.id);
      qc.invalidateQueries(["sme-manage", eventId]);
      qc.invalidateQueries(["sme-events", eventId]);
      toast.success("Event deleted");
    } catch (e) { toast.error(e.message); }
  };

  // Add player to lineup
  const addPlayerMutation = useMutation({
    mutationFn: () => createUnifiedLineupFromSingle(event, newPlayer),
    onSuccess: () => {
      qc.invalidateQueries(["sme-lineup", eventId]);
      setNewPlayer(p => ({ player_name: "", player_id: "", photo_url: "", jersey_number: "", position: "Forward", team_side: p.team_side, is_starter: true }));
      toast.success("Player added to lineup!");
    },
    onError: (e) => toast.error(e.message),
  });

  // Save post-match report and MOTM
  const saveReport = async () => {
    setSaving(true);
    try {
      await updateSingleMatchBoth(event, {
        post_match_report: reportText || null,
        man_of_match_name: motmName || null,
        status: "completed",
        match_period: "Full Time",
      }, user);
      await syncCompletedMatch({
        id: eventId,
        status: "completed",
        home_score: event?.home_score || 0,
        away_score: event?.away_score || 0,
      });
      // Notify followers of fulltime
      skor.functions.invoke("notifyFollowers", {
        tournament_id: eventId,
        type: "fulltime",
        match_name: event?.event_name,
        home_score: event.home_score || 0,
        away_score: event.away_score || 0,
      }).catch(() => null);
      qc.invalidateQueries(["sme-manage", eventId]);
      toast.success("Match completed and published!");
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  };

  const inputStyle = {
    width: "100%", background: S.surf2, border: `1px solid ${S.bdr}`,
    borderRadius: 10, padding: "11px 13px", fontSize: 14, color: "#fff",
    fontFamily: "DM Sans, sans-serif", outline: "none",
  };
  const labelStyle = { fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: S.w3, marginBottom: 6, display: "block" };

  if (!isOrganizer && !canManageLineup && event && lineupAccess) {
    navigate(`/match-event?id=${eventId}`);
    return null;
  }

  return (
    <div style={{ minHeight: "100vh", background: S.bg, color: "#fff", paddingBottom: 100 }}>
      {/* Header */}
      <div style={{ position: "sticky", top: 0, zIndex: 50, background: "rgba(13,17,23,0.97)", backdropFilter: "blur(20px)", borderBottom: `1px solid ${S.bdr}`, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 }}>
        <button onClick={() => navigate(`/match-event?id=${eventId}`)} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 10, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <ChevronLeft size={18} color="#fff" />
        </button>
        <div style={{ flex: 1 }}>
          <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 2 }}>MANAGE MATCH</p>
          <p style={{ fontSize: 11, color: S.w6 }}>{event?.event_name}</p>
        </div>
        {/* Status pill */}
        <div style={{
          padding: "4px 12px", borderRadius: 999, fontSize: 11, fontWeight: 800,
          background: event?.status === "live" ? "rgba(229,57,53,0.15)" : S.acd,
          border: `1px solid ${event?.status === "live" ? "rgba(229,57,53,0.3)" : S.acb}`,
          color: event?.status === "live" ? S.red : ac,
          letterSpacing: "0.08em", textTransform: "uppercase"
        }}>
          {event?.status || "upcoming"}
        </div>
      </div>

      {params.get('created') && event && <div style={{ margin: '16px', padding: 18, border: `1px solid ${S.acb}`, background: S.acd, borderRadius: 14 }}>
        <p style={{ fontWeight: 700, fontSize: 17 }}>Match published</p>
        <p style={{ color: S.w6, fontSize: 13, margin: '6px 0 12px' }}>Add and submit both lineups here. Your public match link is ready to share.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button onClick={() => setActiveTab('LINEUP')} style={{ background: S.ac, border: 0, borderRadius: 8, padding: '9px 12px', cursor: 'pointer' }}>Manage lineups</button>
          <button onClick={() => navigate(`/match/${event.event_slug || event.id}`)} style={{ background: S.surf, color: '#fff', border: `1px solid ${S.bdr}`, borderRadius: 8, padding: '9px 12px', cursor: 'pointer' }}>View public page</button>
          <button onClick={async () => { await navigator.clipboard.writeText(`${window.location.origin}/match/${event.event_slug || event.id}`); toast.success('Match link copied.'); }} style={{ background: S.surf, color: '#fff', border: `1px solid ${S.bdr}`, borderRadius: 8, padding: '9px 12px', cursor: 'pointer' }}>Copy link</button>
        </div>
      </div>}

      {/* Status controls */}
      {isOrganizer && <div style={{ padding: "12px 16px", display: "flex", gap: 8, flexWrap: "wrap" }}>
        {event?.status !== "live" && event?.status !== "completed" && (
          <button onClick={() => updateStatus("live")} style={{ background: S.red, color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            🔴 Start Match
          </button>
        )}
        {event?.status === "live" && (
          <button onClick={() => updateStatus("upcoming")} style={{ background: S.surf, border: `1px solid ${S.bdr}`, color: S.w6, borderRadius: 10, padding: "10px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            ⏸ Pause
          </button>
        )}
        <button onClick={() => event?.match_id && navigate(`/matches/${event.match_id}`)} disabled={!event?.match_id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, color: "#fff", borderRadius: 10, padding: "10px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          📺 Full Match Center
        </button>
      </div>}

      {/* Live scoreboard */}
      {isOrganizer && event?.sport?.toLowerCase() === 'football' && <div style={{ margin: "0 16px 16px", background: S.surf, border: `1px solid ${S.bdr2}`, borderRadius: 16, padding: 20, textAlign: "center" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 12, alignItems: "center" }}>
          <div>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 15, letterSpacing: 1, marginBottom: 4 }}>{event?.home_team_name}</p>
            <button onClick={async () => { await updateSingleMatchBoth(event, { home_score: (event.home_score || 0) + 1 }, user); qc.invalidateQueries(["sme-manage", eventId]); }} style={{ background: S.acd, border: `1px solid ${S.acb}`, color: ac, borderRadius: 8, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", marginBottom: 4 }}>
              +1 Goal
            </button>
          </div>
          <div>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 56, color: "#fff", lineHeight: 1 }}>
              {event?.home_score ?? 0} : {event?.away_score ?? 0}
            </p>
            <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 6 }}>
              <button onClick={async () => { await updateSingleMatchBoth(event, { home_score: Math.max(0, (event.home_score || 0) - 1) }, user); qc.invalidateQueries(["sme-manage", eventId]); }} style={{ background: "rgba(255,68,68,0.1)", border: "1px solid rgba(255,68,68,0.2)", color: S.red, borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>
                −H
              </button>
              <button onClick={async () => { await updateSingleMatchBoth(event, { away_score: Math.max(0, (event.away_score || 0) - 1) }, user); qc.invalidateQueries(["sme-manage", eventId]); }} style={{ background: "rgba(255,68,68,0.1)", border: "1px solid rgba(255,68,68,0.2)", color: S.red, borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>
                −A
              </button>
            </div>
          </div>
          <div>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 15, letterSpacing: 1, marginBottom: 4 }}>{event?.away_team_name}</p>
            <button onClick={async () => { await updateSingleMatchBoth(event, { away_score: (event.away_score || 0) + 1 }, user); qc.invalidateQueries(["sme-manage", eventId]); }} style={{ background: S.acd, border: `1px solid ${S.acb}`, color: ac, borderRadius: 8, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", marginBottom: 4 }}>
              +1 Goal
            </button>
          </div>
        </div>
      </div>}

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: `1px solid ${S.bdr}`, margin: "0 16px" }}>
        {(isOrganizer ? MANAGE_TABS : ['LINEUP']).map(t => (
          <button key={t} onClick={() => setActiveTab(t)} style={{
            flex: 1, background: "none", border: "none", padding: "11px 8px", fontSize: 12,
            fontWeight: 800, letterSpacing: "0.06em", cursor: "pointer",
            color: activeTab === t ? ac : S.w4,
            borderBottom: `2px solid ${activeTab === t ? ac : "transparent"}`
          }}>{t}</button>
        ))}
      </div>

      <div style={{ padding: "16px" }}>

        {/* SCORE tab — event recording */}
        {isOrganizer && activeTab === "SCORE" && event?.sport?.toLowerCase() !== 'football' && event && <SingleMatchSportControls event={event} user={user} />}
        {isOrganizer && activeTab === "SCORE" && event?.sport?.toLowerCase() === 'football' && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

            {/* Add event button */}
            <button onClick={() => setShowAddEvent(v => !v)} style={{
              background: ac, color: "#0D1117", border: "none", borderRadius: 12,
              padding: "12px 16px", fontFamily: "Bebas Neue, sans-serif", fontSize: 17,
              letterSpacing: 1, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6
            }}>
              <Plus size={18} /> RECORD MATCH EVENT
            </button>

            {/* Add event form */}
            {showAddEvent && (
              <div style={{ background: S.surf, border: `1px solid ${S.bdr2}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <label style={labelStyle}>Event Type</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
                  {EVENT_TYPES_EVENTS.map(et => (
                    <button key={et.id} onClick={() => setEventForm(f => ({ ...f, event_type: et.id }))} style={{
                      background: eventForm.event_type === et.id ? S.acd : S.surf2,
                      border: `1px solid ${eventForm.event_type === et.id ? S.acb : S.bdr}`,
                      borderRadius: 8, padding: "8px 6px", fontSize: 10, fontWeight: 700,
                      color: eventForm.event_type === et.id ? ac : S.w6, cursor: "pointer", textAlign: "center"
                    }}>
                      <div style={{ fontSize: 18, marginBottom: 3 }}>{et.emoji}</div>
                      {et.label}
                    </button>
                  ))}
                </div>

                {/* Team side */}
                <div>
                  <label style={labelStyle}>Team</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {["home", "away"].map(side => (
                      <button key={side} onClick={() => setEventForm(f => ({ ...f, team_side: side }))} style={{
                        background: eventForm.team_side === side ? S.acd : S.surf2,
                        border: `1px solid ${eventForm.team_side === side ? S.acb : S.bdr}`,
                        borderRadius: 10, padding: "10px", fontSize: 13, fontWeight: 700,
                        color: eventForm.team_side === side ? ac : S.w6, cursor: "pointer"
                      }}>
                        {side === "home" ? event?.home_team_name : event?.away_team_name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={labelStyle}>Player Name</label>
                  {eventSideLineup.length ? <select value={eventForm.player_id || eventForm.player_name} onChange={e => { const p = eventSideLineup.find(x => (x.player_id || x.player_name) === e.target.value); setEventForm(f => ({...f, player_id:p?.player_id || "", player_name:p?.player_name || ""})); }} style={{...inputStyle,appearance:"none"}}>
                    <option value="">Select lineup player</option>{eventSideLineup.map(p => <option key={p.id} value={p.player_id || p.player_name}>{p.jersey_number ? `#${p.jersey_number} ` : ""}{p.player_name}</option>)}
                  </select> : <input value={eventForm.player_name} onChange={e => setEventForm(f => ({ ...f, player_name: e.target.value, player_id:"" }))} placeholder="Player name" style={inputStyle} />}
                </div>

                {["assist", "sub_on", "sub_off"].includes(eventForm.event_type) && (
                  <div>
                    <label style={labelStyle}>{eventForm.event_type === "assist" ? "Assisted by" : "Related Player"}</label>
                    <input value={eventForm.related_player_name} onChange={e => setEventForm(f => ({ ...f, related_player_name: e.target.value }))}
                      placeholder="Player name" style={inputStyle} />
                  </div>
                )}

                <div>
                  <label style={labelStyle}>Minute</label>
                  <input type="number" min={1} max={120} value={eventForm.minute}
                    onChange={e => setEventForm(f => ({ ...f, minute: e.target.value }))}
                    placeholder="e.g. 67" style={inputStyle} />
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setShowAddEvent(false)} style={{ flex: 1, background: S.surf2, border: `1px solid ${S.bdr}`, color: S.w6, borderRadius: 10, padding: "11px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
                  <button onClick={() => addEventMutation.mutate()} disabled={!eventForm.player_name || !eventForm.minute || addEventMutation.isPending} style={{ flex: 2, background: ac, color: "#0D1117", border: "none", borderRadius: 10, padding: "11px", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: addEventMutation.isPending ? 0.6 : 1 }}>
                    {addEventMutation.isPending ? "Saving..." : "Save Event"}
                  </button>
                </div>
              </div>
            )}

            {/* Events timeline */}
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", color: S.w4, textTransform: "uppercase", marginTop: 8 }}>Match Timeline</p>
            {matchEvents.length === 0 ? (
              <p style={{ textAlign: "center", color: S.w4, fontSize: 13, padding: "20px 0" }}>No events recorded yet</p>
            ) : (
              [...matchEvents].sort((a, b) => (a.minute || 0) - (b.minute || 0)).map((ev, i) => (
                <div key={i} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 10, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 16, color: S.w4, width: 30 }}>{ev.minute}'</span>
                  <span style={{ flex: 1, fontSize: 13, color: "#fff" }}>
                    {ev.player_name} — <span style={{ textTransform: "capitalize", color: S.w6 }}>{ev.event_type.replace(/_/g, " ")}</span>
                    {ev.team_side && <span style={{ color: S.w4 }}> ({ev.team_side === "home" ? event?.home_team_name : event?.away_team_name})</span>}
                  </span>
                  <button onClick={() => deleteEvent(ev)} style={{ background: "rgba(229,57,53,0.1)", border: "1px solid rgba(229,57,53,0.2)", color: S.red, borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>
                    Delete
                  </button>
                </div>
              ))
            )}

            {/* End match */}
            {event?.status !== "completed" && (
              <div style={{ marginTop: 16, background: "rgba(255,215,0,0.06)", border: "1px solid rgba(255,215,0,0.2)", borderRadius: 14, padding: 16 }}>
                <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", color: S.ac, marginBottom: 12, textTransform: "uppercase" }}>End Match</p>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Man of the Match</label>
                  <input value={motmName} onChange={e => setMotmName(e.target.value)} placeholder="Player name" style={inputStyle} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Post-Match Report (Optional)</label>
                  <textarea value={reportText} onChange={e => setReportText(e.target.value)}
                    placeholder="Write your match report..." rows={3} style={{ ...inputStyle, resize: "vertical" }} />
                </div>
                <button onClick={saveReport} disabled={saving} style={{
                  width: "100%", background: S.ac, color: "#0D1117", border: "none", borderRadius: 10,
                  padding: "12px", fontFamily: "Bebas Neue, sans-serif", fontSize: 17, letterSpacing: 1,
                  cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.6 : 1,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8
                }}>
                  <Trophy size={18} /> {saving ? "SAVING..." : "DECLARE FULL TIME"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* LINEUP tab */}
        {activeTab === "LINEUP" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Add player form */}
            <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 16 }}>
              <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", color: ac, marginBottom: 14, textTransform: "uppercase" }}>Add Player to Lineup</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {["home", "away"].map(side => (
                    <button key={side} disabled={!lineupAccess?.[side] && !isOrganizer} onClick={() => setNewPlayer(p => ({ ...p, team_side: side }))} style={{
                      background: newPlayer.team_side === side ? S.acd : S.surf2,
                      border: `1px solid ${newPlayer.team_side === side ? S.acb : S.bdr}`,
                      borderRadius: 8, padding: "9px", fontSize: 12, fontWeight: 700,
                      color: newPlayer.team_side === side ? ac : S.w6, cursor: "pointer"
                    }}>
                      {side === "home" ? event?.home_team_name : event?.away_team_name}
                    </button>
                  ))}
                </div>
                {selectedClubId && clubRoster.length > 0 && <select value={newPlayer.player_id} onChange={e => { const player = clubRoster.find(x => x.id === e.target.value); setNewPlayer(p => ({...p, player_id:player?.id || "", player_name:player?.full_name || "", photo_url:player?.photo_url || "", position:player?.position || p.position})); }} style={{...inputStyle,appearance:"none"}}>
                  <option value="">Select registered club player</option>{clubRoster.map(p => <option key={p.id} value={p.id}>{p.full_name}{p.position ? ` · ${p.position}` : ""}</option>)}
                </select>}
                <input value={newPlayer.player_name} onChange={e => setNewPlayer(p => ({ ...p, player_name: e.target.value, player_id:"" }))}
                  placeholder={selectedClubId ? "Or enter an external/unregistered player" : "Player name *"} style={inputStyle} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input type="number" value={newPlayer.jersey_number} onChange={e => setNewPlayer(p => ({ ...p, jersey_number: e.target.value }))}
                    placeholder="Jersey #" style={inputStyle} />
                  <select value={newPlayer.position} onChange={e => setNewPlayer(p => ({ ...p, position: e.target.value }))} style={{ ...inputStyle, appearance: "none" }}>
                    {(event?.sport?.toLowerCase() === 'volleyball' ? ["Setter", "Outside Hitter", "Opposite", "Middle Blocker", "Libero", "Substitute"] : event?.sport?.toLowerCase() === 'basketball' ? ["Guard", "Forward", "Center", "Substitute"] : ["Goalkeeper", "Defender", "Midfielder", "Forward", "Substitute"]).map(pos => <option key={pos}>{pos}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button onClick={() => setNewPlayer(p => ({ ...p, is_starter: !p.is_starter }))} style={{
                    width: 40, height: 24, borderRadius: 999, border: "none",
                    background: newPlayer.is_starter ? ac : S.surf2, cursor: "pointer", position: "relative"
                  }}>
                    <div style={{ width: 16, height: 16, borderRadius: "50%", background: newPlayer.is_starter ? "#0D1117" : S.w4, position: "absolute", top: 4, left: newPlayer.is_starter ? 20 : 4, transition: "all 0.2s" }} />
                  </button>
                  <span style={{ fontSize: 13, color: S.w6 }}>{event?.sport?.toLowerCase() === 'football' ? 'Starting XI' : event?.sport?.toLowerCase() === 'volleyball' ? 'Starting six' : 'Starting lineup'}</span>
                </div>
                {event?.[`${newPlayer.team_side}_lineup_status`] === 'submitted' && <p style={{ color: S.w6, fontSize: 12 }}>Reopen this lineup before making changes.</p>}
                <button onClick={() => addPlayerMutation.mutate()} disabled={!newPlayer.player_name || addPlayerMutation.isPending || event?.[`${newPlayer.team_side}_lineup_status`] === 'submitted' || (!lineupAccess?.[newPlayer.team_side] && !isOrganizer)} style={{
                  background: ac, color: "#0D1117", border: "none", borderRadius: 10,
                  padding: "11px", fontSize: 14, fontWeight: 700, cursor: "pointer"
                }}>
                  {addPlayerMutation.isPending ? "Adding..." : "Add to Lineup"}
                </button>
              </div>
            </div>

            {/* Current lineup */}
            {["home", "away"].map(side => {
              const players = lineups.filter(p => p.team_side === side);
              return (
                <div key={side} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 14 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: "#fff", marginBottom: 10 }}>
                    {side === "home" ? event?.home_team_name : event?.away_team_name} ({players.length}) · {event?.[`${side}_lineup_status`] || 'draft'}
                  </p>
                  {(lineupAccess?.[side] || isOrganizer) && <button onClick={() => submitLineup(side, event?.[`${side}_lineup_status`] === 'submitted' ? 'draft' : 'submitted')}
                    style={{ background: S.ac, border: 0, borderRadius: 8, color: '#111', padding: '8px 12px', marginBottom: 8, cursor: 'pointer' }}>
                    {event?.[`${side}_lineup_status`] === 'submitted' ? 'Reopen lineup' : 'Submit lineup'}
                  </button>}
                  {players.map((p, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${S.bdr}` }}>
                      <span style={{ fontSize: 11, color: S.w4, width: 22 }}>{p.jersey_number}</span>
                      <span style={{ flex: 1, fontSize: 13, color: p.is_starter ? "#fff" : S.w6 }}>{p.player_name}</span>
                      <span style={{ fontSize: 10, color: S.w4 }}>{p.position}</span>
                      {(lineupAccess?.[side] || isOrganizer) && event?.[`${side}_lineup_status`] !== 'submitted' && <button onClick={async () => { await skor.entities.SingleMatchLineup.delete(p.id); qc.invalidateQueries(["sme-lineup", eventId]); }}
                        style={{ background: "none", border: "none", color: S.red, cursor: "pointer", fontSize: 16, padding: "0 4px" }}>×</button>
                      }
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {/* SETTINGS tab */}
        {activeTab === "SETTINGS" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <a href={`/match/create?edit=${eventId}`} style={{
              background: S.surf, border: `1px solid ${S.bdr}`, color: "#fff", borderRadius: 12,
              padding: "14px 16px", textDecoration: "none", display: "block", fontWeight: 600, fontSize: 14
            }}>✏️ Edit Event Details</a>
            <a href={`/match/${event?.event_slug || eventId}`} style={{
              background: S.acd, border: `1px solid ${S.acb}`, color: ac, borderRadius: 12,
              padding: "14px 16px", textDecoration: "none", display: "block", fontWeight: 600, fontSize: 14
            }}>👁️ View Public Page</a>
            {event?.status !== "completed" && (
              <button onClick={() => updateStatus("cancelled")} style={{
                background: "rgba(229,57,53,0.08)", border: "1px solid rgba(229,57,53,0.25)", color: S.red,
                borderRadius: 12, padding: "14px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", textAlign: "left"
              }}>❌ Cancel Event</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
