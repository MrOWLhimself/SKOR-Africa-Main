import { supabase } from '@/lib/supabase';

async function invoke(name, body = {}) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Request failed');
  return data?.data ?? data;
}

export const clubBillingService = {
  overview: (clubId) => invoke('club-billing-v7210', { action: 'overview', club_id: clubId }),
  quote: (clubId, targetPlan) => invoke('club-billing-v7210', { action: 'quote', club_id: clubId, target_plan: targetPlan }),
  cancel: (clubId, reason = '') => invoke('club-billing-v7210', { action: 'cancel', club_id: clubId, reason }),
  resume: (clubId) => invoke('club-billing-v7210', { action: 'resume', club_id: clubId }),
  checkout: async (clubId, productCode, callbackUrl) => {
    const { data, error } = await supabase.functions.invoke('paystack-init', {
      body: { payment_type: 'club_billing', club_id: clubId, product_code: productCode, callback_url: callbackUrl },
    });
    if (error) throw error;
    if (data?.success === false) throw new Error(data.error || 'Checkout failed');
    return data;
  },
};
