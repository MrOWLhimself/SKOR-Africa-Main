import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { getClubNames, offerStatusLabel, respondPlayerTransfer } from '@/lib/tournamentTransferService';

export default function PlayerTransferConsent() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy,setBusy]=useState('');
  const { data: offers = [], isLoading } = useQuery({
    queryKey: ['player-transfer-consent', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('tournament_transfer_offers').select('*').eq('player_user_id', user.id).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id,
  });
  const clubIds=useMemo(()=>[...new Set(offers.flatMap(o=>[o.from_club_id,o.to_club_id]).filter(Boolean))],[offers]);
  const clubsQ=useQuery({queryKey:['player-transfer-consent-clubs',...clubIds],queryFn:()=>getClubNames(clubIds),enabled:clubIds.length>0});
  const clubs=clubsQ.data||{};
  const actionable = offers.filter(o => o.player_consent_status === 'pending' && ['accepted','waived'].includes(o.selling_club_status));

  const act = async (offerId, decision) => {
    setBusy(offerId+decision);
    try {
      await respondPlayerTransfer(offerId, decision);
      toast.success(decision === 'accept' ? 'Transfer consent accepted. The organizer can now complete the transfer.' : 'Transfer declined and the buying club reservation has been released.');
      qc.invalidateQueries({ queryKey: ['player-transfer-consent', user?.id] });
      qc.invalidateQueries({ queryKey: ['player-transfer-pending', user?.id] });
    } catch (e) { toast.error(e.message || 'Could not record transfer decision'); }
    finally { setBusy(''); }
  };

  if(!user) return <div className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="font-heading text-3xl">Sign in to review transfers</h1></div>;

  return <div className="mx-auto max-w-4xl px-4 py-10">
    <p className="text-xs font-black uppercase tracking-[.18em] text-primary">Player Transfers</p>
    <h1 className="mt-1 font-heading text-4xl">Transfer Consent</h1>
    <p className="mt-2 text-sm text-muted-foreground">Your tournament registration cannot move until you accept an agreed transfer. Previous match statistics stay with your old club spell and remain part of your SKOR career record.</p>

    <div className="mt-8 space-y-4">
      {isLoading && <p className="text-sm text-muted-foreground">Loading transfer offers…</p>}
      {!isLoading && actionable.length === 0 && <div className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No transfer is waiting for your consent.</div>}
      {actionable.map(o => <article key={o.id} className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-xl bg-primary/10 p-3"><ArrowRightLeft className="h-5 w-5 text-primary"/></div>
          <div className="flex-1 min-w-[220px]"><h2 className="font-heading text-xl">{o.player_name}</h2><p className="text-sm text-muted-foreground">{clubs[o.from_club_id]||o.from_club_id} → {clubs[o.to_club_id]||o.to_club_id}</p><p className="mt-1 font-black text-primary">Transfer value: {Number(o.amount).toLocaleString()} Club Credits</p></div>
          <button disabled={!!busy} onClick={()=>act(o.id,'decline')} className="rounded-lg border border-red-500/30 px-4 py-2 text-sm font-black text-red-400 disabled:opacity-40"><XCircle className="mr-1 inline h-4 w-4"/>Decline</button>
          <button disabled={!!busy} onClick={()=>act(o.id,'accept')} className="rounded-lg bg-primary px-4 py-2 text-sm font-black text-primary-foreground disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-4 w-4"/>Accept transfer</button>
        </div>
      </article>)}
    </div>

    {offers.filter(o => o.player_consent_status !== 'pending').length > 0 && <div className="mt-8"><h2 className="font-heading text-xl">Decision History</h2><div className="mt-3 space-y-2">{offers.filter(o => o.player_consent_status !== 'pending').slice(0,20).map(o=><div key={o.id} className="rounded-xl bg-secondary/50 p-3 text-sm"><strong>{o.player_name}</strong><span className="ml-2 text-muted-foreground">{clubs[o.from_club_id]||o.from_club_id} → {clubs[o.to_club_id]||o.to_club_id} · {offerStatusLabel(o.status)}</span></div>)}</div></div>}
  </div>;
}
