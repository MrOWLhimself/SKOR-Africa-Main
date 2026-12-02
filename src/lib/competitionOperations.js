import { supabase } from '@/lib/supabase';

export async function resolveOperationSpace({ sourceType, sourceId, slug }) {
  let q = supabase.from('competition_operation_spaces').select('*').in('status',['draft','registration','accreditation','live']);
  if (slug) q = q.eq('slug', slug);
  else q = q.eq('source_type', sourceType).eq('source_id', sourceId);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data;
}

export async function listOperationSpaces() {
  const { data, error } = await supabase.from('competition_operation_spaces').select('*').in('status',['draft','registration','accreditation','live']).order('name');
  if (error) throw error;
  return data || [];
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Authentication required');
  return { Authorization: `Bearer ${token}` };
}

export async function operationsAction(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('competition-operations', {
    body: { action, ...payload },
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Competition operations request failed');
  return data?.data ?? data;
}

export async function fieldAction(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('competition-field-operations', {
    body: { action, ...payload },
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Field operations request failed');
  return data?.data ?? data;
}

export async function uploadParticipantFile({ operationSpaceId, organizationId, file }) {
  const headers = await authHeaders();
  const fd = new FormData();
  fd.append('operation_space_id', operationSpaceId);
  if (organizationId) fd.append('organization_id', organizationId);
  fd.append('file', file);
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL || 'https://cqnvtzzenifzeojeotcx.supabase.co'}/functions/v1/competition-operations?action=upload_import`, {
    method: 'POST', headers, body: fd,
  });
  const json = await res.json().catch(()=>({}));
  if (!res.ok || json?.success === false) throw new Error(json?.error || `Import failed (${res.status})`);
  return json?.data ?? json;
}

export async function downloadParticipantTemplate({ operationSpaceId, format='xlsx' }) {
  const headers = await authHeaders();
  const base = import.meta.env.VITE_SUPABASE_URL || 'https://cqnvtzzenifzeojeotcx.supabase.co';
  const res = await fetch(`${base}/functions/v1/competition-import-template?operation_space_id=${encodeURIComponent(operationSpaceId)}&format=${encodeURIComponent(format)}`, { headers });
  if (!res.ok) {
    const e = await res.json().catch(()=>({}));
    throw new Error(e?.error || 'Unable to download participant template');
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^";]+)"?/i);
  const name = match?.[1] || `SKOR-participant-import.${format}`;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = href; a.download = name; a.click();
  setTimeout(()=>URL.revokeObjectURL(href), 1000);
}

export async function getOperationParticipants(spaceId) {
  const { data, error } = await supabase.from('competition_participants')
    .select('*, sport_people(*), sport_organizations(*), competition_participant_sports(*)')
    .eq('operation_space_id', spaceId).order('created_at', { ascending:false });
  if (error) throw error;
  return data || [];
}

export async function getEntitlementTypes(spaceId) {
  const { data, error } = await supabase.from('competition_entitlement_types').select('*').eq('operation_space_id',spaceId).order('name');
  if (error) throw error; return data || [];
}

export async function getEntitlements(spaceId) {
  const { data, error } = await supabase.from('competition_entitlements')
    .select('*, competition_entitlement_types(*)').eq('operation_space_id',spaceId).order('created_at',{ascending:false});
  if (error) throw error; return data || [];
}

export async function getCredentials(spaceId) {
  const { data, error } = await supabase.from('competition_credentials').select('*').eq('operation_space_id',spaceId).order('issued_at',{ascending:false});
  if (error) throw error; return data || [];
}

export async function ensureOperationSpace({ sourceType, sourceId }) {
  const existing = await resolveOperationSpace({ sourceType, sourceId });
  if (existing) return existing;
  let source = null;
  if (sourceType === 'multi_sport_game') {
    const { data, error } = await supabase.from('multi_sport_games').select('*').eq('id',sourceId).single();
    if (error) throw error; source = data;
  } else if (sourceType === 'competition') {
    const { data, error } = await supabase.from('competitions').select('*').eq('id',sourceId).single();
    if (error) throw error; source = data;
  } else if (sourceType === 'tournament') {
    const { data, error } = await supabase.from('tournaments').select('*').eq('id',sourceId).single();
    if (error) throw error; source = data;
  } else throw new Error('Unsupported competition source type');
  const { data: userData } = await supabase.auth.getUser();
  const payload = {
    source_type: sourceType, source_id: sourceId, name: source.name, short_name: source.short_name || null,
    slug: `${source.slug || source.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-operations`, logo_url: source.logo_url || null,
    start_date: source.start_date || null, end_date: source.end_date || null, timezone: 'Africa/Lagos', status: 'registration', created_by: userData?.user?.id || null,
    settings: { modules: { participants:true, accreditation:true, credentials:true, checkin:true, access:true, entitlements:true, offline:true, reports:true } }
  };
  const { data, error } = await supabase.from('competition_operation_spaces').insert(payload).select('*').single();
  if (error) throw error; return data;
}
