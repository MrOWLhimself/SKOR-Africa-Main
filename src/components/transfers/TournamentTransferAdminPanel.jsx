import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, RefreshCw, CalendarClock, CheckCircle2, XCircle, Wallet, ArrowRightLeft } from 'lucide-react';
import { toast } from 'sonner';
import {
  createTransferWindow,
  getTransferHistory,
  getTransferOffers,
  getTransferSettings,
  getTransferWallets,
  getTransferWindows,
  initializeTransferEconomy,
  organizerReviewTransfer,
  getClubNames,
  resolveWindowState,
  saveTransferCurrency,
  syncTransferRewards,
  updateTransferSettings,
  updateTransferWindow,
} from '@/lib/tournamentTransferService';

const defaults = {
  starting_balance: 1000,
  win_reward: 100,
  draw_reward: 40,
  goal_reward: 20,
  clean_sheet_reward: 30,
  max_incoming_per_window: 3,
  max_outgoing_per_window: 3,
  minimum_reserve: 0,
  max_spend_percent: 100,
  player_consent_required: true,
  selling_club_approval_required: true,
  currency_name: 'Club Credits',
  currency_code: 'CC',
};

export default function TournamentTransferAdminPanel({ tournamentId, teams = [], contextLabel = "This season" }) {
  const qc = useQueryClient();
  const [settingsForm, setSettingsForm] = useState(defaults);
  const [windowForm, setWindowForm] = useState({ name: 'Mid-Season Transfer Window', opensAt: '', closesAt: '' });
  const [busy, setBusy] = useState('');

  const settingsQ = useQuery({ queryKey: ['transfer-settings', tournamentId], queryFn: () => getTransferSettings(tournamentId), enabled: !!tournamentId });
  const enabled = !!settingsQ.data?.enabled;
  const windowsQ = useQuery({ queryKey: ['transfer-windows', tournamentId], queryFn: () => getTransferWindows(tournamentId), enabled: enabled && !!tournamentId });
  const walletsQ = useQuery({ queryKey: ['transfer-wallets', tournamentId], queryFn: () => getTransferWallets(tournamentId), enabled: enabled && !!tournamentId });
  const offersQ = useQuery({ queryKey: ['transfer-offers', tournamentId], queryFn: () => getTransferOffers(tournamentId), enabled: enabled && !!tournamentId, refetchInterval: enabled ? 30000 : false });
  const historyQ = useQuery({ queryKey: ['transfer-history', tournamentId], queryFn: () => getTransferHistory(tournamentId), enabled: enabled && !!tournamentId });

  useEffect(() => {
    if (settingsQ.data) setSettingsForm({ ...defaults, ...settingsQ.data });
  }, [settingsQ.data]);

  const clubIds = useMemo(() => [...new Set([...(walletsQ.data || []).map(w => w.club_id), ...(offersQ.data || []).flatMap(o => [o.from_club_id, o.to_club_id]), ...(historyQ.data || []).flatMap(h => [h.from_club_id, h.to_club_id])].filter(Boolean))], [walletsQ.data, offersQ.data, historyQ.data]);
  const namesQ = useQuery({ queryKey: ['transfer-club-names', ...clubIds], queryFn: () => getClubNames(clubIds), enabled: clubIds.length > 0, staleTime: 300000 });
  const teamMap = useMemo(() => ({ ...(namesQ.data || {}), ...Object.fromEntries((teams || []).filter(t => t.club_id).map(t => [t.club_id, t.name])) }), [teams, namesQ.data]);
  const pendingOrganizer = (offersQ.data || []).filter(o => o.organizer_status === 'pending' && ['player_accepted', 'seller_accepted'].includes(o.status) && ['accepted', 'waived'].includes(o.selling_club_status) && ['accepted', 'waived'].includes(o.player_consent_status));

  const refresh = () => {
    ['transfer-settings','transfer-windows','transfer-wallets','transfer-offers','transfer-history'].forEach(k => qc.invalidateQueries({ queryKey: [k, tournamentId] }));
  };

  const act = async (key, fn, success) => {
    setBusy(key);
    try { await fn(); toast.success(success); refresh(); }
    catch (e) { toast.error(e.message || 'Transfer action failed'); }
    finally { setBusy(''); }
  };

  if (!enabled) {
    return <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex items-start gap-4">
        <div className="rounded-xl bg-primary/10 p-3"><Coins className="h-6 w-6 text-primary" /></div>
        <div className="flex-1">
          <p className="text-xs font-black uppercase tracking-[.18em] text-primary">Season Transfer Control</p>
          <h2 className="mt-1 font-heading text-2xl">Activate Transfers for {contextLabel}</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Each approved club receives a starting balance for this season. Transfer windows, club approval, player consent and final organizer eligibility approval are controlled here.</p>
          <button disabled={busy === 'init'} onClick={() => act('init', () => initializeTransferEconomy(tournamentId), 'Transfer economy activated')} className="mt-5 rounded-xl bg-primary px-5 py-3 text-sm font-black text-primary-foreground disabled:opacity-50">Activate Transfer Economy</button>
        </div>
      </div>
    </div>;
  }

  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-4">
      <MiniStat label="Club wallets" value={(walletsQ.data || []).length} icon={Wallet} />
      <MiniStat label="Open windows" value={(windowsQ.data || []).filter(w => resolveWindowState(w) === 'open').length} icon={CalendarClock} />
      <MiniStat label="Pending approval" value={pendingOrganizer.length} icon={ArrowRightLeft} />
      <MiniStat label="Completed transfers" value={(historyQ.data || []).length} icon={CheckCircle2} />
    </div>

    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Economy Rules</p><h3 className="font-heading text-xl">Club Credits</h3></div>
        <button disabled={busy === 'sync'} onClick={() => act('sync', () => syncTransferRewards(tournamentId), 'Completed match rewards synchronized')} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-bold"><RefreshCw className="h-4 w-4" /> Sync completed matches</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <NumberField label="Starting balance" value={settingsForm.starting_balance} onChange={v => setSettingsForm(f => ({...f,starting_balance:v}))} />
        <NumberField label="Win reward" value={settingsForm.win_reward} onChange={v => setSettingsForm(f => ({...f,win_reward:v}))} />
        <NumberField label="Draw reward" value={settingsForm.draw_reward} onChange={v => setSettingsForm(f => ({...f,draw_reward:v}))} />
        <NumberField label="Per goal" value={settingsForm.goal_reward} onChange={v => setSettingsForm(f => ({...f,goal_reward:v}))} />
        <NumberField label="Clean sheet" value={settingsForm.clean_sheet_reward} onChange={v => setSettingsForm(f => ({...f,clean_sheet_reward:v}))} />
        <NumberField label="Max incoming" value={settingsForm.max_incoming_per_window} onChange={v => setSettingsForm(f => ({...f,max_incoming_per_window:v}))} />
        <NumberField label="Max outgoing" value={settingsForm.max_outgoing_per_window} onChange={v => setSettingsForm(f => ({...f,max_outgoing_per_window:v}))} />
        <NumberField label="Minimum reserve" value={settingsForm.minimum_reserve} onChange={v => setSettingsForm(f => ({...f,minimum_reserve:v}))} />
        <NumberField label="Max spend per club (%)" value={settingsForm.max_spend_percent} onChange={v => setSettingsForm(f => ({...f,max_spend_percent:Math.min(100,Math.max(1,v||100))}))} />
        <label className="text-xs font-bold text-muted-foreground">Currency name<input value={settingsForm.currency_name || ''} maxLength={40} onChange={e => setSettingsForm(f => ({...f,currency_name:e.target.value}))} className={`${input} mt-1 text-foreground`} /></label>
        <label className="text-xs font-bold text-muted-foreground">Currency code<input value={settingsForm.currency_code || ''} maxLength={6} onChange={e => setSettingsForm(f => ({...f,currency_code:e.target.value.toUpperCase()}))} className={`${input} mt-1 text-foreground`} /></label>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <Toggle label="Player consent required" checked={settingsForm.player_consent_required} onChange={v => setSettingsForm(f => ({...f,player_consent_required:v}))} />
        <Toggle label="Selling club approval required" checked={settingsForm.selling_club_approval_required} onChange={v => setSettingsForm(f => ({...f,selling_club_approval_required:v}))} />
      </div>
      <button disabled={busy === 'settings'} onClick={() => act('settings', async () => { await updateTransferSettings(tournamentId, settingsForm); await saveTransferCurrency(tournamentId, { currencyName: settingsForm.currency_name, currencyCode: settingsForm.currency_code }); }, 'Transfer rules saved')} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground">Save rules</button>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5">
      <p className="text-xs font-black uppercase tracking-[.16em] text-primary">Transfer Window</p>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <input value={windowForm.name} onChange={e => setWindowForm(f=>({...f,name:e.target.value}))} className={input} placeholder="Window name" />
        <input type="datetime-local" value={windowForm.opensAt} onChange={e => setWindowForm(f=>({...f,opensAt:e.target.value}))} className={input} />
        <input type="datetime-local" value={windowForm.closesAt} onChange={e => setWindowForm(f=>({...f,closesAt:e.target.value}))} className={input} />
        <button disabled={!windowForm.opensAt || !windowForm.closesAt || busy === 'window'} onClick={() => act('window', () => createTransferWindow(tournamentId, windowForm), 'Transfer window created')} className="rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground disabled:opacity-40">Create window</button>
      </div>
      <div className="mt-4 space-y-2">{(windowsQ.data || []).map(w => { const state=resolveWindowState(w); return <div key={w.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-secondary/60 p-3 text-sm"><strong>{w.name}</strong><span className="rounded-full border border-border px-2 py-1 text-xs font-bold uppercase">{state}</span><span className="flex-1 text-muted-foreground">{new Date(w.opens_at).toLocaleString()} → {new Date(w.closes_at).toLocaleString()}</span>{state==='open'&&<button disabled={!!busy} onClick={()=>act(`close-window-${w.id}`,()=>updateTransferWindow(w.id,{status:'closed'}),'Transfer window closed')} className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-black text-red-400">Close now</button>}{state==='closed'&&new Date(w.closes_at)>new Date()&&<button disabled={!!busy} onClick={()=>act(`reopen-window-${w.id}`,()=>updateTransferWindow(w.id,{status:'open'}),'Transfer window reopened')} className="rounded-lg border border-primary/30 px-3 py-1.5 text-xs font-black text-primary">Reopen</button>}</div>})}</div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="font-heading text-xl">Club Wallets</h3>
      <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2">Club</th><th>Balance</th><th>Reserved</th><th>Available</th><th>Earned</th><th>Spent</th></tr></thead><tbody>{(walletsQ.data || []).map(w => <tr key={w.id} className="border-b border-border/50"><td className="py-3 font-bold">{teamMap[w.club_id] || w.club_id}</td><td>{Number(w.balance).toLocaleString()}</td><td>{Number(w.reserved_balance).toLocaleString()}</td><td className="font-black text-primary">{Number(w.balance-w.reserved_balance).toLocaleString()}</td><td>{Number(w.lifetime_earned).toLocaleString()}</td><td>{Number(w.lifetime_spent).toLocaleString()}</td></tr>)}</tbody></table></div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5">
      <div><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Final season authority</p><h3 className="mt-1 font-heading text-xl">Organizer Approval Queue</h3><p className="mt-1 text-sm text-muted-foreground">Both clubs and the player have agreed. Approving moves the player to the new squad straight away (squad size is checked, and a shirt number already taken there is cleared). Both clubs and the player are notified.</p></div>
      <div className="mt-4 space-y-3">{pendingOrganizer.length === 0 ? <p className="text-sm text-muted-foreground">No transfer is waiting for organizer approval.</p> : pendingOrganizer.map(o => <div key={o.id} className="rounded-xl border border-border p-4"><div className="flex flex-wrap items-center gap-3"><div className="flex-1"><p className="font-black">{o.player_name}</p><p className="text-xs text-muted-foreground">{teamMap[o.from_club_id] || o.from_club_id} → {teamMap[o.to_club_id] || o.to_club_id}</p><p className="mt-1 text-sm font-bold text-primary">{Number(o.amount).toLocaleString()} {settingsQ.data?.currency_code || 'CC'}</p>{!o.player_user_id && settingsQ.data?.player_consent_required && <p className="mt-2 rounded-lg bg-amber-500/10 px-2 py-1 text-xs text-amber-300">This player has no SKOR account, so SKOR could not ask him. Confirm he agrees to the move before you approve.</p>}</div><button disabled={!!busy} onClick={() => act(`reject-${o.id}`, () => organizerReviewTransfer(o.id,'reject'), 'Transfer rejected')} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-black text-red-400"><XCircle className="mr-1 inline h-4 w-4" />Reject</button><button disabled={!!busy} onClick={() => act(`approve-${o.id}`, () => organizerReviewTransfer(o.id,'approve'), 'Transfer completed')} className="rounded-lg bg-primary px-3 py-2 text-xs font-black text-primary-foreground"><CheckCircle2 className="mr-1 inline h-4 w-4" />Approve transfer</button></div></div>)}</div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="font-heading text-xl">Completed Transfers</h3>
      <div className="mt-4 space-y-2">{(historyQ.data || []).slice(0,20).map(h => <div key={h.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary/50 p-3 text-sm"><strong>{h.player_name}</strong><span>{teamMap[h.from_club_id] || h.from_club_id}</span><ArrowRightLeft className="h-4 w-4 text-primary"/><span>{teamMap[h.to_club_id] || h.to_club_id}</span><span className="ml-auto font-black text-primary">{Number(h.transfer_value).toLocaleString()} {h.currency_code}</span></div>)}</div>
    </section>
  </div>;
}

const input = 'w-full rounded-lg border border-border bg-secondary px-3 py-2 text-sm outline-none focus:border-primary';
function MiniStat({label,value,icon:Icon}) { return <div className="rounded-xl border border-border bg-card p-4"><Icon className="h-4 w-4 text-primary"/><p className="mt-2 font-heading text-2xl">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>; }
function NumberField({label,value,onChange}) { return <label className="text-xs font-bold text-muted-foreground">{label}<input type="number" min="0" value={value ?? 0} onChange={e=>onChange(Number(e.target.value))} className={`${input} mt-1 text-foreground`} /></label>; }
function Toggle({label,checked,onChange}) { return <label className="flex items-center gap-2"><input type="checkbox" checked={!!checked} onChange={e=>onChange(e.target.checked)} /><span>{label}</span></label>; }
