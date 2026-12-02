import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { updateSingleMatchBoth } from '@/lib/singleMatchBridge';

const field = { background: '#1C2128', color: '#fff', border: '1px solid #ffffff30', borderRadius: 8, padding: 10, width: '100%' };

export default function SingleMatchSportControls({ event, user }) {
  const qc = useQueryClient();
  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [official, setOfficial] = useState('');
  const [setNumber, setSetNumber] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: engine, error } = useQuery({
    queryKey: ['single-match-engine', event.id],
    queryFn: async () => {
      const { data, error: queryError } = await supabase.from('sport_engine_events').select('*').eq('match_id', event.match_id).maybeSingle();
      if (queryError) throw queryError;
      return data;
    },
    enabled: !!event.match_id,
  });
  const { data: units = [] } = useQuery({
    queryKey: ['single-match-units', engine?.id],
    queryFn: async () => {
      const { data, error: queryError } = await supabase.from('sport_engine_event_units').select('*').eq('event_id', engine.id).order('unit_number');
      if (queryError) throw queryError;
      return data || [];
    },
    enabled: !!engine?.id,
  });
  const { data: officials = [] } = useQuery({
    queryKey: ['single-match-officials', engine?.id],
    queryFn: async () => {
      const { data, error: queryError } = await supabase.from('sport_engine_event_officials').select('*').eq('event_id', engine.id);
      if (queryError) throw queryError;
      return data || [];
    },
    enabled: !!engine?.id,
  });
  const isSets = engine?.scoring_mode === 'sets';
  const submitScore = async () => {
    if (!engine?.id || home === '' || away === '') return;
    setBusy(true);
    try {
      const number = isSets ? Number(setNumber || units.length + 1) : 0;
      const h = Number(home), a = Number(away);
      if (!Number.isFinite(h) || !Number.isFinite(a) || h < 0 || a < 0) throw new Error('Enter valid scores.');
      const { data, error: saveError } = isSets
        ? await supabase.rpc('record_sport_engine_unit', { p_event_id: engine.id, p_unit_number: number, p_home_score: h, p_away_score: a, p_unit_type: 'set', p_detail: {} })
        : await supabase.rpc('stage_sport_engine_score', { p_event_id: engine.id, p_home_score: h, p_away_score: a, p_result_method: 'organizer' });
      if (saveError) throw saveError;
      const next = isSets ? { home_score: data.home_units, away_score: data.away_units, ...(data.complete ? { status: 'completed' } : {}) } : { home_score: h, away_score: a, status: 'completed' };
      await updateSingleMatchBoth(event, next, user);
      qc.invalidateQueries({ queryKey: ['single-match-engine', event.id] });
      qc.invalidateQueries({ queryKey: ['single-match-units', engine.id] });
      qc.invalidateQueries({ queryKey: ['sme-manage', event.id] });
      setHome(''); setAway('');
      setSetNumber(null);
      toast.success(isSets ? (data.complete ? 'Final set recorded. Full Time published.' : 'Set recorded.') : 'Full Time result published.');
    } catch (e) { toast.error(e.message || 'Could not save the score.'); }
    finally { setBusy(false); }
  };
  const addOfficial = async () => {
    if (!official.trim() || !engine?.id) return;
    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc('assign_sport_engine_official', { p_event_id: engine.id, p_official_name: official.trim(), p_role_code: 'chief_official', p_official_id: null, p_accreditation_code: null, p_is_chief: officials.length === 0, p_metadata: {} });
      if (saveError) throw saveError;
      setOfficial('');
      qc.invalidateQueries({ queryKey: ['single-match-officials', engine.id] });
      toast.success('Official added.');
    } catch (e) { toast.error(e.message || 'Could not add official.'); }
    finally { setBusy(false); }
  };
  if (error) return <p role="alert">Sport engine could not load: {error.message}</p>;
  if (!engine) return <p>Match Center is connecting to the {event.sport} engine.</p>;
  return <div style={{ display: 'grid', gap: 16 }}>
    <section style={{ background: '#161B22', padding: 16, borderRadius: 12 }}>
      <h3>{event.sport} Match Center</h3>
      <p style={{ color: '#ffffff99' }}>{isSets ? `Sets: ${engine.home_score}–${engine.away_score} · best of ${engine.best_of}` : `Score: ${engine.home_score}–${engine.away_score}`}</p>
      {units.map(u => <p key={u.id} style={{ color: '#ffffffaa' }}>Set {u.unit_number}: {u.home_score}–{u.away_score}</p>)}
      {isSets && <label style={{ display: 'block', marginTop: 12 }}>Set number
        <select style={field} value={setNumber || units.length + 1} onChange={e => { setSetNumber(Number(e.target.value)); const unit = units.find(u => u.unit_number === Number(e.target.value)); setHome(unit ? String(unit.home_score) : ''); setAway(unit ? String(unit.away_score) : ''); }}>
          {Array.from({ length: Math.max(Number(engine.best_of) || 5, units.length + 1) }, (_, i) => i + 1).map(number => <option key={number} value={number}>Set {number}{units.some(u => u.unit_number === number) ? ' (edit)' : ''}</option>)}
        </select>
      </label>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
        <label>{event.home_team_name}<input style={field} type="number" min="0" value={home} onChange={e => setHome(e.target.value)} /></label>
        <label>{event.away_team_name}<input style={field} type="number" min="0" value={away} onChange={e => setAway(e.target.value)} /></label>
      </div>
      <button onClick={submitScore} disabled={busy || home === '' || away === ''} style={{ ...field, background: '#BFFE00', color: '#101612', marginTop: 12, cursor: 'pointer' }}>{busy ? 'Saving...' : isSets ? 'Save set result' : 'Set result and publish Full Time'}</button>
      {isSets && <p style={{ color: '#ffffff99', fontSize: 12, marginTop: 10 }}>The required number of winning sets publishes Full Time automatically. Select a recorded set to correct its score.</p>}
    </section>
    <section style={{ background: '#161B22', padding: 16, borderRadius: 12 }}>
      <h3>Officials</h3>
      {officials.map(o => <p key={o.id}>{o.official_name} ({o.role_code})</p>)}
      <input style={{ ...field, marginTop: 10 }} placeholder="Official name" value={official} onChange={e => setOfficial(e.target.value)} />
      <button onClick={addOfficial} disabled={busy || !official.trim()} style={{ ...field, marginTop: 10, cursor: 'pointer' }}>Add official</button>
    </section>
  </div>;
}
