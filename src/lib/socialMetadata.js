import { supabase } from '@/lib/supabase';

async function call(action,payload={}){const{data,error}=await supabase.functions.invoke('social-preview-v1',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Social metadata request failed');return data?.data}
const sessionKey=()=>{let key=sessionStorage.getItem('skor_share_session');if(!key){key=crypto.randomUUID();sessionStorage.setItem('skor_share_session',key)}return key};
export const socialMetadata={
 health:()=>call('admin_health'),
 save:payload=>call('admin_save',payload),
 refresh:id=>call('admin_refresh',{id}),
 track:({entity_type='page',entity_id=null,platform='native',event_type='share',canonical_path=window.location.pathname,metadata={}}={})=>call('track',{entity_type,entity_id,platform,event_type,canonical_path,session_key:sessionKey(),referrer:document.referrer,user_agent:navigator.userAgent,metadata}).catch(()=>null),
};
