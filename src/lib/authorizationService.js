import { supabase } from '@/lib/supabase';

export const EMPTY_ACCESS_CONTEXT = Object.freeze({
  global_role: 'fan',
  competitions: [],
  clubs: [],
  matches: [],
  player: null,
});

export async function getMyAccessContexts() {
  const { data, error } = await supabase.rpc('get_my_access_contexts');
  if (error) throw error;
  return { ...EMPTY_ACCESS_CONTEXT, ...(data || {}) };
}

export async function explainMyPermission(permission, context = {}) {
  const { data, error } = await supabase.rpc('explain_my_permission', {
    p_permission: permission,
    p_competition_id: context.competitionId || null,
    p_club_id: context.clubId || null,
    p_match_id: context.matchId || null,
  });
  if (error) throw error;
  return data;
}

export async function diagnoseUserAccess(userId) {
  const { data, error } = await supabase.rpc('diagnose_user_access', { p_user_id: userId });
  if (error) throw error;
  return data;
}

export async function assignMatchOfficial(input) {
  const { data, error } = await supabase.rpc('assign_match_official', {
    p_match_id: input.matchId,
    p_role: input.role,
    p_user_id: input.userId || null,
    p_email: input.email || null,
    p_full_name: input.fullName || null,
    p_notes: input.notes || null,
    p_replacement_reason: input.replacementReason || null,
  });
  if (error) throw error;
  return data;
}

export function contextKey(type, id) {
  return `${type}:${id}`;
}

export function hasContextPermission(context, permission) {
  const permissions = Array.isArray(context?.permissions)
    ? context.permissions
    : Array.isArray(context?.permissions?.items)
      ? context.permissions.items
      : [];
  return permissions.includes('*') || permissions.includes(permission);
}

