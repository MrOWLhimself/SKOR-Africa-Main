import React,{useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/lib/supabase';
import {toast} from 'sonner';
export default function TelegramAccountLink(){
 const[busy,setBusy]=useState(false);
 const status=useQuery({queryKey:['my-telegram-link'],queryFn:async()=>{const{data,error}=await supabase.rpc('my_telegram_link_v156');if(error)throw error;return data===true;},refetchOnWindowFocus:true,refetchInterval:15000});
 const connect=async()=>{setBusy(true);try{const{data,error}=await supabase.functions.invoke('telegram-link-token',{body:{}});if(error||!data?.deep_link)throw error||new Error(data?.error||'Could not connect Telegram');window.location.assign(data.deep_link);}catch(e){toast.error(e.message)}finally{setBusy(false)}};
 return <div className="mt-3 text-xs leading-5 text-white/60"><p>{status.isError?'Telegram connection could not be checked.':status.isPending?'Checking Telegram connection…':status.data?'Telegram account connected.':'Connect your Telegram account, then tap Start in the bot to receive alerts.'}</p><button onClick={connect} disabled={busy} className="min-h-11 underline text-[#BFFE00]">{busy?'Opening Telegram…':status.data?'Reconnect Telegram':'Connect Telegram'}</button></div>;
}
