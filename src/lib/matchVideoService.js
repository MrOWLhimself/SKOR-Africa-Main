import { supabase } from '@/lib/supabase';

const rpc = async (name, params) => {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
};

export const extractYouTubeId = value => {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.hostname === 'youtu.be') return url.pathname.slice(1).split('/')[0];
    if (url.hostname.includes('youtube.com')) {
      if (url.pathname.startsWith('/shorts/')) return url.pathname.split('/')[2] || '';
      if (url.pathname.startsWith('/embed/')) return url.pathname.split('/')[2] || '';
      if (url.pathname.startsWith('/live/')) return url.pathname.split('/')[2] || '';
      return url.searchParams.get('v') || '';
    }
  } catch { return value.length === 11 ? value : ''; }
  return '';
};

export const matchVideoService = {
  // Public: the match video and its key moments (goals, cards, penalties) with the second to jump to.
  moments: matchId => rpc('skor_match_video_moments', { p_match_id: String(matchId) }),
  // Organiser: one YouTube link plus where kick-off and the second half start in the video (seconds).
  setMatchVideo: ({ matchId, url, kickoffSeconds = 0, secondHalfSeconds = null, title = null }) => rpc('skor_set_match_video', {
    p_match_id: String(matchId), p_url: url || null, p_kickoff_seconds: Number(kickoffSeconds) || 0,
    p_second_half_seconds: secondHalfSeconds == null || secondHalfSeconds === '' ? null : Number(secondHalfSeconds), p_title: title,
  }),
  async listSources(matchId) {
    const { data, error } = await supabase.from('match_video_sources').select('*').eq('match_id', matchId).eq('is_enabled', true).order('is_primary', { ascending:false }).order('created_at', { ascending:false });
    if (error) throw error;
    return data || [];
  },
  saveSource: ({matchId,sourceUrl,title,isPrimary=true,startOffset=0}) => rpc('save_match_video_source', {
    p_match_id:matchId,p_source_url:sourceUrl,p_provider_video_id:extractYouTubeId(sourceUrl),p_title:title||null,p_is_primary:isPrimary,p_match_start_offset_seconds:Number(startOffset)||0,
  }),
  async listSyncPoints(matchId, sourceId) {
    let q=supabase.from('match_video_sync_points').select('*').eq('match_id',matchId).order('match_minute').order('match_second');
    if(sourceId) q=q.eq('video_source_id',sourceId);
    const {data,error}=await q; if(error) throw error; return data||[];
  },
  addSyncPoint: p => rpc('add_match_video_sync_point',{p_match_id:p.matchId,p_video_source_id:p.sourceId,p_match_period:p.period||null,p_match_minute:Number(p.minute)||0,p_match_second:Number(p.second)||0,p_video_seconds:Number(p.videoSeconds)||0,p_note:p.note||null}),
  timeline: (matchId,sourceId=null) => rpc('get_match_video_timeline',{p_match_id:matchId,p_video_source_id:sourceId}),
  async listSuggestions(matchId) {
    const {data,error}=await supabase.from('match_ai_event_suggestions').select('*').eq('match_id',matchId).order('created_at',{ascending:false}); if(error) throw error; return data||[];
  },
  submitSuggestion: p => rpc('submit_match_ai_event_suggestion',{p_match_id:p.matchId,p_video_source_id:p.sourceId||null,p_event_type:p.eventType,p_suggested_video_seconds:p.videoSeconds??null,p_suggested_match_minute:Number(p.minute)||0,p_suggested_match_second:Number(p.second)||0,p_suggested_period:p.period||null,p_team_id:p.teamId||null,p_player_id:p.playerId||null,p_related_player_id:p.relatedPlayerId||null,p_confidence:p.confidence===''?null:Number(p.confidence),p_position_x:p.positionX??null,p_position_y:p.positionY??null,p_payload:p.payload||{}}),
  reviewSuggestion: p => rpc('review_match_ai_event_suggestion',{p_suggestion_id:p.suggestionId,p_action:p.action,p_session_id:p.sessionId||null,p_note:p.note||null,p_team_id:p.teamId||null,p_player_id:p.playerId||null,p_related_player_id:p.relatedPlayerId||null}),
};

/** "1:02:30" / "62:30" / "90" (minutes) -> seconds; "" -> null. */
export function parseVideoTime(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  const parts = v.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n) || n < 0)) return NaN;
  if (parts.length === 1) return Math.round(parts[0] * 60);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}
export const formatVideoTime = s => {
  if (s == null || !Number.isFinite(Number(s))) return '';
  const n = Math.max(0, Math.round(Number(s))), h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), sec = n % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
