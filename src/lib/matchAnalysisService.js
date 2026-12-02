import { supabase } from '@/lib/supabase';

const rpc = async (name, params={}) => { const { data, error } = await supabase.rpc(name, params); if (error) throw error; return data; };
export const matchAnalysisService = {
  listDefinitions: async () => { const { data, error } = await supabase.from('analysis_event_definitions').select('*').eq('active', true).eq('sport','FOOTBALL').order('sort_order'); if (error) throw error; return data || []; },
  startSession: ({ matchId, inputMode='PLAYER_ACTION', deviceId=null }) => rpc('phase6_start_analysis_session',{p_match_id:matchId,p_input_mode:inputMode,p_device_id:deviceId}),
  getPlayers: matchId => rpc('phase6_get_active_players',{p_match_id:matchId}),
  recent: (matchId,limit=80,before=null) => rpc('phase6_get_recent_analysis_events',{p_match_id:matchId,p_limit:limit,p_before:before}),
  syncBatch: ({matchId,events,sessionId=null,batchId=null}) => rpc('phase7_sync_analysis_events',{p_match_id:matchId,p_events:events,p_session_id:sessionId,p_batch_id:batchId||crypto.randomUUID()}),
  heartbeat: ({sessionId,pendingCount=0,syncState='ONLINE'}) => rpc('phase7_analysis_heartbeat',{p_session_id:sessionId,p_pending_count:pendingCount,p_sync_state:syncState}),
  reconcile: (matchId,since=null) => rpc('phase7_reconcile_analysis',{p_match_id:matchId,p_since:since}),
  syncDiagnostics: matchId => rpc('phase7_sync_diagnostics',{p_match_id:matchId}),
  update: (eventId,patch,reason='Analyst correction') => rpc('phase6_update_analysis_event',{p_event_id:eventId,p_patch:patch,p_reason:reason}),
  remove: (eventId,reason='Undo') => rpc('phase6_delete_analysis_event',{p_event_id:eventId,p_reason:reason}),
  linkOfficial: (analysisEventId,officialEventId) => rpc('phase6_link_analysis_official_event',{p_analysis_event_id:analysisEventId,p_official_event_id:officialEventId}),
  diagnostics: matchId => rpc('phase6_analysis_diagnostics',{p_match_id:matchId}),
  subscribe(matchId, handlers={}) {
    const channel = supabase.channel(`analysis-${matchId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'match_analysis_events',filter:`match_id=eq.${matchId}`},p=>handlers.onAnalysisEvent?.(p))
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'matches',filter:`id=eq.${matchId}`},p=>handlers.onMatch?.(p))
      .on('postgres_changes',{event:'*',schema:'public',table:'match_player_participation',filter:`match_id=eq.${matchId}`},p=>handlers.onParticipation?.(p))
      .on('postgres_changes',{event:'*',schema:'public',table:'match_assignments',filter:`match_id=eq.${matchId}`},p=>handlers.onAssignment?.(p))
      .subscribe(status=>handlers.onStatus?.(status));
    return () => supabase.removeChannel(channel);
  }
};
