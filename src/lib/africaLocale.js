import { supabase } from '@/lib/supabase';
let cache=null;
export async function getAfricaCountries(){if(cache)return cache;const{data,error}=await supabase.from('africa_countries').select('*').eq('is_active',true).order('name');if(error)throw error;cache=data||[];return cache}
export async function getAfricaSubdivisions(iso2){if(!iso2)return[];const{data,error}=await supabase.from('africa_subdivisions').select('name').eq('iso2',iso2).order('sort_order').order('name');if(error)throw error;return(data||[]).map(x=>x.name)}
export function countryByCode(list,code){return(list||[]).find(x=>x.iso2===code)||null}
export function formatCurrency(amount,currencyCode,locale){const n=Number(amount||0);if(!currencyCode)return new Intl.NumberFormat(locale||'en',{maximumFractionDigits:2}).format(n);try{return new Intl.NumberFormat(locale||'en',{style:'currency',currency:currencyCode,maximumFractionDigits:2}).format(n)}catch{return `${currencyCode} ${new Intl.NumberFormat(locale||'en').format(n)}`}}
export function normalizeInternationalPhone(value){const v=String(value||'').trim();if(!v)return'';const cleaned=v.replace(/[^\d+]/g,'');return cleaned.startsWith('+')?`+${cleaned.slice(1).replace(/\D/g,'')}`:cleaned.replace(/\D/g,'')}
export function applyCountryConfig(target,country){if(!country)return target;return{...target,country_code:country.iso2,country:country.name,currency_code:target.currency_code||country.currency_code||'',timezone:target.timezone||country.default_timezone||'',locale:target.locale||country.default_locale||'en'}}
export function regionLabels(country){return{level1:country?.admin_level_1_label||'Region / Province / State',level2:country?.admin_level_2_label||'District / County / Local Area'}}
export const INTERNATIONAL_PHONE_PLACEHOLDER='+country code + number';
