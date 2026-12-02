import { supabase } from '@/lib/supabase';

const clean = (value) => String(value || '').trim();
export function campaignUrl(link) {
  const url = new URL(link.destination_path || '/organizers', 'https://skor.africa');
  url.searchParams.set('ref', link.code);
  url.searchParams.set('utm_source', link.utm_source || 'organizer_referral');
  url.searchParams.set('utm_medium', link.utm_medium || 'referral');
  url.searchParams.set('utm_campaign', link.utm_campaign || link.code);
  return url.toString();
}
export async function bookOrganizerDemo(form) {
  const params = new URLSearchParams(window.location.search);
  const payload = { ...form, full_name: clean(form.full_name), email: clean(form.email).toLowerCase(), phone: clean(form.phone), source_path: window.location.pathname, utm_source: params.get('utm_source'), utm_medium: params.get('utm_medium'), utm_campaign: params.get('utm_campaign'), referral_code: params.get('ref') };
  const { error } = await supabase.from('organizer_demo_requests').insert(payload);
  if (error) throw error;
  return payload;
}
export async function createCampaignLink(userId, values) {
  const code = clean(values.code || values.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  const { data, error } = await supabase.from('organizer_campaign_links').insert({ owner_user_id: userId, name: clean(values.name), code: `${code}-${Math.random().toString(36).slice(2, 6)}`, destination_path: values.destination_path || '/organizers', utm_campaign: clean(values.utm_campaign || values.name) }).select().single();
  if (error) throw error;
  return data;
}
export async function getOrganizerGrowth(userId) {
  const [{ data: links, error: linkError }, { data: referrals }, { data: commissions }, { data: followups }] = await Promise.all([
    supabase.from('organizer_campaign_links').select('*').eq('owner_user_id', userId).order('created_at', { ascending: false }),
    supabase.from('growth_referral_codes').select('*').eq('owner_user_id', userId).order('created_at', { ascending: false }),
    supabase.from('growth_commission_ledger').select('*').eq('beneficiary_user_id', userId).order('created_at', { ascending: false }),
    supabase.from('organizer_followup_queue').select('*').eq('user_id', userId).order('scheduled_for'),
  ]);
  if (linkError) throw linkError;
  return { links: links || [], referrals: referrals || [], commissions: commissions || [], followups: followups || [] };
}

