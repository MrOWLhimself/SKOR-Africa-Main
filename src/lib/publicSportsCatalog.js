import { supabase } from '@/lib/supabase';

export async function getPublicSportsRows(entity, filters = {}, limit = 100) {
  const p_filters = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ''));
  const { data, error } = await supabase.rpc('get_public_sports_catalog', {
    p_entity: entity,
    p_filters,
    p_limit: Math.min(Math.max(Number(limit) || 100, 1), 5000),
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getPublicSportsRow(entity, filters = {}) {
  return (await getPublicSportsRows(entity, filters, 1))[0] || null;
}

export async function submitPublicContactRequest(payload) {
  const { data, error } = await supabase.rpc('submit_public_contact_request', {
    p_target_type: payload.targetType,
    p_target_id: payload.targetId,
    p_sender_name: payload.senderName,
    p_sender_email: payload.senderEmail,
    p_sender_phone: payload.senderPhone || null,
    p_subject: payload.subject,
    p_message: payload.message,
    p_consent_to_contact: payload.consentToContact === true,
  });
  if (error) throw error;
  return data;
}
