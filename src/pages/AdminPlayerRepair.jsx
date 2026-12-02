import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChevronLeft
} from "lucide-react";

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", ac: "#BFFE00",
  acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)",
  green: "#4CAF50", red: "#E53935",
};

function StatBox({ label, value, icon: Icon, color }) {
  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: 16 }}>
      <Icon size={16} color={color || S.ac} style={{ marginBottom: 10 }} />
      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 32, color: "#fff", lineHeight: 1 }}>
        {value ?? "—"}
      </p>
      <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: S.w4, textTransform: "uppercase", marginTop: 4 }}>
        {label}
      </p>
    </div>
  );
}

export default function AdminPlayerRepair() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [queue, setQueue] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [busy, setBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [gamesQueue, setGamesQueue] = useState([]);
  const [gamesSelected, setGamesSelected] = useState(null);
  const [gamesSearch, setGamesSearch] = useState('');
  const [gamesCandidates, setGamesCandidates] = useState([]);
  const [gamesError, setGamesError] = useState('');
  const loadGamesQueue = async () => {
    const { data, error } = await supabase.rpc('get_games_result_identity_review_queue', { p_limit: 50 });
    if (error) throw error;
    setGamesQueue(data || []);
  };
  const loadQueue = async () => {
    const { data, error } = await supabase.rpc('get_player_identity_review_queue', { p_limit: 50 });
    if (error) throw error;
    setQueue(data || []);
  };
  useEffect(() => { if (['admin', 'super_admin'].includes(user?.role)) loadQueue().catch(error => setReviewError(error.message)); }, [user?.role]);
  useEffect(() => { if (['admin', 'super_admin'].includes(user?.role)) loadGamesQueue().catch(error => setGamesError(error.message)); }, [user?.role]);
  const findGamesCandidates = async () => {
    setGamesError('');
    const { data, error } = await supabase.rpc('search_games_athlete_candidates', { p_game_id: gamesSelected.game_id, p_query: gamesSearch.trim() });
    if (error) return setGamesError(error.message);
    setGamesCandidates(data || []);
  };
  const resolveGamesResult = async athlete => {
    setBusy(true); setGamesError('');
    try {
      const { error } = await supabase.rpc('resolve_games_result_athlete', {
        p_source_type: gamesSelected.source_type, p_source_id: gamesSelected.source_id, p_athlete_id: athlete.id,
      });
      if (error) throw error;
      setGamesSelected(null); setGamesCandidates([]);
      await loadGamesQueue();
      toast.success('Verified Games result linked to athlete.');
    } catch (error) { setGamesError(error.message); }
    finally { setBusy(false); }
  };
  const findCandidates = async () => {
    setReviewError('');
    const { data, error } = await supabase.rpc('search_player_identity_candidates', { p_query: search.trim() });
    if (error) return setReviewError(error.message);
    setCandidates(data || []);
  };
  const resolve = async profile => {
    if (!selected) return;
    setBusy(true);
    setReviewError('');
    try {
      const { error } = await supabase.rpc('resolve_player_match_record_identity', { p_record_key: selected.record_key, p_profile_id: profile.id });
      if (error) throw error;
      setSelected(null); setCandidates([]); setSearch('');
      await loadQueue();
      toast.success('Player identity linked to this match record.');
    } catch (error) { setReviewError(error.message); }
    finally { setBusy(false); }
  };



  if (!['admin', 'super_admin'].includes(user?.role)) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", background: S.bg, color: "#fff" }}>
        <p>Admin access required.</p>
      </div>
    );
  }

  return (
    <div style={{ background: S.bg, minHeight: "100vh", color: "#fff", paddingBottom: 60 }}>
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 16px" }}>

        {/* Back */}
        <button onClick={() => navigate("/admin")} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: S.w4, background: "none", border: "none", cursor: "pointer", marginBottom: 20 }}>
          <ChevronLeft size={16} /> Back to Admin
        </button>

        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.15em", color: S.ac, textTransform: "uppercase", marginBottom: 6 }}>Admin Tools</p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36, letterSpacing: 3, marginBottom: 6 }}>PLAYER REPAIR</h1>
        <p style={{ fontSize: 14, color: S.w6, marginBottom: 28 }}>
          Review unlinked match appearances one at a time. Match the player using a known profile ID or SKOR code and the original match sheet.
        </p>
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 20, marginBottom: 20 }}>
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>Identity review queue ({queue.length} shown)</h2>
          <p style={{ fontSize: 13, color: S.w4, marginBottom: 14 }}>This shows the first 50 unlinked appearances. Check the fixture and club before linking a profile. Names alone are not proof.</p>
          {reviewError && <p role="alert" style={{ color: S.red, marginBottom: 12 }}>{reviewError}</p>}
          <div style={{ maxHeight: 330, overflowY: 'auto', display: 'grid', gap: 8 }}>
            {queue.map(row => <button key={row.record_key} onClick={() => { setSelected(row); setSearch(''); setCandidates([]); }} style={{ textAlign: 'left', padding: 12, borderRadius: 10, color: '#fff', background: selected?.record_key === row.record_key ? S.acd : S.surf2, border: `1px solid ${selected?.record_key === row.record_key ? S.acb : S.bdr}` }}>
              <strong>{row.player_name}</strong> <span style={{ color: S.w4 }}>({row.evidence_source})</span><br />
              <small style={{ color: S.w4 }}>Match {row.match_id} · Team {row.team_id}</small>
            </button>)}
            {!queue.length && <p style={{ color: S.w4 }}>No unlinked appearances in this batch.</p>}
          </div>
          {selected && <div style={{ marginTop: 18, borderTop: `1px solid ${S.bdr}`, paddingTop: 16 }}>
            <p style={{ marginBottom: 10 }}>Link {selected.player_name} in match {selected.match_id}</p>
            <div style={{ display: 'flex', gap: 8 }}><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search player name or SKOR code" style={{ flex: 1, minWidth: 0, padding: 10, color: '#fff', background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 8 }} /><button disabled={search.trim().length < 3} onClick={findCandidates} style={{ background: S.ac, color: '#111', padding: '8px 14px', borderRadius: 8 }}>Search</button></div>
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>{candidates.map(profile => <div key={profile.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 10, background: S.surf2, borderRadius: 8 }}><span>{profile.full_name}<br /><small style={{ color: S.w4 }}>{profile.unique_code || profile.id} · {profile.current_team || 'Club unknown'}</small></span><button disabled={busy} onClick={() => { if (window.confirm(`Confirm ${selected.player_name} in match ${selected.match_id} is ${profile.full_name} (${profile.unique_code || profile.id})?`)) resolve(profile); }} style={{ background: S.ac, color: '#111', padding: '8px 12px', borderRadius: 8 }}>Link</button></div>)}</div>
          </div>}
        </div>

        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 20, marginBottom: 20 }}>
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>Games result identity review ({gamesQueue.length} shown)</h2>
          <p style={{ fontSize: 13, color: S.w4, marginBottom: 14 }}>Verified medals and athletics performances without an athlete ID. Confirm the source list before linking. A matching name alone is not enough.</p>
          {gamesError && <p role="alert" style={{ color: S.red, marginBottom: 12 }}>{gamesError}</p>}
          <div style={{ maxHeight: 300, overflowY: 'auto', display: 'grid', gap: 8 }}>
            {gamesQueue.map(row => <button key={`${row.source_type}-${row.source_id}`} onClick={() => { setGamesSelected(row); setGamesSearch(row.athlete_name || ''); setGamesCandidates([]); }} style={{ textAlign: 'left', padding: 12, borderRadius: 10, color: '#fff', background: S.surf2, border: `1px solid ${S.bdr}` }}>
              <strong>{row.athlete_name}</strong> · {row.source_type}<br /><small style={{ color: S.w4 }}>{row.game_name} · {row.description || 'Result'} · Institution {row.institution_id || 'unassigned'}</small>
            </button>)}
            {!gamesQueue.length && <p style={{ color: S.w4 }}>No unlinked Games results in this batch.</p>}
          </div>
          {gamesSelected && <div style={{ marginTop: 16, borderTop: `1px solid ${S.bdr}`, paddingTop: 16 }}>
            <p style={{ marginBottom: 10 }}>Find the registered athlete for {gamesSelected.athlete_name}</p>
            <div style={{ display: 'flex', gap: 8 }}><input value={gamesSearch} onChange={event => setGamesSearch(event.target.value)} placeholder="Search registered athlete" style={{ flex: 1, minWidth: 0, padding: 10, color: '#fff', background: S.surf2, border: `1px solid ${S.bdr}`, borderRadius: 8 }} /><button disabled={gamesSearch.trim().length < 3} onClick={findGamesCandidates} style={{ background: S.ac, color: '#111', padding: '8px 14px', borderRadius: 8 }}>Search</button></div>
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>{gamesCandidates.map(athlete => <div key={athlete.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: 10, background: S.surf2, borderRadius: 8 }}><span>{athlete.full_name}<br /><small style={{ color: S.w4 }}>Institution {athlete.institution_id || 'unassigned'} · Athlete {athlete.id}</small></span><button disabled={busy || (gamesSelected.institution_id && athlete.institution_id !== gamesSelected.institution_id)} onClick={() => { if (window.confirm(`Confirm the source record for ${gamesSelected.athlete_name} belongs to ${athlete.full_name}?`)) resolveGamesResult(athlete); }} style={{ background: S.ac, color: '#111', padding: '8px 12px', borderRadius: 8 }}>Link</button></div>)}</div>
          </div>}
        </div>

        {/* API keys: secrets are never stored from the browser (platform_configs is publicly readable). */}
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 20, marginBottom: 20 }}>
          <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 20, letterSpacing: 1, marginBottom: 8 }}>
            API KEYS
          </p>
          <p style={{ fontSize: 13, color: S.w6, lineHeight: 1.6 }}>
            Secret keys (Anthropic, Paystack secret, Mailtrap, Termii, WhatsApp) are stored in Supabase, not on this page:
            Project Settings &gt; Edge Functions &gt; Secrets. That keeps them out of the browser and out of public tables.
          </p>
        </div>

        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </div>
  );
}
