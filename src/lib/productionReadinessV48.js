import{supabase}from'@/lib/supabase';
async function call(body){const{data,error}=await supabase.functions.invoke('production-readiness-control-v48',{body});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Production readiness request failed');return data.data}
export const productionReadinessV48={audit:()=>call({action:'audit'}),simulate:(input)=>call({action:'simulation',input}),history:()=>call({action:'history'})};
