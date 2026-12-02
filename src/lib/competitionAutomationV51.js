import { supabase } from '@/lib/supabase';
export async function listAutomationRules(tournamentId){const{data,error}=await supabase.from('competition_automation_rules').select('*').eq('tournament_id',tournamentId).order('rule_type');if(error)throw error;return data||[]}
export async function saveAutomationRule(userId,tournamentId,rule){const{data,error}=await supabase.from('competition_automation_rules').upsert({tournament_id:tournamentId,created_by:userId,...rule,updated_at:new Date().toISOString()},{onConflict:'tournament_id,rule_type'}).select().single();if(error)throw error;return data}
