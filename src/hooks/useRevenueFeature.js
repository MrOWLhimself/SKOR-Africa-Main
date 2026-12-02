import { useQuery } from '@tanstack/react-query';
import { revenueControl } from '@/lib/revenueControl';

export function useRevenueFeature(featureKey, options = {}) {
  return useQuery({
    queryKey: ['revenue-entitlement', featureKey, options.entity_type, options.entity_id],
    queryFn: () => revenueControl.entitlement(featureKey, { ...options, record: false }),
    enabled: !!featureKey,
    staleTime: 30_000,
    retry: false,
  });
}

