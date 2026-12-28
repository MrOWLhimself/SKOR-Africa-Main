import { supabase } from '@/lib/supabase';
export async function listNotifications(){const{data,error}=await supabase.from('app_notifications').select('*').order('created_at',{ascending:false}).limit(150);if(error)throw error;return data||[]}
export async function markNotification(id){const{error}=await supabase.from('app_notifications').update({read_at:new Date().toISOString()}).eq('id',id);if(error)throw error}
export async function getNotificationPreferences(userId){const{data,error}=await supabase.from('notification_preferences').select('*').eq('user_id',userId).maybeSingle();if(error)throw error;return data}
export async function saveNotificationPreferences(userId,prefs){const{data,error}=await supabase.from('notification_preferences').upsert({user_id:userId,...prefs,updated_at:new Date().toISOString()},{onConflict:'user_id'}).select().single();if(error)throw error;return data}
// The red count (bell, app icon) counts unread alerts from the last 14 days only, so old alerts nobody opened
// don't keep the badge on for ever. Older ones are still in the inbox.
export const FRESH_ALERT_DAYS=14;
export async function countUnreadNotifications(userId){const since=new Date(Date.now()-FRESH_ALERT_DAYS*864e5).toISOString();const{count,error}=await supabase.from('app_notifications').select('id',{count:'exact',head:true}).eq('user_id',userId).is('read_at',null).gte('created_at',since);if(error)throw error;return count||0}
export async function markAllNotifications(userId){const{error}=await supabase.from('app_notifications').update({read_at:new Date().toISOString()}).eq('user_id',userId).is('read_at',null);if(error)throw error}
