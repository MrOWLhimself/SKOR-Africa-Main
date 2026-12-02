import { supabase } from '@/lib/supabase';
import { saveImageToDevice } from "@/lib/saveImage";
export const GATIG_SLUG='gatig-2026';
export async function getGatig(){const {data,error}=await supabase.from('multi_sport_games').select('*').eq('slug',GATIG_SLUG).single();if(error)throw error;return data}
export function downloadBlob(name,content,type='text/plain'){const b=content instanceof Blob?content:new Blob([content],{type});if(String(b.type).startsWith('image/')){saveImageToDevice(b,name);return;}const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),500)}
export function csvEscape(v){const s=String(v??'');return /[",\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s}
export function rowsToCsv(rows,headers){return [headers.join(','),...rows.map(r=>headers.map(h=>csvEscape(r[h])).join(','))].join('\n')}
export function qrUrl(text,size=220){return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}`}
