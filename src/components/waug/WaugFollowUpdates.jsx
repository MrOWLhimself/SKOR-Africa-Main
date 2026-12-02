import React from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/lib/AuthContext';
import {supabase} from '@/lib/supabase';
export default function WaugFollowUpdates({gameId}){
 const {user}=useAuth(),qc=useQueryClient();
 const key=['waug-follow',gameId,user?.id];
 const {data,isLoading,error}=useQuery({queryKey:key,enabled:!!gameId,queryFn:async()=>{const r=await supabase.rpc('games_follow_status_v1',{p_game_id:gameId});if(r.error)throw r.error;return r.data;},staleTime:60000});
 const telegram=useQuery({queryKey:['telegram-public-info'],queryFn:async()=>{const r=await supabase.functions.invoke('telegram-public-info');if(r.error)throw r.error;return r.data;},staleTime:3600000});
 const change=useMutation({mutationFn:async()=>{if(!user){window.location.href=`/login?next=${encodeURIComponent(window.location.pathname)}`;return;}const r=await supabase.rpc('games_follow_v1',{p_game_id:gameId,p_follow:!data?.following});if(r.error)throw r.error;return r.data;},onSuccess:d=>{if(d)qc.setQueryData(key,d);}});
 const bot=telegram.data?.deep_link;
 return <section aria-label="WAUG updates" className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3"><p className="mr-auto text-sm font-semibold">Follow WAUG 2026 updates</p><button disabled={!gameId||isLoading||!!error||change.isPending} onClick={()=>change.mutate()} aria-pressed={!!data?.following} className="min-h-11 rounded-xl bg-[#071A3B] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{change.isPending?'Saving…':data?.following?'Following · Unfollow':'Follow WAUG'}</button>{bot&&/^https:\/\/t\.me\/[a-zA-Z0-9_]+$/.test(bot)&&<a href={`${bot}?start=waug_2026`} target="_blank" rel="noreferrer" className="min-h-11 rounded-xl border border-blue-200 px-4 py-3 text-sm font-bold text-blue-800">Telegram updates</a>}{(error||change.error)&&<p role="status" className="w-full text-sm">Unable to update your follow. Please try again.</p>}</section>;
}
