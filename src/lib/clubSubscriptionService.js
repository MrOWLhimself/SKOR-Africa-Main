import { supabase } from '@/lib/supabase';

export const clubSubscriptionService = {
  async plans() {
    const { data, error } = await supabase
      .from('club_subscription_plans')
      .select('code,name,monthly_price_minor,currency,checkout_enabled,features,display_order,is_active')
      .eq('is_active', true)
      .order('display_order');
    if (error) throw error;
    return data || [];
  },
  async entitlement(clubId) {
    const { data, error } = await supabase.rpc('get_club_entitlement_capabilities', { p_club_id: clubId });
    if (error) throw error;
    return data;
  },

  async verify(reference, clubId) {
    const { data, error } = await supabase.functions.invoke('paystack-verify-club', {
      body: { reference, club_id: clubId },
    });
    if (error) throw error;
    if (data?.success === false) throw new Error(data.error || 'Club subscription verification failed');
    return data;
  },
  async checkout(clubId, planCode, callbackUrl) {
    const { data, error } = await supabase.functions.invoke('paystack-init', {
      body: {
        payment_type: 'club_subscription',
        club_id: clubId,
        plan_code: planCode,
        callback_url: callbackUrl,
      },
    });
    if (error) throw error;
    if (data?.success === false) throw new Error(data.error || 'Club subscription checkout failed');
    return data;
  },
};
