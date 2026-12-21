import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleDollarSign, Loader2, Save, ShieldCheck } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { revenueControl } from '@/lib/revenueControl';
import { toast } from 'sonner';

const money = minor => `₦${(Number(minor || 0) / 100).toLocaleString('en-NG')}`;
const productNames = { competition_os: 'Competition operating system', player_intelligence: 'Verified player intelligence', transactions: 'Transactions', sponsorship: 'Sponsorship measurement', individual: 'Player and fan plans' };

export default function AdminRevenueControl() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['revenue-admin-config'], queryFn: () => revenueControl.config(true) });
  const save = useMutation({ mutationFn: revenueControl.adminSave, onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['revenue-admin-config'] }); await qc.invalidateQueries({ queryKey: ['revenue-entitlement'] }); toast.success('Revenue control updated'); }, onError: error => toast.error(error.message) });
  if (isLoading) return <div className="p-8 text-muted-foreground">Loading revenue controls...</div>;
  const settings = data?.settings || {};
  const groups = Object.groupBy ? Object.groupBy(data?.features || [], feature => feature.revenue_product) : (data?.features || []).reduce((all, feature) => { (all[feature.revenue_product] ||= []).push(feature); return all; }, {});
  return <div className="space-y-6">
    <section className="rounded-2xl border border-primary/20 bg-primary/[.04] p-5"><div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between"><div className="flex gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><CircleDollarSign/></div><div><h3 className="text-xl font-black">Revenue master control</h3><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Turn the commercial system on only after plans, prices and Paystack are ready. When this switch is off, paid feature checks allow access.</p></div></div><div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"><span className="text-sm font-bold">{settings.revenue_system_enabled === 'true' ? 'Revenue live' : 'Revenue off'}</span><Switch checked={settings.revenue_system_enabled === 'true'} onCheckedChange={value => save.mutate({ settings: { revenue_system_enabled: value } })}/></div></div><div className="mt-4 flex items-center justify-between rounded-xl border border-border/60 bg-card/60 p-4"><div><p className="text-sm font-bold">Paystack subscription checkout</p><p className="text-xs text-muted-foreground">Allow users to purchase plans from the pricing page.</p></div><Switch checked={settings.subscription_checkout_enabled === 'true'} onCheckedChange={value => save.mutate({ settings: { subscription_checkout_enabled: value } })}/></div></section>

    <Tabs defaultValue="features"><TabsList><TabsTrigger value="features">Feature gates</TabsTrigger><TabsTrigger value="plans">Plans and prices</TabsTrigger><TabsTrigger value="fees">Transaction fees</TabsTrigger></TabsList>
      <TabsContent value="features" className="space-y-5 pt-4">{Object.entries(groups).filter(([key]) => !['transactions'].includes(key)).map(([key, features]) => <section key={key} className="rounded-2xl border border-border bg-card p-5"><h3 className="font-black">{productNames[key] || key}</h3><div className="mt-3 divide-y divide-border/50">{features.map(feature => <FeatureRow key={feature.feature_key} feature={feature} save={save}/>)}</div></section>)}</TabsContent>
      <TabsContent value="plans" className="grid gap-4 pt-4 lg:grid-cols-3">{(data?.plans || []).map(plan => <PlanEditor key={plan.code} plan={plan} save={save}/>)}</TabsContent>
      <TabsContent value="fees" className="space-y-4 pt-4">{(data?.features || []).filter(feature => !feature.requires_subscription && feature.price_minor > 0).map(feature => <FeeEditor key={feature.feature_key} feature={feature} save={save}/>)}</TabsContent>
    </Tabs>
    {save.isPending && <div className="fixed bottom-5 right-5 flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm shadow-xl"><Loader2 className="h-4 w-4 animate-spin"/> Saving</div>}
  </div>;
}

function FeatureRow({ feature, save }) {
  const [plans, setPlans] = useState(feature.allowed_plans || []);
  const togglePlan = code => setPlans(current => current.includes(code) ? current.filter(item => item !== code) : [...current, code]);
  return <div className="py-4"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><p className="font-bold">{feature.name}</p><p className="mt-1 text-xs text-muted-foreground">{feature.description}</p><div className="mt-3 flex flex-wrap gap-2">{['starter','pro','elite'].map(code => <button key={code} onClick={() => togglePlan(code)} className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase ${plans.includes(code) ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>{code}</button>)}<Button size="sm" variant="ghost" className="h-7" onClick={() => save.mutate({ feature: { feature_key: feature.feature_key, allowed_plans: plans } })}><Save className="mr-1 h-3 w-3"/>Plans</Button></div></div><div className="flex gap-4"><label className="flex items-center gap-2 text-xs">Subscription <Switch checked={feature.requires_subscription} onCheckedChange={value => save.mutate({ feature: { feature_key: feature.feature_key, requires_subscription: value } })}/></label><label className="flex items-center gap-2 text-xs">Enabled <Switch checked={feature.is_enabled} onCheckedChange={value => save.mutate({ feature: { feature_key: feature.feature_key, is_enabled: value } })}/></label></div></div></div>;
}

function PlanEditor({ plan, save }) {
  const [monthly, setMonthly] = useState(Number(plan.monthly_price_minor || 0) / 100);
  const [annual, setAnnual] = useState(Number(plan.annual_price_minor || 0) / 100);
  return <section className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between"><div><p className="text-xs font-black uppercase text-primary">{plan.code}</p><h3 className="text-2xl font-black">{plan.name}</h3></div><ShieldCheck className="text-primary"/></div><p className="mt-2 text-sm text-muted-foreground">{plan.description}</p><div className="mt-5 space-y-3"><label className="text-xs text-muted-foreground">Monthly price (₦)<Input type="number" value={monthly} onChange={event => setMonthly(event.target.value)} className="mt-1"/></label><label className="text-xs text-muted-foreground">Annual price (₦)<Input type="number" value={annual} onChange={event => setAnnual(event.target.value)} className="mt-1"/></label><Button className="w-full" onClick={() => save.mutate({ plan: { code: plan.code, monthly_price_minor: Math.round(Number(monthly || 0) * 100), annual_price_minor: Math.round(Number(annual || 0) * 100) } })}>Save prices</Button></div><p className="mt-3 text-xs text-muted-foreground">Current: {money(plan.monthly_price_minor)} monthly</p></section>;
}

function FeeEditor({ feature, save }) {
  const [percent, setPercent] = useState(Number(feature.price_minor || 0) / 100);
  return <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 md:flex-row md:items-center"><div className="flex-1"><p className="font-black">{feature.name}</p><p className="text-xs text-muted-foreground">{feature.description}</p></div><label className="text-xs text-muted-foreground">Platform fee (%)<Input type="number" min="0" step="0.1" value={percent} onChange={event => setPercent(event.target.value)} className="mt-1 w-32"/></label><Switch checked={feature.is_enabled} onCheckedChange={value => save.mutate({ feature: { feature_key: feature.feature_key, is_enabled: value } })}/><Button onClick={() => save.mutate({ feature: { feature_key: feature.feature_key, price_minor: Math.round(Number(percent || 0) * 100) } })}>Save fee</Button></section>;
}
