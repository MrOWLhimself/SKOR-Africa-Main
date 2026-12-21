import { supabase } from '@/lib/supabase';

async function call(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('revenue-control-v1', { body: { action, ...payload } });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Revenue service request failed');
  return data?.data;
}

export const revenueControl = {
  config: (includeAll = false) => call('config', includeAll === true ? { include_all: true } : {}),
  myPlans: () => call('my_plans'),
  entitlement: (feature_key, options = {}) => call('entitlement', { feature_key, ...options }),
  adminSave: (payload) => call('admin_save', payload),
  subscribe: (plan_code, billing_cycle, callback_url) => call('subscribe', { plan_code, billing_cycle, callback_url }),
  verify: (reference) => call('verify_subscription', { reference }),
};

export async function requireRevenueFeature(featureKey, options = {}) {
  const result = await revenueControl.entitlement(featureKey, options);
  if (!result?.allowed) {
    const error = new Error(result?.reason === 'sign_in_required' ? 'Sign in to use this feature.' : result?.reason === 'plan_upgrade_required' ? 'Your current plan does not include this feature.' : 'An active subscription is required for this feature.');
    error.code = result?.reason || 'subscription_required';
    error.entitlement = result;
    throw error;
  }
  return result;
}

