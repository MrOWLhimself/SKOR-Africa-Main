import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { getGatig, downloadBlob } from '@/lib/gatig';
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import { ArrowLeft, Download, Medal, Trophy, Layers3, Sparkles } from 'lucide-react';

export default function GatigGraphicsCenter() {
  const nav = useNavigate();
  const [game, setGame] = useState(null);
  const [events, setEvents] = useState([]);
  const [medals, setMedals] = useState([]);
  const [sponsors, setSponsors] = useState([]);
  const [type, setType] = useState('result');
  const [eventId, setEventId] = useState('');
  const [notice, setNotice] = useState('');
  const ref = useRef(null);

  useEffect(() => { void load(); }, []);

  async function load() {
    const g = await getGatig();
    setGame(g);
    const [{ data: e }, { data: m }, { data: s }] = await Promise.all([
      supabase.from('game_events').select('*,game_sports(name)').eq('game_id', g.id).order('event_date', { ascending: false }).order('start_time', { ascending: false }).limit(150),
      supabase.rpc('get_game_medal_table', { p_game_id: g.id }),
      supabase.from('game_sponsors').select('*').eq('game_id', g.id).eq('is_active', true).order('display_order'),
    ]);
    setEvents(e || []);
    setMedals(m || []);
    setSponsors(s || []);
    if (e?.[0]) setEventId(e[0].id);
  }

  const ev = events.find(x => x.id === eventId);
  const today = new Date().toISOString().slice(0, 10);
  const todayEvents = events.filter(e => e.event_date === today).slice(0, 8);
  const sponsor = sponsors[0];

  async function exportCurrent(label = type) {
    if (!ref.current) return;
    const canvas = await html2canvas(ref.current, { scale: 2, backgroundColor: '#07100b' });
    await new Promise(resolve => {
      canvas.toBlob(async blob => {
        if (blob) downloadBlob(`GATIG-${label}-${Date.now()}.png`, blob, 'image/png');
        if (game) {
          await supabase.from('game_graphic_exports').insert({
            game_id: game.id,
            event_id: ['medal_table', 'daily_schedule'].includes(type) ? null : eventId || null,
            graphic_type: label,
            format: 'png',
            template_key: 'gatig-dark',
            metadata: { sponsor: sponsor?.company_name || null },
          });
        }
        resolve();
      }, 'image/png');
    });
  }

  async function download() {
    await exportCurrent();
    setNotice('Graphic generated.');
  }

  async function dailyPack() {
    setNotice('Generating social pack…');
    const originalType = type;
    const originalEvent = eventId;

    for (const nextType of ['daily_schedule', 'medal_table']) {
      setType(nextType);
      await new Promise(r => setTimeout(r, 180));
      await exportCurrent(nextType);
    }

    const latestResult = events.find(e => ['completed', 'ended'].includes(String(e.status).toLowerCase()));
    if (latestResult) {
      setEventId(latestResult.id);
      setType('result');
      await new Promise(r => setTimeout(r, 180));
      await exportCurrent('latest-result');
    }

    setType(originalType);
    setEventId(originalEvent);
    setNotice('Daily social pack downloaded.');
  }

  return (
    <div className="min-h-screen bg-[#080d0a] text-white">
      <div className="max-w-6xl mx-auto px-4 py-7 space-y-6">
        <button onClick={() => nav('/gatig-command')} className="text-sm text-white/45 inline-flex gap-2 items-center">
          <ArrowLeft size={15} /> Command Centre
        </button>

        <div>
          <p className="text-[#BFFE00] text-[11px] font-black tracking-[.18em]">GATIG SOCIAL DESK</p>
          <h1 className="text-4xl font-black mt-2">Games Graphics Automation</h1>
          <p className="text-white/40 mt-2">Generate live-data graphics for results, fixtures, daily schedules and the medal race.</p>
        </div>

        {notice && <p className="text-sm text-[#BFFE00]">{notice}</p>}

        <div className="grid lg:grid-cols-[.32fr_.68fr] gap-5">
          <section className="rounded-2xl border border-white/10 bg-white/[.025] p-5 space-y-3">
            <label className="text-xs text-white/40">Graphic type</label>
            <select value={type} onChange={e => setType(e.target.value)} className="input">
              <option value="result">Result</option>
              <option value="fixture">Fixture</option>
              <option value="medal_table">Medal Table</option>
              <option value="daily_schedule">Daily Schedule</option>
              <option value="champion">Champion</option>
            </select>

            {!['medal_table', 'daily_schedule'].includes(type) && (
              <>
                <label className="text-xs text-white/40 block pt-2">Event</label>
                <select value={eventId} onChange={e => setEventId(e.target.value)} className="input">
                  {events.map(event => (
                    <option key={event.id} value={event.id}>{event.title || `${event.home_name} vs ${event.away_name}`}</option>
                  ))}
                </select>
              </>
            )}

            <button onClick={download} className="primary"><Download size={16} /> Download PNG</button>
            <button onClick={dailyPack} className="secondary"><Layers3 size={16} /> Generate Daily Social Pack</button>

            <div className="rounded-xl border border-white/10 p-3 text-xs text-white/35">
              <Sparkles size={14} className="text-[#BFFE00] mb-2" />
              Daily pack generates the schedule, medal table and latest result as separate status-ready PNGs.
            </div>
          </section>

          <div className="flex justify-center">
            <div ref={ref} className="w-full max-w-[540px] aspect-[4/5] rounded-3xl bg-[#07100b] border border-white/10 p-8 flex flex-col relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-2 bg-[#BFFE00]" />
              <p className="text-[10px] tracking-[.2em] font-black text-[#BFFE00]">GATEWAY TERTIARY INSTITUTIONS GAMES 2026</p>

              {type === 'medal_table' ? (
                <MedalGraphic medals={medals} />
              ) : type === 'daily_schedule' ? (
                <ScheduleGraphic rows={todayEvents} />
              ) : type === 'champion' ? (
                <ChampionGraphic ev={ev} />
              ) : (
                <EventGraphic ev={ev} type={type} />
              )}

              <div className="mt-auto flex items-end justify-between gap-4">
                <div>
                  <p className="font-black">SKOR AFRICA</p>
                  <p className="text-[10px] text-white/35">Official Games digital infrastructure</p>
                </div>
                {sponsor ? (
                  <div className="text-right">
                    <p className="text-[8px] text-white/25 uppercase">Presented with</p>
                    <b className="text-xs">{sponsor.company_name}</b>
                  </div>
                ) : (
                  <Trophy className="text-[#BFFE00]" />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`.input{width:100%;border:1px solid rgba(255,255,255,.1);background:#111713;border-radius:12px;padding:12px;color:white}.primary,.secondary{width:100%;border-radius:12px;padding:12px;font-weight:900;display:flex;justify-content:center;align-items:center;gap:8px}.primary{background:#BFFE00;color:#07100b}.secondary{border:1px solid rgba(255,255,255,.12)}`}</style>
    </div>
  );
}

function MedalGraphic({ medals }) {
  return (
    <>
      <div className="mt-10 flex items-center gap-3"><Medal className="text-[#BFFE00]" /><h2 className="text-3xl font-black">MEDAL TABLE</h2></div>
      <div className="mt-8 space-y-3">
        {medals.slice(0, 8).map((m, i) => (
          <div key={m.institution_id} className="grid grid-cols-[28px_1fr_34px_34px_34px_40px] text-sm items-center border-b border-white/8 pb-2">
            <b>{m.rank_position || i + 1}</b><span className="font-bold truncate">{m.short_name || m.institution_name}</span><span>{m.gold}</span><span>{m.silver}</span><span>{m.bronze}</span><b>{m.total}</b>
          </div>
        ))}
      </div>
    </>
  );
}

function ScheduleGraphic({ rows }) {
  return (
    <>
      <div className="mt-10"><p className="text-[#BFFE00] text-xs font-black tracking-widest">TODAY AT GATIG</p><h2 className="text-4xl font-black mt-2">DAILY SCHEDULE</h2></div>
      <div className="mt-7 space-y-3">
        {rows.length ? rows.map(event => (
          <div key={event.id} className="border-b border-white/8 pb-3">
            <p className="text-[9px] text-[#BFFE00] uppercase">{event.game_sports?.name || 'GATIG'} · {event.start_time || 'TBC'}</p>
            <p className="font-black text-sm mt-1">{event.home_name && event.away_name ? `${event.home_name} vs ${event.away_name}` : event.title}</p>
          </div>
        )) : <p className="text-white/35">Programme publishing soon.</p>}
      </div>
    </>
  );
}

function ChampionGraphic({ ev }) {
  const champion = ev?.winner_name || (ev?.winner_institution_id && (ev?.home_institution_id === ev.winner_institution_id ? ev.home_name : ev.away_name)) || 'TBC';
  return <div className="mt-auto mb-auto text-center"><Trophy size={52} className="mx-auto text-[#BFFE00]" /><p className="text-[#BFFE00] text-xs font-black tracking-widest mt-5">GATIG 2026</p><h2 className="text-5xl font-black mt-3">CHAMPIONS</h2><p className="text-2xl font-black mt-6">{champion}</p></div>;
}

function EventGraphic({ ev, type }) {
  return (
    <div className="mt-auto mb-auto text-center">
      <p className="text-xs text-white/45">{ev?.game_sports?.name || ev?.stage || ev?.category || 'GATIG 2026'}</p>
      <h2 className="text-2xl font-black mt-5">{ev?.home_name || 'TBC'}</h2>
      {type === 'result' ? <p className="text-7xl font-black my-5">{ev?.home_score ?? '-'} <span className="text-[#BFFE00]">:</span> {ev?.away_score ?? '-'}</p> : <p className="text-3xl font-black my-6 text-[#BFFE00]">VS</p>}
      <h2 className="text-2xl font-black">{ev?.away_name || 'TBC'}</h2>
      <p className="text-xs text-white/35 mt-6">{ev?.event_date || ''} · {ev?.start_time || ''}</p>
    </div>
  );
}
