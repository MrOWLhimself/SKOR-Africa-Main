import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { clubSubscriptionService } from '@/lib/clubSubscriptionService';
import { useAuth } from '@/lib/AuthContext';

const money = minor => minor == null ? 'Custom' : `₦${(Number(minor) / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
const labels = {
  squad_management: 'Permanent club teams and squad management',
  competition_participation: 'Competition participation and official records',
  external_records: 'External competition and match records',
  analysis: 'Match analysis and player reviews',
  newsroom: 'Club newsroom publishing workflow',
  growth: 'Club growth dashboard',
  player_development: 'Player development workspace',
  advanced_analytics: 'Advanced club analytics',
  enterprise_support: 'Enterprise support and commercial setup',
};

export default function ClubPricingPlans() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const clubId = params.get('club_id') || '';
  const requestedPlan = (params.get('plan') || '').replace('-', '_');
  const reference = params.get('reference') || params.get('trxref') || '';
  const processing = params.get('subscription') === 'processing' || !!reference;
  const [busy, setBusy] = useState('');
  const { data: plans = [], isLoading } = useQuery({ queryKey: ['club-subscription-plans'], queryFn: clubSubscriptionService.plans });
  const { data: entitlement, refetch } = useQuery({
    queryKey: ['club-entitlement-v729', clubId, user?.id],
    queryFn: () => clubSubscriptionService.entitlement(clubId),
    enabled: !!clubId && !!user,
    refetchInterval: processing ? 2500 : false,
  });

  useEffect(() => {
    if (!processing) return;
    toast.message(reference ? 'Payment return received. SKOR is verifying the transaction with Paystack.' : 'Payment return received. Waiting for Paystack confirmation.');
  }, [processing, reference]);
  useEffect(() => {
    if (!processing || !reference || !clubId || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const result = await clubSubscriptionService.verify(reference, clubId);
        if (cancelled) return;
        if (result?.success) {
          await refetch();
          qc.invalidateQueries({ queryKey: ['club-platform-v729', clubId] });
        }
      } catch (error) {
        if (!cancelled) toast.error(error?.message || 'Payment verification is still pending');
      }
    })();
    return () => { cancelled = true; };
  }, [processing, reference, clubId, user?.id, qc, refetch]);
  useEffect(() => {
    if (!processing || !entitlement?.is_paid) return;
    toast.success(`${String(entitlement.plan_key || '').replaceAll('_', ' ')} is active.`);
    qc.invalidateQueries({ queryKey: ['club-platform-v729', clubId] });
    const next = new URL(window.location.href);
    next.searchParams.delete('reference'); next.searchParams.delete('trxref'); next.searchParams.delete('subscription');
    window.history.replaceState({}, '', `${next.pathname}${next.search}`);
  }, [processing, entitlement?.is_paid, entitlement?.plan_key, clubId, qc]);

  async function checkout(plan) {
    if (!clubId) { toast.error('Open pricing from a club workspace so SKOR knows which club to upgrade.'); return; }
    if (!user) { window.location.href = `/login?next=${encodeURIComponent(`/pricing?surface=club&club_id=${clubId}&plan=${plan.code}`)}`; return; }
    setBusy(plan.code);
    try {
      const callback = `${window.location.origin}/club-pro/welcome?club_id=${encodeURIComponent(clubId)}&plan=${encodeURIComponent(plan.code)}`;
      const result = await clubSubscriptionService.checkout(clubId, plan.code, callback);
      window.location.href = result.authorization_url;
    } catch (error) { toast.error(error?.message || 'Checkout could not be opened'); }
    finally { setBusy(''); }
  }

  const ordered = useMemo(() => plans.slice().sort((a,b) => Number(a.display_order)-Number(b.display_order)), [plans]);
  if (isLoading) return <div className="min-h-[60vh] grid place-items-center"><Loader2 className="animate-spin text-primary" /></div>;
  return <div className="min-h-screen bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.12),transparent_30%)] px-4 py-14">
    <div className="mx-auto max-w-7xl">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-black uppercase tracking-[.22em] text-primary">SKOR Club plans</p>
        <h1 className="mt-4 font-heading text-5xl sm:text-7xl">Build the club record beyond one competition.</h1>
        <p className="mt-4 text-muted-foreground">Basic remains free. Paid club tools activate after SKOR verifies the Paystack transaction. Webhook delivery is backed up by secure return verification.</p>
        {entitlement?.is_paid && <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary"><ShieldCheck size={16} /> Active {String(entitlement.plan_key).replaceAll('_',' ')}</div>}
      </div>
      <div className="mt-10 grid gap-5 lg:grid-cols-4">
        {ordered.map(plan => {
          const current = entitlement?.plan_key === plan.code;
          const highlighted = plan.code === (requestedPlan || 'club_pro');
          const enterprise = plan.code === 'club_enterprise';
          const basic = plan.code === 'club_basic';
          return <article key={plan.code} className={`relative flex flex-col rounded-3xl border bg-card p-6 ${highlighted ? 'border-primary shadow-[0_0_60px_rgba(191,254,0,.08)]' : 'border-border'}`}>
            <p className="text-xs font-black uppercase tracking-wider text-primary">{plan.name}</p>
            <div className="mt-5"><span className="text-4xl font-black">{money(plan.monthly_price_minor)}</span>{plan.monthly_price_minor != null && <span className="text-sm text-muted-foreground"> / month</span>}</div>
            <ul className="mt-6 flex-1 space-y-3">{(plan.features || []).map(key => <li key={key} className="flex gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{labels[key] || key.replaceAll('_',' ')}</li>)}</ul>
            {enterprise ? <Link to={`/contact?subject=enterprise-club${clubId ? `&club_id=${encodeURIComponent(clubId)}` : ''}`} className="mt-7 rounded-xl border border-primary/30 px-5 py-3 text-center font-black text-primary hover:bg-primary hover:text-black">Contact SKOR</Link>
            : basic ? <button disabled className="mt-7 w-full rounded-xl border border-border px-5 py-3 font-black text-muted-foreground">{current || !entitlement?.is_paid ? 'Free plan' : 'Basic'}</button>
            : <button disabled={busy===plan.code || current} onClick={() => checkout(plan)} className="mt-7 w-full rounded-xl bg-primary px-5 py-3 font-black text-black disabled:cursor-not-allowed disabled:opacity-50">{busy===plan.code ? 'Opening Paystack...' : current ? 'Current plan' : `Choose ${plan.name}`}</button>}
          </article>;
        })}
      </div>
      <div className="mt-9 flex justify-center gap-5 text-sm text-muted-foreground"><Link to="/clubs" className="hover:text-primary">Browse clubs</Link>{clubId && <button onClick={() => refetch()} className="hover:text-primary">Refresh entitlement</button>}</div>
    </div>
  </div>;
}
