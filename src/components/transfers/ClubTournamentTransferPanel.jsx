import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, CheckCircle2, Coins, Search, Tag, Wallet, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import {
  cancelTransferBid,
  counterTransferBid,
  getClubTournamentPlayers,
  getClubTransferOffers,
  getClubTransferWallet,
  getTransferLedger,
  getTransferMarketPlayers,
  getTransferSettings,
  getTransferWindows,
  listTournamentPlayer,
  placeTransferBid,
  offerStatusLabel,
  resolveWindowState,
  respondTransferCounter,
  reviewTransferBid,
  withdrawTournamentPlayerListing,
} from '@/lib/tournamentTransferService';

const input='rounded-lg border border-border bg-secondary px-3 py-2 text-sm text-foreground outline-none focus:border-primary';
const activeRegistration = r => ['approved','active','registered','confirmed'].includes(String(r.registration_status || r.status || '').toLowerCase());

export default function ClubTournamentTransferPanel({ club, registrations = [], canTrade = true }) {
  const eligibleRegs = registrations.filter(r => r.tournament_id && activeRegistration(r));
  const [selectedTournament, setSelectedTournament] = useState(eligibleRegs[0]?.tournament_id || '');
  const [tab, setTab] = useState('market');
  const [query, setQuery] = useState('');
  const [bid, setBid] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [listing, setListing] = useState(null);
  const [counter, setCounter] = useState(null);
  const [busy, setBusy] = useState('');
  const qc = useQueryClient();

  const currentReg = eligibleRegs.find(r => r.tournament_id === selectedTournament) || eligibleRegs[0];
  const tournamentId = currentReg?.tournament_id;
  const settingsQ = useQuery({ queryKey:['club-transfer-settings',tournamentId], queryFn:()=>getTransferSettings(tournamentId), enabled:!!tournamentId });
  const enabled = !!settingsQ.data?.enabled;
  const walletQ = useQuery({ queryKey:['club-transfer-wallet',tournamentId,club?.id], queryFn:()=>getClubTransferWallet(tournamentId,club.id), enabled:enabled && !!club?.id });
  const windowsQ = useQuery({ queryKey:['club-transfer-windows',tournamentId], queryFn:()=>getTransferWindows(tournamentId), enabled:enabled });
  const marketQ = useQuery({ queryKey:['club-transfer-market',tournamentId], queryFn:()=>getTransferMarketPlayers(tournamentId), enabled:enabled });
  const squadQ = useQuery({ queryKey:['club-transfer-squad',tournamentId,club?.id], queryFn:()=>getClubTournamentPlayers(tournamentId,club.id), enabled:enabled && !!club?.id });
  const offersQ = useQuery({ queryKey:['club-transfer-offers',tournamentId,club?.id], queryFn:()=>getClubTransferOffers(tournamentId,club.id), enabled:enabled && !!club?.id, refetchInterval:enabled?30000:false });
  const ledgerQ = useQuery({ queryKey:['club-transfer-ledger',tournamentId,club?.id], queryFn:()=>getTransferLedger(tournamentId,club.id,50), enabled:enabled && !!club?.id });
  const clubLabelsQ = useQuery({
    queryKey:['club-transfer-labels',tournamentId],
    queryFn: async()=>{ const {data,error}=await supabase.from('team_registrations').select('club_id,club_name,team_name').eq('tournament_id',tournamentId).limit(250); if(error)throw error; return Object.fromEntries((data||[]).filter(r=>r.club_id).map(r=>[r.club_id,r.club_name||r.team_name||r.club_id])); },
    enabled:enabled,
  });

  const openWindow = (windowsQ.data || []).find(w => resolveWindowState(w) === 'open');
  const nextWindow = (windowsQ.data || []).filter(w=>resolveWindowState(w)==='scheduled').sort((a,b)=>new Date(a.opens_at)-new Date(b.opens_at))[0];
  const labels = clubLabelsQ.data || {};
  const market = useMemo(() => (marketQ.data || []).filter(p => p.club_id !== club?.id && (!query || p.display_name.toLowerCase().includes(query.toLowerCase()) || String(p.club_name||labels[p.club_id]||'').toLowerCase().includes(query.toLowerCase()))), [marketQ.data, club?.id, query, labels]);
  const wallet = walletQ.data;
  const available = Math.max(0, Number(wallet?.balance || 0) - Number(wallet?.reserved_balance || 0) - Number(settingsQ.data?.minimum_reserve || 0));
  const currency = settingsQ.data?.currency_code || 'CC';

  const refresh = () => {
    [
      ['club-transfer-wallet',tournamentId,club?.id],['club-transfer-offers',tournamentId,club?.id],
      ['club-transfer-ledger',tournamentId,club?.id],['club-transfer-market',tournamentId],
      ['club-transfer-squad',tournamentId,club?.id],['public-transfer-market',tournamentId],['public-transfer-history',tournamentId]
    ].forEach(q=>qc.invalidateQueries({queryKey:q}));
  };
  const act = async(key,fn,msg)=>{setBusy(key);try{await fn();toast.success(msg);refresh();return true;}catch(e){toast.error(e.message||'Transfer action failed');return false;}finally{setBusy('');}};

  if (!eligibleRegs.length) return null;

  const incoming = offersQ.data?.incoming || [];
  const outgoing = offersQ.data?.outgoing || [];
  const pendingCount = incoming.filter(o=>['submitted'].includes(o.status)).length + outgoing.filter(o=>['seller_countered'].includes(o.status)).length;

  return <section className="rounded-2xl border border-border bg-card p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Transfers</p><h2 className="font-heading text-xl">Tournament Transfer Market</h2><p className="mt-1 text-xs text-muted-foreground">Earn Club Credits from results, negotiate deals and move tournament registrations without losing player history.</p></div>
      {eligibleRegs.length>1 && <select value={tournamentId} onChange={e=>setSelectedTournament(e.target.value)} className={input}>{eligibleRegs.map(r=><option key={r.id} value={r.tournament_id}>{r.tournament_name||r.competition_name||r.tournament_id}</option>)}</select>}
    </div>

    {!enabled ? <p className="mt-4 text-sm text-muted-foreground">The organizer has not activated the transfer economy for {currentReg?.tournament_name || 'this tournament'}.</p> : <>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Balance" value={`${Number(wallet?.balance||0).toLocaleString()} ${currency}`} />
        <Stat label="Reserved" value={`${Number(wallet?.reserved_balance||0).toLocaleString()} ${currency}`} />
        <Stat label="Available" value={`${available.toLocaleString()} ${currency}`} primary />
      </div>

      {!canTrade && <p className="mt-3 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">You can see the wallet, market and offers. Only the club manager or owner can make, answer or list transfers.</p>}
      <div className="mt-4 rounded-xl border border-border/70 bg-secondary/40 p-3 text-sm">
        {openWindow ? <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-green-500/15 px-2 py-1 text-xs font-black text-green-400">WINDOW OPEN</span><strong>{openWindow.name}</strong><span className="text-muted-foreground">Closes {new Date(openWindow.closes_at).toLocaleString()}</span></div> : nextWindow ? <div className="flex gap-2"><span className="rounded-full bg-amber-500/15 px-2 py-1 text-xs font-black text-amber-400">NEXT WINDOW</span><span>{nextWindow.name} opens {new Date(nextWindow.opens_at).toLocaleString()}</span></div> : <span className="text-muted-foreground">No transfer window is currently open.</span>}
      </div>

      <div className="mt-5 flex gap-2 overflow-x-auto border-b border-border pb-2">
        {[['market','Market'],['squad','My Squad'],['offers',`Offers${pendingCount?` (${pendingCount})`:''}`],['wallet','Wallet']].map(([id,label])=><button key={id} onClick={()=>setTab(id)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-black ${tab===id?'bg-primary text-primary-foreground':'bg-secondary text-muted-foreground'}`}>{label}</button>)}
      </div>

      {tab==='market' && <div className="mt-5">
        <div className="flex items-center gap-2"><Search className="h-4 w-4 text-primary"/><input value={query} onChange={e=>setQuery(e.target.value)} className={`${input} flex-1`} placeholder="Search players or clubs" /></div>
        {!openWindow && <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-300">You can scout the market now, but bids unlock only while a transfer window is open.</p>}
        <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">{market.slice(0,120).map(p=><div key={p.tournament_player_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 p-3">
          <div className="flex-1 min-w-[190px]"><div className="flex flex-wrap items-center gap-2"><p className="font-bold">{p.display_name}</p>{p.listing_id&&<span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-black text-primary">TRANSFER LISTED</span>}</div><p className="text-xs text-muted-foreground">{p.club_name||labels[p.club_id]||p.club_id} · {p.tournament_goals||0}G · {p.tournament_assists||0}A</p>{p.listing_id&&<p className="mt-1 text-xs text-muted-foreground">Asking: <strong className="text-foreground">{Number(p.asking_price||0).toLocaleString()} {currency}</strong>{p.negotiable?' · negotiable':''}</p>}</div>
          <div className="text-right"><p className="text-xs text-muted-foreground">SKOR value</p><p className="font-black text-primary">{Number(p.market_value).toLocaleString()} {currency}</p></div>
          {canTrade&&<button disabled={!openWindow||available<=0} onClick={()=>{setBid(p);setAmount(String(p.asking_price||p.market_value));setNote('');}} className="rounded-lg bg-primary px-3 py-2 text-xs font-black text-primary-foreground disabled:opacity-35">Make bid</button>}
        </div>)}{market.length===0&&<p className="py-10 text-center text-sm text-muted-foreground">No players match this search.</p>}</div>
      </div>}

      {tab==='squad' && <div className="mt-5"><div className="mb-3"><h3 className="font-heading text-lg">Your tournament squad</h3><p className="text-xs text-muted-foreground">List a player with an asking price to signal that your club is open to offers. Other clubs can still approach unlisted players while the window is open.</p></div><div className="space-y-2">{(squadQ.data||[]).map(p=><div key={p.tournament_player_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"><div className="flex-1 min-w-[190px]"><div className="flex gap-2 items-center"><p className="font-bold">{p.display_name}</p>{p.listing_id&&<span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-black text-primary">LISTED</span>}</div><p className="text-xs text-muted-foreground">Value {Number(p.market_value).toLocaleString()} {currency}{p.listing_id?` · Asking ${Number(p.asking_price).toLocaleString()} ${currency}`:''}</p></div>{!canTrade?null:p.listing_id?<button disabled={!!busy} onClick={()=>act(`unlist-${p.listing_id}`,()=>withdrawTournamentPlayerListing(p.listing_id),'Player removed from transfer list')} className="rounded-lg border border-border px-3 py-2 text-xs font-black">Remove listing</button>:<button onClick={()=>setListing({...p,askingPrice:p.market_value,listingType:'transfer',negotiable:true,note:''})} className="rounded-lg border border-primary/30 px-3 py-2 text-xs font-black text-primary"><Tag className="mr-1 inline h-4 w-4"/>List player</button>}</div>)}</div></div>}

      {tab==='offers' && <div className="mt-5 space-y-7">
        <div><h3 className="font-heading text-lg">Offers for your players</h3><div className="mt-3 space-y-2">{incoming.length===0?<p className="text-sm text-muted-foreground">No incoming offers yet.</p>:incoming.map(o=><OfferCard key={o.id} o={o} labels={labels} currency={currency} side={canTrade?"seller":"view"} busy={busy} onAccept={()=>act(`accept-${o.id}`,()=>reviewTransferBid(o.id,'accept'),'Bid accepted')} onReject={()=>act(`reject-${o.id}`,()=>reviewTransferBid(o.id,'reject'),'Bid rejected')} onCounter={()=>setCounter({offer:o,amount:o.amount,note:''})}/>)}</div></div>
        <div><h3 className="font-heading text-lg">Your bids</h3><div className="mt-3 space-y-2">{outgoing.length===0?<p className="text-sm text-muted-foreground">You have not submitted a bid.</p>:outgoing.map(o=><OfferCard key={o.id} o={o} labels={labels} currency={currency} side={canTrade?"buyer":"view"} busy={busy} onWithdraw={()=>act(`cancel-${o.id}`,()=>cancelTransferBid(o.id),'Bid withdrawn')} onCounterAccept={()=>act(`counter-accept-${o.id}`,()=>respondTransferCounter(o.id,'accept'),'Counteroffer accepted')} onCounterDecline={()=>act(`counter-decline-${o.id}`,()=>respondTransferCounter(o.id,'decline'),'Counteroffer declined')}/>)}</div></div>
      </div>}

      {tab==='wallet' && <div className="mt-5"><h3 className="font-heading text-lg flex items-center gap-2"><Wallet className="h-4 w-4 text-primary"/>Club Credit activity</h3><p className="mt-1 text-xs text-muted-foreground">Every reward, reservation outcome and completed transfer remains auditable.</p><div className="mt-3 space-y-1">{(ledgerQ.data||[]).map(l=><div key={l.id} className="flex items-center gap-3 border-b border-border/50 py-3 text-sm"><Coins className="h-4 w-4 text-primary"/><div className="flex-1"><p>{l.description||l.entry_type}</p><p className="text-[10px] text-muted-foreground">{new Date(l.created_at).toLocaleString()}</p></div><span className={Number(l.amount)>=0?'font-black text-green-400':'font-black text-red-400'}>{Number(l.amount)>=0?'+':''}{Number(l.amount).toLocaleString()} {currency}</span></div>)}</div></div>}
    </>}

    {bid && <Modal onClose={()=>setBid(null)}><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Transfer Bid</p><h3 className="mt-1 font-heading text-2xl">{bid.display_name}</h3><p className="text-sm text-muted-foreground">Current club: {bid.club_name||labels[bid.club_id]||bid.club_id}</p><div className="mt-3 grid grid-cols-2 gap-2"><Stat label="Market value" value={`${Number(bid.market_value).toLocaleString()} ${currency}`} />{bid.listing_id&&<Stat label="Asking price" value={`${Number(bid.asking_price).toLocaleString()} ${currency}`} primary />}</div><label className="mt-4 block text-xs font-bold text-muted-foreground">Your bid<input type="number" min="1" max={available} value={amount} onChange={e=>setAmount(e.target.value)} className={`${input} mt-1 w-full`} /></label><textarea value={note} onChange={e=>setNote(e.target.value)} className={`${input} mt-3 w-full`} rows="3" placeholder="Optional note to selling club"/><p className="mt-2 text-xs text-muted-foreground">Available: {available.toLocaleString()} {currency}. This amount will be reserved immediately.</p><div className="mt-4 flex gap-2"><button onClick={()=>setBid(null)} className="flex-1 rounded-lg border border-border px-4 py-2 text-sm font-bold">Cancel</button><button disabled={busy==='bid'||!amount||Number(amount)<=0||Number(amount)>available} onClick={async()=>{if(await act('bid',()=>placeTransferBid({tournamentId,windowId:openWindow.id,tournamentPlayerId:bid.tournament_player_id,toClubId:club.id,amount:Number(amount),note}),'Bid submitted'))setBid(null);}} className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground disabled:opacity-40">Submit bid</button></div></Modal>}

    {listing && <Modal onClose={()=>setListing(null)}><p className="text-xs font-black uppercase tracking-[.16em] text-primary">List Player</p><h3 className="mt-1 font-heading text-2xl">{listing.display_name}</h3><p className="text-sm text-muted-foreground">SKOR value {Number(listing.market_value).toLocaleString()} {currency}</p><label className="mt-4 block text-xs font-bold text-muted-foreground">Listing type<select value={listing.listingType} onChange={e=>setListing({...listing,listingType:e.target.value})} className={`${input} mt-1 w-full`}><option value="transfer">Permanent transfer</option></select></label><label className="mt-3 block text-xs font-bold text-muted-foreground">Asking price<input type="number" min="0" value={listing.askingPrice} onChange={e=>setListing({...listing,askingPrice:e.target.value})} className={`${input} mt-1 w-full`} /></label><label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={listing.negotiable} onChange={e=>setListing({...listing,negotiable:e.target.checked})}/> Negotiable</label><textarea value={listing.note} onChange={e=>setListing({...listing,note:e.target.value})} className={`${input} mt-3 w-full`} rows="3" placeholder="Optional market note"/><div className="mt-4 flex gap-2"><button onClick={()=>setListing(null)} className="flex-1 rounded-lg border border-border px-4 py-2 text-sm font-bold">Cancel</button><button disabled={!!busy} onClick={async()=>{if(await act('listing',()=>listTournamentPlayer({tournamentId,tournamentPlayerId:listing.tournament_player_id,listingType:listing.listingType,askingPrice:Number(listing.askingPrice||0),negotiable:listing.negotiable,note:listing.note,windowId:openWindow?.id||null}),'Player listed on transfer market'))setListing(null);}} className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground">Publish listing</button></div></Modal>}

    {counter && <Modal onClose={()=>setCounter(null)}><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Counteroffer</p><h3 className="mt-1 font-heading text-2xl">{counter.offer.player_name}</h3><p className="text-sm text-muted-foreground">Original bid {Number(counter.offer.amount).toLocaleString()} {currency}</p><label className="mt-4 block text-xs font-bold text-muted-foreground">Your counter price<input type="number" min="1" value={counter.amount} onChange={e=>setCounter({...counter,amount:e.target.value})} className={`${input} mt-1 w-full`} /></label><textarea value={counter.note} onChange={e=>setCounter({...counter,note:e.target.value})} className={`${input} mt-3 w-full`} rows="3" placeholder="Optional negotiation note"/><div className="mt-4 flex gap-2"><button onClick={()=>setCounter(null)} className="flex-1 rounded-lg border border-border px-4 py-2 text-sm font-bold">Cancel</button><button disabled={!!busy||Number(counter.amount)<=0} onClick={async()=>{if(await act('counter',()=>counterTransferBid(counter.offer.id,Number(counter.amount),counter.note),'Counteroffer sent'))setCounter(null);}} className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground">Send counter</button></div></Modal>}
  </section>;
}

function OfferCard({o,labels,currency,side,busy,onAccept,onReject,onCounter,onWithdraw,onCounterAccept,onCounterDecline}){
  const status=offerStatusLabel(o.status);
  return <div className="rounded-xl border border-border p-3"><div className="flex flex-wrap items-center gap-3"><ArrowRightLeft className="h-4 w-4 text-primary"/><div className="flex-1 min-w-[190px]"><p className="font-bold">{o.player_name}</p><p className="text-xs text-muted-foreground">{labels[o.from_club_id]||o.from_club_id} → {labels[o.to_club_id]||o.to_club_id}</p><p className="mt-1 text-[11px] font-bold text-muted-foreground">{status}</p>{o.status==='seller_accepted'&&<p className="text-[11px] text-muted-foreground">The player has been asked to accept on SKOR.</p>}</div><div className="text-right"><p className="font-black text-primary">{Number(o.amount).toLocaleString()} {currency}</p>{o.counter_amount&&<p className="text-xs font-black text-amber-400">Counter {Number(o.counter_amount).toLocaleString()} {currency}</p>}</div></div>
    {side==='seller'&&o.status==='submitted'&&<div className="mt-3 flex flex-wrap justify-end gap-2"><button disabled={!!busy} onClick={onReject} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-black text-red-400"><XCircle className="mr-1 inline h-4 w-4"/>Reject</button><button disabled={!!busy} onClick={onCounter} className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs font-black text-amber-400">Counter</button><button disabled={!!busy} onClick={onAccept} className="rounded-lg bg-primary px-3 py-2 text-xs font-black text-primary-foreground"><CheckCircle2 className="mr-1 inline h-4 w-4"/>Accept</button></div>}
    {side==='buyer'&&o.status==='seller_countered'&&<div className="mt-3 flex justify-end gap-2"><button disabled={!!busy} onClick={onCounterDecline} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-black text-red-400">Decline counter</button><button disabled={!!busy} onClick={onCounterAccept} className="rounded-lg bg-primary px-3 py-2 text-xs font-black text-primary-foreground">Accept {Number(o.counter_amount).toLocaleString()} {currency}</button></div>}
    {side==='buyer'&&['submitted','seller_countered'].includes(o.status)&&<div className="mt-2 text-right"><button disabled={!!busy} onClick={onWithdraw} className="rounded-lg border border-border px-2 py-1 text-[11px] font-black">Withdraw bid</button></div>}
  </div>;
}

function Modal({children,onClose}){return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={onClose}><div onClick={e=>e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl">{children}</div></div>}
function Stat({label,value,primary}) { return <div className="rounded-xl bg-secondary/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 font-heading text-lg ${primary?'text-primary':''}`}>{value}</p></div>; }
