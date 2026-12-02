import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  HandCoins,
  ListOrdered,
  Loader2,
  LogIn,
  MapPin,
  Play,
  Save,
  Shield,
  Swords,
  Trophy,
  Users,
  WalletCards,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { managerClient } from '@/lib/managerClient';

const badgeOptions = [
  { key: 'shield', label: 'Shield' },
  { key: 'crown', label: 'Crown' },
  { key: 'lion', label: 'Lion' },
  { key: 'eagle', label: 'Eagle' },
];

const initialForm = {
  clubName: '',
  shortName: '',
  city: '',
  stadiumName: '',
  primaryColor: '#BFFE00',
  secondaryColor: '#111827',
  badgeKey: 'shield',
};

const money = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
});

function ManagerShell({ children }) {
  return (
    <div className="min-h-screen bg-[#070A08] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070A08]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#BFFE00] text-[#071006]">
              <Shield className="h-5 w-5" />
            </div>
            <div className="leading-none">
              <div className="font-heading text-2xl tracking-wide">SKOR MANAGER</div>
              <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-white/40">Built by SKOR Africa</div>
            </div>
          </Link>
          <Link to="/" className="text-xs font-semibold text-white/55 transition hover:text-[#BFFE00]">Back to SKOR Africa</Link>
        </div>
      </header>
      {children}
    </div>
  );
}

function LoadingState() {
  return (
    <ManagerShell>
      <div className="grid min-h-[70vh] place-items-center">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#BFFE00]" />
          <p className="mt-4 text-sm text-white/50">Loading your manager office...</p>
        </div>
      </div>
    </ManagerShell>
  );
}

function LoggedOutLanding() {
  return (
    <ManagerShell>
      <main className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:py-24">
        <section>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#BFFE00]/25 bg-[#BFFE00]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#D8FF79]">
            <Activity className="h-3.5 w-3.5" /> First season loading
          </div>
          <h1 className="max-w-3xl font-heading text-6xl leading-[.92] tracking-wide sm:text-7xl lg:text-8xl">
            BUILD YOUR CLUB.<br /><span className="text-[#BFFE00]">CONTROL THE GAME.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-white/58 sm:text-lg">
            Create a football club, build your squad, set the tactics and compete for your place in the SKOR Manager league.
          </p>
          <Link to="/login?redirect=/manager" className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-6 font-bold text-[#071006] transition hover:bg-[#D1FF47]">
            <LogIn className="h-4 w-4" /> Sign in with SKOR <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
        <section className="rounded-[28px] border border-white/10 bg-gradient-to-br from-white/[.07] to-white/[.02] p-5 shadow-2xl shadow-[#BFFE00]/5 sm:p-7">
          <div className="rounded-2xl border border-[#BFFE00]/20 bg-[#0C120D] p-5">
            <div className="flex items-center justify-between">
              <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#BFFE00]">Your next chapter</p><h2 className="mt-2 text-2xl font-bold">Manager office</h2></div>
              <Trophy className="h-9 w-9 text-[#BFFE00]" />
            </div>
            <div className="mt-7 grid grid-cols-2 gap-3">
              {['22-player squad', 'Five formations', 'Live commentary', 'League football'].map(item => (
                <div key={item} className="rounded-xl border border-white/8 bg-white/[.035] p-4 text-sm font-medium text-white/72">{item}</div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </ManagerShell>
  );
}

function CreateClub({ user, onCreated }) {
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const update = (field, value) => setForm(current => ({ ...current, [field]: value }));

  const submit = async event => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await managerClient.createClub({
        ...form,
        displayName: user?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Manager',
      });
      await onCreated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ManagerShell>
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#BFFE00]">Create your club</p>
          <h1 className="mt-2 font-heading text-5xl tracking-wide sm:text-6xl">YOUR NAME. YOUR CITY. YOUR TEAM.</h1>
          <p className="mt-3 text-sm leading-6 text-white/52">Your club will receive 22 fictional players, a 5,000-seat stadium and a virtual ₦100 million starting balance.</p>
        </div>

        <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-5 rounded-2xl border border-white/10 bg-white/[.035] p-5 sm:p-7">
            {error && <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
            <div className="grid gap-5 sm:grid-cols-[1fr_140px]">
              <label className="grid gap-2 text-sm text-white/70">Club name<input value={form.clubName} onChange={e => update('clubName', e.target.value)} minLength={3} maxLength={40} required placeholder="Ijebu City FC" className="h-12 rounded-xl border border-white/10 bg-[#090D0A] px-4 text-white outline-none focus:border-[#BFFE00]/60" /></label>
              <label className="grid gap-2 text-sm text-white/70">Short name<input value={form.shortName} onChange={e => update('shortName', e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase())} minLength={2} maxLength={5} required placeholder="ICFC" className="h-12 rounded-xl border border-white/10 bg-[#090D0A] px-4 uppercase text-white outline-none focus:border-[#BFFE00]/60" /></label>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="grid gap-2 text-sm text-white/70">Home city<input value={form.city} onChange={e => update('city', e.target.value)} minLength={2} maxLength={60} required placeholder="Ijebu Ode" className="h-12 rounded-xl border border-white/10 bg-[#090D0A] px-4 text-white outline-none focus:border-[#BFFE00]/60" /></label>
              <label className="grid gap-2 text-sm text-white/70">Stadium name<input value={form.stadiumName} onChange={e => update('stadiumName', e.target.value)} maxLength={60} placeholder="Optional" className="h-12 rounded-xl border border-white/10 bg-[#090D0A] px-4 text-white outline-none focus:border-[#BFFE00]/60" /></label>
            </div>
            <div>
              <p className="mb-3 text-sm text-white/70">Badge style</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {badgeOptions.map(option => (
                  <button key={option.key} type="button" onClick={() => update('badgeKey', option.key)} className={`rounded-xl border p-4 text-sm font-semibold transition ${form.badgeKey === option.key ? 'border-[#BFFE00] bg-[#BFFE00]/12 text-[#D9FF7A]' : 'border-white/10 bg-[#090D0A] text-white/55 hover:border-white/25'}`}>
                    <Shield className="mx-auto mb-2 h-6 w-6" />{option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090D0A] p-4 text-sm text-white/70">Primary colour<input type="color" value={form.primaryColor} onChange={e => update('primaryColor', e.target.value)} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent" /></label>
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090D0A] p-4 text-sm text-white/70">Secondary colour<input type="color" value={form.secondaryColor} onChange={e => update('secondaryColor', e.target.value)} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent" /></label>
            </div>
          </div>

          <aside className="h-fit rounded-2xl border border-[#BFFE00]/20 bg-[#0C120D] p-5">
            <div className="mx-auto grid h-24 w-24 place-items-center rounded-[26px] border-4" style={{ borderColor: form.primaryColor, background: form.secondaryColor }}><Shield className="h-11 w-11" style={{ color: form.primaryColor }} /></div>
            <div className="mt-5 text-center"><h2 className="text-xl font-bold">{form.clubName || 'Your club'}</h2><p className="mt-1 text-xs uppercase tracking-[.2em] text-white/35">{form.shortName || 'SKOR'}</p></div>
            <div className="mt-6 space-y-3 text-sm text-white/55"><div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#BFFE00]" />{form.city || 'Home city'}</div><div className="flex items-center gap-2"><Building2 className="h-4 w-4 text-[#BFFE00]" />5,000-seat stadium</div><div className="flex items-center gap-2"><Users className="h-4 w-4 text-[#BFFE00]" />22 generated players</div></div>
            <button type="submit" disabled={saving} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-bold text-[#071006] transition hover:bg-[#D1FF47] disabled:opacity-60">{saving ? <><Loader2 className="h-4 w-4 animate-spin" />Building club...</> : <>Create my club <ArrowRight className="h-4 w-4" /></>}</button>
          </aside>
        </form>
      </main>
    </ManagerShell>
  );
}

const positionGroups = {
  GK: ['GK'],
  DEF: ['RB', 'CB', 'LB', 'RWB', 'LWB'],
  MID: ['DM', 'CM', 'AM', 'RW', 'LW'],
  ATT: ['ST', 'RW', 'LW', 'AM'],
};

function compatiblePositions(slot) {
  if (slot === 'GK') return positionGroups.GK;
  if (['RB', 'CB', 'LB', 'RWB', 'LWB'].includes(slot)) return positionGroups.DEF;
  if (['DM', 'CM'].includes(slot)) return positionGroups.MID;
  return positionGroups.ATT;
}

function suggestedPlayers(players, slots) {
  const available = [...players].filter(player => player.status === 'active').sort((a, b) => b.overall_rating - a.overall_rating);
  const selected = [];
  slots.forEach(slot => {
    const exact = available.find(player => player.position === slot && !selected.includes(player.id));
    const compatible = available.find(player => compatiblePositions(slot).includes(player.position) && !selected.includes(player.id));
    const fallback = available.find(player => !selected.includes(player.id));
    selected.push((exact || compatible || fallback)?.id || '');
  });
  return selected;
}

function matchDate(value) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function TeamEditor({ data, onSaved, onSimulated }) {
  const { players = [], formations = [], tactics = {}, activeFixture, lineup } = data;
  const currentFormation = formations.find(item => item.code === (lineup?.formation_code || tactics?.formation_code)) || formations.find(item => item.code === '4-4-2') || formations[0];
  const savedStarters = lineup?.players?.filter(item => item.role === 'starter').sort((a, b) => a.slot_order - b.slot_order).map(item => item.player_id) || [];
  const savedSubs = lineup?.players?.filter(item => item.role === 'substitute').sort((a, b) => a.slot_order - b.slot_order).map(item => item.player_id) || [];
  const initialStarters = savedStarters.length === 11 ? savedStarters : suggestedPlayers(players, currentFormation?.positions || []);
  const initialSubs = savedSubs.length ? savedSubs : players.filter(player => !initialStarters.includes(player.id)).sort((a, b) => b.overall_rating - a.overall_rating).slice(0, 7).map(player => player.id);
  const [formationCode, setFormationCode] = useState(currentFormation?.code || '4-4-2');
  const [starters, setStarters] = useState(initialStarters);
  const [substitutes, setSubstitutes] = useState(initialSubs);
  const [settings, setSettings] = useState({
    mentality: tactics?.mentality || 'balanced', passingStyle: tactics?.passing_style || 'mixed', tempo: tactics?.tempo || 'normal',
    pressing: tactics?.pressing || 'standard', defensiveLine: tactics?.defensive_line || 'normal', tackling: tactics?.tackling || 'normal',
    captainPlayerId: tactics?.captain_player_id || initialStarters[0] || '', penaltyTakerPlayerId: tactics?.penalty_taker_player_id || initialStarters[0] || '',
    freeKickTakerPlayerId: tactics?.free_kick_taker_player_id || initialStarters[0] || '',
  });
  const [saving, setSaving] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [notice, setNotice] = useState('');

  const formation = formations.find(item => item.code === formationCode) || currentFormation;
  const slots = formation?.positions || [];
  const playerById = useMemo(() => new Map(players.map(player => [player.id, player])), [players]);

  const changeFormation = code => {
    const nextFormation = formations.find(item => item.code === code);
    const nextStarters = suggestedPlayers(players, nextFormation?.positions || []);
    setFormationCode(code);
    setStarters(nextStarters);
    setSubstitutes(players.filter(player => !nextStarters.includes(player.id)).sort((a, b) => b.overall_rating - a.overall_rating).slice(0, 7).map(player => player.id));
    setSettings(current => ({ ...current, captainPlayerId: nextStarters[0] || '', penaltyTakerPlayerId: nextStarters[0] || '', freeKickTakerPlayerId: nextStarters[0] || '' }));
  };
  const setStarter = (index, playerId) => setStarters(current => current.map((id, itemIndex) => itemIndex === index ? playerId : id));
  const setSetting = (key, value) => setSettings(current => ({ ...current, [key]: value }));

  const save = async () => {
    setNotice('');
    if (new Set(starters).size !== 11 || starters.some(id => !id)) { setNotice('Every starting position needs a different player.'); return; }
    setSaving(true);
    try {
      await managerClient.saveTeam({ fixtureId: activeFixture.id, formationCode, starters, substitutes: substitutes.filter(Boolean), ...settings });
      setNotice('Team sheet saved and ready for kickoff.');
      await onSaved();
    } catch (error) { setNotice(error.message); }
    finally { setSaving(false); }
  };

  const simulate = async () => {
    setNotice('');
    setSimulating(true);
    try {
      await managerClient.simulateMatch(activeFixture.id);
      await onSimulated();
    } catch (error) { setNotice(error.message); }
    finally { setSimulating(false); }
  };

  if (!activeFixture) return <div className="rounded-2xl border border-white/10 bg-white/[.035] p-8 text-center text-white/50">Your next fixture is being prepared.</div>;

  return (
    <div className="grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
      <section className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Starting eleven</p><h2 className="mt-1 text-xl font-bold">Select your team</h2></div>
          <select value={formationCode} onChange={event => changeFormation(event.target.value)} className="h-10 rounded-xl border border-white/10 bg-[#090D0A] px-3 text-sm text-white outline-none">
            {formations.map(item => <option key={item.code} value={item.code}>{item.name || item.code}</option>)}
          </select>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {slots.map((slot, index) => (
            <label key={`${slot}-${index}`} className="grid grid-cols-[48px_1fr] items-center gap-2 rounded-xl border border-white/8 bg-black/20 p-2">
              <span className="text-center text-xs font-black text-[#BFFE00]">{slot}</span>
              <select value={starters[index] || ''} onChange={event => setStarter(index, event.target.value)} className="h-10 min-w-0 rounded-lg border border-white/10 bg-[#101511] px-2 text-sm text-white outline-none">
                <option value="">Choose player</option>
                {players.filter(player => player.status === 'active').map(player => <option key={player.id} value={player.id}>{player.squad_number}. {player.first_name} {player.last_name} · {player.position} · {player.overall_rating}</option>)}
              </select>
            </label>
          ))}
        </div>
          <div className="mt-5 border-t border-white/10 pt-4"><p className="mb-3 text-xs font-bold uppercase tracking-[.14em] text-white/40">Substitutes, up to seven</p><div className="grid gap-2 sm:grid-cols-2">{Array.from({ length: 7 }, (_, index) => <select key={index} value={substitutes[index] || ''} onChange={event => setSubstitutes(current => { const next = [...current]; next[index] = event.target.value; return next; })} className="h-10 rounded-lg border border-white/10 bg-[#101511] px-3 text-sm text-white outline-none"><option value="">Empty bench slot</option>{players.filter(player => player.status === 'active' && !starters.includes(player.id)).map(player => <option key={player.id} value={player.id}>{player.first_name} {player.last_name} · {player.position} · {player.overall_rating}</option>)}</select>)}</div></div>
      </section>

      <aside className="space-y-5">
        <section className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Match plan</p><h2 className="mt-1 text-xl font-bold">Tactics</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            {[['mentality', 'Mentality', ['defensive', 'balanced', 'attacking']], ['passingStyle', 'Passing', ['short', 'mixed', 'direct']], ['tempo', 'Tempo', ['slow', 'normal', 'fast']], ['pressing', 'Pressing', ['low', 'standard', 'high']], ['defensiveLine', 'Defensive line', ['deep', 'normal', 'high']], ['tackling', 'Tackling', ['careful', 'normal', 'aggressive']]].map(([key, label, options]) => <label key={key} className="grid grid-cols-[1fr_130px] items-center gap-2 text-sm text-white/55"><span>{label}</span><select value={settings[key]} onChange={event => setSetting(key, event.target.value)} className="h-9 rounded-lg border border-white/10 bg-[#090D0A] px-2 capitalize text-white outline-none">{options.map(option => <option key={option}>{option}</option>)}</select></label>)}
          </div>
          <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
            {[['captainPlayerId', 'Captain'], ['penaltyTakerPlayerId', 'Penalties'], ['freeKickTakerPlayerId', 'Free kicks']].map(([key, label]) => <label key={key} className="grid gap-1 text-xs text-white/45"><span>{label}</span><select value={settings[key]} onChange={event => setSetting(key, event.target.value)} className="h-10 rounded-lg border border-white/10 bg-[#090D0A] px-2 text-sm text-white outline-none">{starters.filter(Boolean).map(id => { const player = playerById.get(id); return player ? <option key={id} value={id}>{player.first_name} {player.last_name}</option> : null; })}</select></label>)}
          </div>
          {notice && <p className="mt-4 rounded-lg border border-white/10 bg-black/25 p-3 text-xs text-white/65">{notice}</p>}
          <button onClick={save} disabled={saving} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-bold text-[#071006] disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save team sheet</button>
          <button onClick={simulate} disabled={!lineup?.is_submitted || simulating} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#BFFE00]/35 bg-[#BFFE00]/10 font-bold text-[#D9FF79] disabled:cursor-not-allowed disabled:opacity-35">{simulating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Play matchweek {activeFixture.matchweek}</button>
          <p className="mt-3 text-center text-xs leading-5 text-white/35">The other league fixture will be resolved at the same time.</p>
        </section>
      </aside>
    </div>
  );
}

function LeagueTable({ standings = [], userClubId }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.025]">
      <div className="border-b border-white/10 px-5 py-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Standings</p><h2 className="mt-1 text-xl font-bold">SKOR Manager League</h2></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-black/25 text-[10px] uppercase tracking-[.12em] text-white/35"><tr><th className="px-4 py-3 text-center">Pos</th><th className="px-4 py-3">Club</th><th className="px-3 py-3 text-center">P</th><th className="px-3 py-3 text-center">W</th><th className="px-3 py-3 text-center">D</th><th className="px-3 py-3 text-center">L</th><th className="px-3 py-3 text-center">GF</th><th className="px-3 py-3 text-center">GA</th><th className="px-3 py-3 text-center">GD</th><th className="px-4 py-3 text-center">Pts</th></tr></thead>
          <tbody className="divide-y divide-white/[.07]">{standings.map(row => <tr key={row.club_id} className={row.club_id === userClubId ? 'bg-[#BFFE00]/8' : ''}><td className="px-4 py-4 text-center font-black text-[#BFFE00]">{row.position}</td><td className="px-4 py-4"><div className="flex items-center gap-3"><span className="h-8 w-1 rounded-full" style={{ background: row.club?.primary_color || '#BFFE00' }} /><div><strong>{row.club?.name || 'Club'}</strong>{row.club_id === userClubId ? <span className="ml-2 text-[10px] font-bold uppercase text-[#BFFE00]">You</span> : null}</div></div></td><td className="px-3 py-4 text-center text-white/60">{row.played}</td><td className="px-3 py-4 text-center text-white/60">{row.won}</td><td className="px-3 py-4 text-center text-white/60">{row.drawn}</td><td className="px-3 py-4 text-center text-white/60">{row.lost}</td><td className="px-3 py-4 text-center text-white/60">{row.goals_for}</td><td className="px-3 py-4 text-center text-white/60">{row.goals_against}</td><td className="px-3 py-4 text-center text-white/60">{row.goal_difference}</td><td className="px-4 py-4 text-center text-lg font-black">{row.points}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

function TransferMarket({ data, onRefresh }) {
  const { transferListings = [], players = [], club, recentTransfers = [] } = data;
  const [busyKey, setBusyKey] = useState('');
  const [notice, setNotice] = useState('');
  const operate = async (action, input, key) => {
    setBusyKey(key); setNotice('');
    try {
      const response = await managerClient.clubOperation(action, input);
      const result = response.result || {};
      setNotice(action === 'buy_player' ? `${result.playerName} has joined your club.` : action === 'sell_player' ? `${result.playerName} was sold for ${money.format(result.fee)}.` : `${result.playerName}'s contract now runs to ${new Date(result.contractEnd).toLocaleDateString()}.`);
      await onRefresh();
    } catch (error) { setNotice(error.message); }
    finally { setBusyKey(''); }
  };
  return (
    <div className="grid gap-5 xl:grid-cols-[1.05fr_.95fr]">
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.025]">
        <div className="border-b border-white/10 px-5 py-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Scouting shortlist</p><h2 className="mt-1 text-xl font-bold">Transfer market</h2><p className="mt-2 text-xs text-white/40">Available funds: {money.format(club.balance)}</p></div>
        <div className="divide-y divide-white/[.07]">{transferListings.length ? transferListings.map(listing => <div key={listing.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><strong>{listing.player?.first_name} {listing.player?.last_name}</strong><p className="mt-1 text-xs text-white/45">{listing.player?.position} · {listing.player?.overall_rating} OVR · {listing.seller?.name}</p></div><div className="flex items-center gap-3"><strong className="text-sm text-[#D9FF79]">{money.format(listing.asking_price)}</strong><button onClick={() => operate('buy_player', { listingId: listing.id }, `buy-${listing.id}`)} disabled={busyKey || listing.asking_price > club.balance} className="rounded-lg bg-[#BFFE00] px-3 py-2 text-xs font-bold text-[#071006] disabled:opacity-35">{busyKey === `buy-${listing.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Buy'}</button></div></div>) : <p className="p-8 text-center text-sm text-white/45">The market is currently quiet.</p>}</div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.025]">
        <div className="border-b border-white/10 px-5 py-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Squad business</p><h2 className="mt-1 text-xl font-bold">Contracts and sales</h2></div>
        {notice && <p className="m-4 rounded-xl border border-[#BFFE00]/20 bg-[#BFFE00]/8 p-3 text-sm text-white/70">{notice}</p>}
        <div className="max-h-[520px] divide-y divide-white/[.07] overflow-auto">{players.map(player => <div key={player.id} className="p-4"><div className="flex items-center justify-between gap-3"><div><strong>{player.first_name} {player.last_name}</strong><p className="mt-1 text-xs text-white/40">{player.position} · {player.overall_rating} OVR · contract {new Date(player.contract_end).getFullYear()}</p></div><span className="text-xs text-white/45">{money.format(player.market_value)}</span></div><div className="mt-3 flex gap-2"><button onClick={() => operate('renew_contract', { playerId: player.id }, `renew-${player.id}`)} disabled={busyKey} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/65 disabled:opacity-35">{busyKey === `renew-${player.id}` ? 'Renewing...' : `Renew · ${money.format(player.weekly_wage * 26)}`}</button><button onClick={() => operate('sell_player', { playerId: player.id }, `sell-${player.id}`)} disabled={busyKey || players.length <= 18} className="rounded-lg border border-red-400/20 px-3 py-1.5 text-xs font-semibold text-red-200/70 disabled:opacity-30">{busyKey === `sell-${player.id}` ? 'Selling...' : `Sell · ${money.format(player.market_value * .9)}`}</button></div></div>)}</div>
        {recentTransfers.length ? <div className="border-t border-white/10 p-4 text-xs text-white/40">{recentTransfers.length} recent club transfer{recentTransfers.length === 1 ? '' : 's'}</div> : null}
      </section>
    </div>
  );
}

function TrainingCenter({ data, onRefresh }) {
  const [focus, setFocus] = useState('balanced');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const lastSession = data.trainingSessions?.[0];
  const nextTraining = lastSession ? new Date(new Date(lastSession.created_at).getTime() + 7 * 86400000) : null;
  const available = !nextTraining || nextTraining <= new Date();
  const injured = data.players.filter(player => player.status === 'injured');
  const train = async () => {
    setBusy(true); setNotice('');
    try { await managerClient.clubOperation('train', { focus }); setNotice('Weekly training completed. Player condition and attributes have been updated.'); await onRefresh(); }
    catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  };
  const focuses = { balanced: 'Passing, fitness and form', fitness: 'Maximum fitness recovery', attacking: 'Shooting, passing and dribbling', defending: 'Tackling, strength and shape' };
  return <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]"><section className="rounded-2xl border border-white/10 bg-white/[.035] p-5 sm:p-7"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Weekly programme</p><h2 className="mt-1 text-2xl font-bold">Training centre</h2><div className="mt-5 grid gap-3 sm:grid-cols-2">{Object.entries(focuses).map(([key, label]) => <button key={key} onClick={() => setFocus(key)} className={`rounded-xl border p-4 text-left ${focus === key ? 'border-[#BFFE00]/50 bg-[#BFFE00]/10' : 'border-white/10 bg-black/20'}`}><strong className="capitalize">{key}</strong><span className="mt-1 block text-xs text-white/45">{label}</span></button>)}</div>{notice && <p className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white/65">{notice}</p>}<button onClick={train} disabled={busy || !available} className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-bold text-[#071006] disabled:opacity-35">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Dumbbell className="h-4 w-4" />}{available ? 'Run weekly session' : `Next session ${nextTraining.toLocaleDateString()}`}</button></section><section className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Medical room</p><h2 className="mt-1 text-xl font-bold">Injury report</h2><div className="mt-4 space-y-3">{injured.length ? injured.map(player => <div key={player.id} className="rounded-xl border border-red-400/15 bg-red-400/5 p-4"><strong>{player.first_name} {player.last_name}</strong><p className="mt-1 text-xs text-red-100/55">Unavailable for {player.injury_matches_remaining} match{player.injury_matches_remaining === 1 ? '' : 'es'}</p></div>) : <p className="rounded-xl border border-white/8 bg-black/20 p-5 text-sm text-white/45">No injured players. Your full squad is available.</p>}</div>{data.trainingSessions?.length ? <div className="mt-5 border-t border-white/10 pt-4"><p className="mb-3 text-xs font-bold uppercase tracking-[.14em] text-white/35">Recent sessions</p>{data.trainingSessions.map(session => <div key={session.id} className="flex justify-between py-2 text-sm"><span className="capitalize text-white/65">{session.focus}</span><span className="text-white/35">{new Date(session.created_at).toLocaleDateString()}</span></div>)}</div> : null}</section></div>;
}

function ClubDashboard({ data, onRefresh }) {
  const { club, players = [], fixtures = [], activeFixture, matchReport, season, standings = [] } = data;
  const [tab, setTab] = useState('overview');
  const [startingSeason, setStartingSeason] = useState(false);
  const [seasonNotice, setSeasonNotice] = useState('');
  const averageRating = useMemo(() => players.length ? Math.round(players.reduce((sum, player) => sum + player.overall_rating, 0) / players.length) : 0, [players]);
  const userStanding = standings.find(row => row.club_id === club.id);
  const completedMatchweeks = new Set(fixtures.filter(fixture => fixture.status === 'completed').map(fixture => fixture.matchweek)).size;
  const tabs = [{ key: 'overview', label: 'Overview', icon: Activity }, { key: 'team', label: 'Team & tactics', icon: ClipboardList }, { key: 'transfers', label: 'Transfers', icon: HandCoins }, { key: 'training', label: 'Training', icon: Dumbbell }, { key: 'table', label: 'League table', icon: ListOrdered }, { key: 'fixtures', label: 'Fixtures', icon: CalendarDays }, { key: 'report', label: 'Match report', icon: Swords }];

  const simulated = async () => { await onRefresh(); setTab('report'); };
  const startNextSeason = async () => { setStartingSeason(true); setSeasonNotice(''); try { await managerClient.clubOperation('start_next_season'); await onRefresh(); setSeasonNotice('Your new season is ready.'); } catch (error) { setSeasonNotice(error.message); } finally { setStartingSeason(false); } };

  return (
    <ManagerShell>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <section className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-gradient-to-r from-white/[.06] to-transparent p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="flex items-center gap-4"><div className="grid h-16 w-16 place-items-center rounded-2xl border-2" style={{ borderColor: club.primary_color, background: club.secondary_color }}><Shield className="h-8 w-8" style={{ color: club.primary_color }} /></div><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#BFFE00]">Manager office</p><h1 className="mt-1 text-3xl font-bold">{club.name}</h1><p className="mt-1 flex items-center gap-1.5 text-sm text-white/45"><MapPin className="h-3.5 w-3.5" />{club.city} · {club.stadium_name}</p></div></div>
          <div className="flex gap-2"><div className="rounded-xl border border-white/10 bg-white/[.04] px-4 py-3 text-sm"><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-white/40">Season progress</span><strong className="mt-1 block text-xl">{completedMatchweeks}/6</strong></div><div className="rounded-xl border border-[#BFFE00]/20 bg-[#BFFE00]/10 px-4 py-3 text-sm"><span className="block text-[9px] font-bold uppercase tracking-[.18em] text-white/40">League position</span><strong className="mt-1 block text-xl text-[#D9FF79]">{userStanding ? `${userStanding.position}${['st', 'nd', 'rd'][userStanding.position - 1] || 'th'}` : '-'}</strong></div></div>
        </section>

        <nav className="mt-5 flex gap-2 overflow-x-auto pb-1">{tabs.map(item => <button key={item.key} onClick={() => setTab(item.key)} className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${tab === item.key ? 'border-[#BFFE00]/45 bg-[#BFFE00]/12 text-[#D9FF79]' : 'border-white/10 bg-white/[.025] text-white/50 hover:text-white'}`}><item.icon className="h-4 w-4" />{item.label}</button>)}</nav>

        {tab === 'overview' && <>
          <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[{ label: 'League points', value: userStanding?.points ?? 0, icon: Trophy }, { label: 'Record', value: `${userStanding?.won ?? 0}W ${userStanding?.drawn ?? 0}D ${userStanding?.lost ?? 0}L`, icon: ListOrdered }, { label: 'Squad rating', value: averageRating, icon: Activity }, { label: 'Club balance', value: money.format(club.balance), icon: WalletCards }].map(item => <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[.035] p-4 sm:p-5"><item.icon className="h-5 w-5 text-[#BFFE00]" /><p className="mt-4 text-xs text-white/40">{item.label}</p><strong className="mt-1 block text-lg sm:text-xl">{item.value}</strong></div>)}</section>
          {season?.status === 'completed' ? <section className="mt-5 rounded-2xl border border-[#BFFE00]/25 bg-[#BFFE00]/10 p-6 text-center"><Trophy className="mx-auto h-8 w-8 text-[#BFFE00]" /><p className="mt-3 text-xs font-bold uppercase tracking-[.18em] text-[#BFFE00]">Season complete</p><h2 className="mt-2 text-2xl font-bold">{userStanding?.position === 1 ? 'League champions' : `Finished ${userStanding?.position || '-'} in the league`}</h2><p className="mt-2 text-sm text-white/50">{userStanding?.points || 0} points after six matches.</p>{seasonNotice && <p className="mt-3 text-sm text-white/60">{seasonNotice}</p>}<button onClick={startNextSeason} disabled={startingSeason} className="mx-auto mt-5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-6 font-bold text-[#071006] disabled:opacity-50">{startingSeason ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} Start next season</button></section> : null}
          <section className="mt-5 grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
            <div className="rounded-2xl border border-[#BFFE00]/20 bg-gradient-to-br from-[#BFFE00]/12 to-transparent p-5"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">{activeFixture ? `Matchweek ${activeFixture.matchweek}` : 'Season status'}</p>{activeFixture ? <><div className="mt-5 flex items-center justify-between gap-3 text-center"><strong className="flex-1 text-lg">{activeFixture.homeClub?.name}</strong><span className="text-xs font-black text-white/35">VS</span><strong className="flex-1 text-lg">{activeFixture.awayClub?.name}</strong></div><p className="mt-4 text-center text-xs text-white/45">{matchDate(activeFixture.scheduled_at)}</p><button onClick={() => setTab('team')} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-4 py-3 font-bold text-[#071006]">Prepare team <ArrowRight className="h-4 w-4" /></button></> : <><h2 className="mt-5 text-center text-2xl font-bold">Campaign finished</h2><button onClick={() => setTab('table')} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#BFFE00]/30 px-4 py-3 font-bold text-[#D9FF79]">View final table</button></>}</div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.025]"><div className="border-b border-white/10 px-5 py-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">First team</p><h2 className="mt-1 text-xl font-bold">Squad condition</h2></div><div className="max-h-[300px] overflow-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="sticky top-0 bg-[#0B0F0C] text-[10px] uppercase tracking-[.14em] text-white/35"><tr><th className="px-5 py-3">Player</th><th className="px-5 py-3">Pos</th><th className="px-5 py-3">OVR</th><th className="px-5 py-3">Fitness</th><th className="px-5 py-3">Morale</th></tr></thead><tbody className="divide-y divide-white/[.06]">{players.map(player => <tr key={player.id}><td className="px-5 py-3 font-semibold">{player.first_name} {player.last_name}</td><td className="px-5 py-3 text-white/50">{player.position}</td><td className="px-5 py-3 text-[#D9FF79]">{player.overall_rating}</td><td className="px-5 py-3 text-white/60">{player.fitness}%</td><td className="px-5 py-3 text-white/60">{player.morale}%</td></tr>)}</tbody></table></div></div>
          </section>
        </>}

        {tab === 'team' && <div className="mt-5"><TeamEditor data={data} onSaved={onRefresh} onSimulated={simulated} /></div>}

        {tab === 'transfers' && <div className="mt-5"><TransferMarket data={data} onRefresh={onRefresh} /></div>}

        {tab === 'training' && <div className="mt-5"><TrainingCenter data={data} onRefresh={onRefresh} /></div>}

        {tab === 'table' && <div className="mt-5"><LeagueTable standings={standings} userClubId={club.id} /></div>}

        {tab === 'fixtures' && <section className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-white/[.025]"><div className="border-b border-white/10 px-5 py-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">{season?.name || 'Season 1'}</p><h2 className="mt-1 text-xl font-bold">All league fixtures</h2></div><div className="divide-y divide-white/[.07]">{fixtures.length ? fixtures.map(fixture => <div key={fixture.id} className={`grid gap-3 px-5 py-4 sm:grid-cols-[150px_1fr_90px] sm:items-center ${(fixture.home_club_id === club.id || fixture.away_club_id === club.id) ? 'bg-[#BFFE00]/[.035]' : ''}`}><div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${fixture.status === 'completed' ? 'bg-white/10 text-white/50' : 'bg-[#BFFE00]/12 text-[#D9FF79]'}`}>Week {fixture.matchweek} · {fixture.status}</span><p className="mt-2 text-xs text-white/35">{matchDate(fixture.scheduled_at)}</p></div><div className="flex items-center justify-center gap-3 text-center"><span className="flex-1 font-semibold">{fixture.homeClub?.name}</span><strong className="text-lg">{fixture.status === 'completed' ? `${fixture.home_score} - ${fixture.away_score}` : 'vs'}</strong><span className="flex-1 font-semibold">{fixture.awayClub?.name}</span></div><div className="text-right text-xs text-white/35">{fixture.home_club_id === club.id ? 'Home' : fixture.away_club_id === club.id ? 'Away' : 'League'}</div></div>) : <p className="p-8 text-center text-sm text-white/45">No fixtures yet.</p>}</div></section>}

        {tab === 'report' && <section className="mt-5 rounded-2xl border border-white/10 bg-white/[.025] p-5 sm:p-7">{matchReport ? <><div className="mx-auto max-w-2xl text-center"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#BFFE00]">Full-time</p><div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4"><strong className="text-lg sm:text-2xl">{matchReport.fixture.homeClub?.name}</strong><span className="rounded-xl bg-[#BFFE00] px-4 py-2 text-2xl font-black text-[#071006]">{matchReport.fixture.home_score} - {matchReport.fixture.away_score}</span><strong className="text-lg sm:text-2xl">{matchReport.fixture.awayClub?.name}</strong></div></div><div className="mx-auto mt-8 max-w-3xl space-y-2">{matchReport.events.map(event => <div key={event.id} className={`grid grid-cols-[42px_1fr] gap-3 rounded-xl border p-3 ${event.event_type === 'goal' ? 'border-[#BFFE00]/25 bg-[#BFFE00]/8' : 'border-white/8 bg-black/20'}`}><strong className="text-right text-sm text-[#BFFE00]">{event.minute}'</strong><p className="text-sm text-white/70">{event.commentary}</p></div>)}</div></> : <div className="py-16 text-center"><Swords className="mx-auto h-9 w-9 text-white/20" /><h2 className="mt-4 text-xl font-bold">No match report yet</h2><p className="mt-2 text-sm text-white/45">Save your team sheet and play the first fixture.</p><button onClick={() => setTab('team')} className="mt-5 rounded-xl bg-[#BFFE00] px-5 py-3 font-bold text-[#071006]">Prepare team</button></div>}</section>}
      </main>
    </ManagerShell>
  );
}

export default function SkorManager() {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try { setData(await managerClient.bootstrap()); }
    catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, [isAuthenticated]);

  useEffect(() => { if (!isLoadingAuth) void load(); }, [isLoadingAuth, load]);

  if (isLoadingAuth || loading) return <LoadingState />;
  if (!isAuthenticated) return <LoggedOutLanding />;
  if (error) return <ManagerShell><div className="mx-auto max-w-xl px-4 py-20 text-center"><h1 className="text-2xl font-bold">Manager office unavailable</h1><p className="mt-3 text-sm text-white/50">{error}</p><button onClick={load} className="mt-6 rounded-xl bg-[#BFFE00] px-5 py-3 font-bold text-[#071006]">Try again</button></div></ManagerShell>;
  if (!data?.hasClub) return <CreateClub user={user} onCreated={load} />;
  return <ClubDashboard data={data} onRefresh={() => load(true)} />;
}
