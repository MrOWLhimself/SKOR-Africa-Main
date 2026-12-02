import { supabase } from '@/lib/supabase';

const unwrap = ({ data, error }) => { if (error) throw error; return data; };

export const fasuGovernanceService = {
  session: async () => unwrap(await supabase.auth.getSession()),
  edition: async (slug = 'cairo-2026') => unwrap(await supabase.from('fasu_games_editions').select('id,name,slug,status,public_status').eq('slug', slug).maybeSingle()),
  space: async (editionId) => unwrap(await supabase.from('competition_operation_spaces').select('id,name,slug,status,source_id').eq('source_type', 'fasu_edition').eq('source_id', editionId).maybeSingle()),
  overview: async (spaceId) => unwrap(await supabase.rpc('fasu_data_governance_overview', { p_operation_space_id: spaceId })),
  policy: async (spaceId) => unwrap(await supabase.from('competition_data_policies').select('*,data_rights_owners(owner_code,organization_name)').eq('operation_space_id', spaceId).eq('status', 'active').maybeSingle()),
  corrections: async (spaceId) => unwrap(await supabase.from('data_correction_requests').select('*').eq('operation_space_id', spaceId).order('created_at', { ascending: false }).limit(100)),
  exports: async (spaceId) => unwrap(await supabase.from('data_export_jobs').select('*').eq('operation_space_id', spaceId).order('requested_at', { ascending: false }).limit(30)),
  audit: async (spaceId) => unwrap(await supabase.from('data_governance_audit_log').select('id,actor_user_id,actor_role,action,entity_type,entity_id,reason,occurred_at').eq('operation_space_id', spaceId).order('occurred_at', { ascending: false }).limit(100)),
  sponsors: async (spaceId) => unwrap(await supabase.from('sponsor_inventory_items').select('*').eq('operation_space_id', spaceId).order('created_at', { ascending: false }).limit(100)),
  updateSponsorApproval: async (id, approvalStatus) => unwrap(await supabase.from('sponsor_inventory_items').update({ approval_status: approvalStatus }).eq('id', id).select('*').single()),
  requestExport: async (spaceId, format, includePrivate = false) => unwrap(await supabase.rpc('request_competition_data_export', { p_operation_space_id: spaceId, p_format: format, p_include_private: includePrivate })),
  generateExport: async (jobId) => unwrap(await supabase.rpc('generate_fasu_data_export', { p_job_id: jobId })),
  submitCorrection: async (payload) => unwrap(await supabase.from('data_correction_requests').insert(payload).select('*').single()),
  createSponsorPlacement: async (payload) => unwrap(await supabase.from('sponsor_inventory_items').insert(payload).select('*').single()),
};

export default fasuGovernanceService;
