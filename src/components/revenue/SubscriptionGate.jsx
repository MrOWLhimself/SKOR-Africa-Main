import React from 'react';
import { Link } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useRevenueFeature } from '@/hooks/useRevenueFeature';

export default function SubscriptionGate({ feature, entityType, entityId, children, title = 'Subscription required' }) {
  const { data, isLoading } = useRevenueFeature(feature, { entity_type: entityType, entity_id: entityId });
  if (isLoading) return <div className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">Checking access...</div>;
  if (data?.allowed !== false) return children;
  return <div className="rounded-2xl border border-primary/25 bg-primary/[.04] p-6 text-center"><LockKeyhole className="mx-auto h-7 w-7 text-primary"/><h3 className="mt-3 text-lg font-black">{title}</h3><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">This tool is part of SKOR’s paid operating features. Subscribe or upgrade your plan to continue.</p><Link to={`/pricing?feature=${encodeURIComponent(feature)}`} className="mt-5 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-black text-black">View plans</Link></div>;
}

