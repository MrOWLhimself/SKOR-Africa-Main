import { supabase } from '@/lib/supabase';
export async function listNotifications(){const{data,error}=await supabase.from('app_notifications').select('*').order('created_at',{ascending:false}).limit(150);if(error)throw error;return data||[]}
export async function markNotification(id){const{error}=await supabase.from('app_notifications').update({read_at:new Date().toISOString()}).eq('id',id);if(error)throw error}
export async function getNotificationPreferences(userId){const{data,error}=await supabase.from('notification_preferences').select('*').eq('user_id',userId).maybeSingle();if(error)throw error;return data}
export async function saveNotificationPreferences(userId,prefs){const{data,error}=await supabase.from('notification_preferences').upsert({user_id:userId,...prefs,updated_at:new Date().toISOString()},{onConflict:'user_id'}).select().single();if(error)throw error;return data}
export async function countUnreadNotifications(userId){const{count,error}=await supabase.from('app_notifications').select('id',{count:'exact',head:true}).eq('user_id',userId).is('read_at',null);if(error)throw error;return count||0}
export async function markAllNotifications(userId){const{error}=await supabase.from('app_notifications').update({read_at:new Date().toISOString()}).eq('user_id',userId).is('read_at',null);if(error)throw error}
