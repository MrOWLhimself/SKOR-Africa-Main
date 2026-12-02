import { supabase } from '@/lib/supabaseClient';

async function call(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('competition-sync-manager-v1', { body: { action, ...payload } });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Competition sync request failed');
  return data?.data ?? data;
}

export const competitionSyncManager = {
  list: () => call('list'),
  saveSource: (source) => call('save_source', { source }),
  setSecret: (source_id, secret_key, secret_value) => call('set_secret', { source_id, secret_key, secret_value }),
  setStatus: (source_id, status) => call('set_status', { source_id, status }),
  test: (source_id) => call('test', { source_id }),
  preview: (source_id) => call('preview', { source_id }),
  localTeams: (source_id) => call('local_teams', { source_id }),
  mapTeam: (source_id, external_id, local_team_id) => call('map_team', { source_id, external_id, local_team_id }),
  syncNow: (source_id) => call('sync_now', { source_id }),
  resolveIssue: (issue_id, status = 'RESOLVED', note = '') => call('resolve_issue', { issue_id, status, note }),
};
