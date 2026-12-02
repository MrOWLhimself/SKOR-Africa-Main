// Compatibility entry point. Every browser feature uses the shared client so
// only one GoTrue auth instance owns the browser storage key.
export { supabase } from './supabase';
import { supabase } from './supabase';

export const isSupabaseEnabled = true;

export async function invokeSupabaseFunction(functionName, payload = {}) {
  const { data, error } = await supabase.functions.invoke(functionName, {
    body: payload,
  });
  if (error) throw error;
  return data;
}
