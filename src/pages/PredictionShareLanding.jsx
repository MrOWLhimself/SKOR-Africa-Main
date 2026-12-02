import React, { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Swords, Target, Users } from "lucide-react";
import PredictionShareCard from "@/components/fan/PredictionShareCard";
import { getPublicPredictionShare } from "@/lib/publicCommercialData";

function visitorKey(){let k=localStorage.getItem('skor_prediction_visitor');if(!k){k=`pv_${Date.now()}_${Math.random().toString(36).slice(2)}`;localStorage.setItem('skor_prediction_visitor',k)}return k}

export default function PredictionShareLanding(){
  const {token}=useParams();
  const {data:share}=useQuery({queryKey:['prediction-share-card',token],queryFn:()=>getPublicPredictionShare(token),enabled:!!token});
  const card=share?.card ? {...share.card, share_token:token} : null;
  const match=share?.match || null;
  const prediction=share?.prediction || null;
  const fanName=share?.fan_name || 'SKOR Fan';
  const predictUrl=card?`/predict?match=${encodeURIComponent(card.match_id)}&ref=${encodeURIComponent(token)}`:'/predict';

  // Supabase RPC is thenable but not guaranteed to expose .catch in every bundle.
  useEffect(()=>{if(!token)return;void(async()=>{try{await skor.supabase.rpc('track_prediction_share',{p_token:token,p_event:'click',p_platform:'shared_link',p_session_key:visitorKey()})}catch(error){console.warn('[SKOR recovery] src/pages/PredictionShareLanding.jsx', error)}})()},[token]);

  if(!card)return <div className="min-h-[70vh] flex items-center justify-center p-6 text-center"><div><Target className="h-10 w-10 text-primary mx-auto mb-3"/><h1 className="font-heading text-4xl">PREDICTION LINK</h1><p className="text-muted-foreground mt-2">Loading the challenge...</p></div></div>;

  return <div className="min-h-screen bg-[#050706] px-4 py-8 sm:py-12">
    <div className="max-w-5xl mx-auto grid lg:grid-cols-[390px_1fr] gap-8 items-center">
      <div className="flex justify-center"><PredictionShareCard card={card} match={match} prediction={prediction} userName={fanName} shareUrl={`${window.location.origin}/p/${token}`} format="story" animated/></div>
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[.18em] text-primary">{card.mode==='challenge'?<Swords className="h-3.5 w-3.5"/>:<Target className="h-3.5 w-3.5"/>}{card.mode==='challenge'?'Prediction Challenge':'Shared Prediction'}</div>
        <h1 className="font-heading text-5xl sm:text-7xl leading-[.9] mt-5">DROP YOUR PICK.<br/><span className="text-primary">BEAT THEIRS.</span></h1>
        <p className="mt-5 text-lg text-white/65 max-w-xl">{fanName} has put a prediction on {match?.home_team_name||'this match'} vs {match?.away_team_name||'the opposition'}. Make your own call before kickoff and compare when the action starts.</p>
        <Card className="mt-6 border-white/10 bg-white/[.035]"><CardContent className="p-5 grid grid-cols-3 gap-3 text-center"><div><p className="font-heading text-3xl text-primary">{card.click_count||0}</p><p className="text-[10px] uppercase tracking-wider text-white/40">Clicks</p></div><div><p className="font-heading text-3xl text-primary">{card.conversion_count||0}</p><p className="text-[10px] uppercase tracking-wider text-white/40">Predictions</p></div><div><p className="font-heading text-3xl text-primary">{card.share_count||0}</p><p className="text-[10px] uppercase tracking-wider text-white/40">Shares</p></div></CardContent></Card>
        <Button asChild size="lg" className="mt-6 w-full sm:w-auto text-base"><Link to={predictUrl}>Make My Prediction <ArrowRight className="h-5 w-5 ml-2"/></Link></Button>
        <div className="mt-4 flex items-center gap-2 text-xs text-white/40"><Users className="h-4 w-4"/> Your prediction stays attached to your SKOR fan profile and leaderboard.</div>
      </div>
    </div>
  </div>
}
