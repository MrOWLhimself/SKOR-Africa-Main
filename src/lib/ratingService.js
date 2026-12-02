import { skor } from '@/api/skorClient';
const db = skor.supabase;

export async function getMatchRatings(matchId){ const {data,error}=await db.rpc('get_match_ratings',{p_match_id:matchId}); if(error) throw error; return data||[]; }
export async function recalculateMatchRatings(matchId){ const {data,error}=await db.rpc('recalculate_match_ratings',{p_match_id:matchId,p_configuration_id:null}); if(error) throw error; return data; }
export async function getMotmRecommendation(matchId){ const {data,error}=await db.from('match_rating_recommendations').select('*').eq('match_id',matchId).maybeSingle(); if(error) throw error; return data; }
export async function confirmMotm(matchId,playerId,notes=''){ const {data,error}=await db.rpc('confirm_match_motm',{p_match_id:matchId,p_player_id:playerId,p_notes:notes||null}); if(error) throw error; return data; }
export async function getPlayerForm(playerId,limit=5){ const {data,error}=await db.rpc('get_player_form',{p_player_id:playerId,p_limit:limit}); if(error) throw error; return data; }
export async function getCompetitionRankings(tournamentId,limit=50){ const {data,error}=await db.rpc('get_competition_player_rankings',{p_tournament_id:tournamentId,p_limit:limit}); if(error) throw error; return data||[]; }
export async function getCompetitionLeaderboard(tournamentId,code,limit=25){ const {data,error}=await db.rpc('get_competition_advanced_leaderboard',{p_tournament_id:tournamentId,p_code:code,p_limit:limit}); if(error) throw error; return data||[]; }
export async function getRatingDiagnostics(matchId,playerId){ const {data,error}=await db.rpc('get_player_rating_diagnostics',{p_match_id:matchId,p_player_id:playerId}); if(error) throw error; return data; }
export async function getRatingAdminData(){ const [{data:configs,error:e1},{data:rules,error:e2}]=await Promise.all([db.from('rating_configurations').select('*').order('version',{ascending:false}),db.from('rating_rules').select('*').order('sort_order')]); if(e1) throw e1;if(e2) throw e2; return {configs:configs||[],rules:rules||[]}; }
export function subscribeRatings(matchId,onChange){ const c=db.channel(`ratings:${matchId}`).on('postgres_changes',{event:'*',schema:'public',table:'player_match_ratings',filter:`match_id=eq.${matchId}`},onChange).on('postgres_changes',{event:'*',schema:'public',table:'match_rating_recommendations',filter:`match_id=eq.${matchId}`},onChange).subscribe(); return()=>db.removeChannel(c); }
