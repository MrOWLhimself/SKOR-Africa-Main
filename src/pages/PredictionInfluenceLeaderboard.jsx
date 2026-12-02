import React from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Card, CardContent } from "@/components/ui/card";
import { Crown, Share2, Users, Zap } from "lucide-react";

export default function PredictionInfluenceLeaderboard(){
  const [sp]=useSearchParams();const tournamentId=sp.get('tournament')||null;
  const {data:rows=[]}=useQuery({queryKey:['prediction-influence-public',tournamentId],queryFn:async()=>{const {data,error}=await skor.supabase.rpc('prediction_influence_leaderboard',{p_tournament_id:tournamentId,p_limit:50});if(error)throw error;return data||[]}});
  return <div className="max-w-4xl mx-auto px-4 py-8"><div className="text-center mb-8"><div className="h-12 w-12 mx-auto rounded-2xl bg-primary/15 flex items-center justify-center"><Crown className="text-primary"/></div><h1 className="font-heading text-5xl mt-3">PREDICTION INFLUENCE</h1><p className="text-muted-foreground">Fans who turn their picks into conversations, clicks and new predictions.</p></div><div className="space-y-3">{rows.map((r,i)=><Card key={r.user_id} className={i<3?'border-primary/30':''}><CardContent className="p-4 flex items-center gap-4"><div className="font-heading text-2xl w-8 text-center text-primary">{i+1}</div><img src={r.avatar_url||'/icon-192.png'} onError={e=>e.currentTarget.src='/icon-192.png'} className="h-12 w-12 rounded-xl object-cover"/><div className="flex-1"><p className="font-semibold">{r.display_name||'SKOR Fan'}</p><div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Share2 className="h-3 w-3"/>{r.shares_count} shares</span><span className="flex items-center gap-1"><Users className="h-3 w-3"/>{r.referrals_count} referrals</span><span className="flex items-center gap-1"><Zap className="h-3 w-3"/>{r.share_points} XP</span></div></div><div className="text-right"><p className="font-heading text-3xl text-primary">{r.influence_score}</p><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Influence</p></div></CardContent></Card>)}</div></div>
}
