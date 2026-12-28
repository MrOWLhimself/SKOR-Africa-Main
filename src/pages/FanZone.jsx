import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';
import { buildUnifiedLiveState } from '@/lib/unifiedLiveEngine';
import { trackFanAction } from '@/lib/liveSyncEngine';
import LiveDataEnginePanel from '@/components/live/LiveDataEnginePanel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Heart, Flame, MessageCircle, Star, Users, Send, Radio, Target, Crown } from 'lucide-react';
import PredictionButton from '@/components/fan/PredictionButton';
import { saveMatchPrediction } from '@/lib/predictions';
import { getPublicFanPredictionCount } from '@/lib/publicFanData';
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

const safe = async (p, fallback = []) => { try { return await p; } catch { return fallback; } };

export default function FanZone() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [comment, setComment] = useState('');
  const [prediction, setPrediction] = useState({ match_id: '', home_score: '', away_score: '' });
  const [fanName, setFanName] = useState(user?.full_name || 'Skor Fan');

  const { data: matches = [] } = useQuery({ queryKey:['fan-matches'], queryFn:()=>safe(skor.entities.Match.list('-match_date', 120), []), refetchInterval:30000 });
  const { data: events = [] } = useQuery({ queryKey:['fan-events'], queryFn:()=>safe(skor.entities.MatchEvent.list('-created_date', 500), []), refetchInterval:30000 });
  const { data: standings = [] } = useQuery({ queryKey:['fan-standings'], queryFn:()=>safe(skor.entities.Standing.list('-points', 300), []) });
  const { data: playerStats = [] } = useQuery({ queryKey:['fan-player-stats'], queryFn:()=>safe(skor.entities.PlayerStats.list('-goals', 300), []) });
  const { data: fanPosts = [] } = useQuery({ queryKey:['fan-posts'], queryFn:()=>safe(skor.entities.FanPost.list('-created_date', 50), []) });
  const { data: reactions = [] } = useQuery({ queryKey:['fan-reactions'], queryFn:()=>safe(skor.entities.FanReaction?.list?.('-created_date', 500) || Promise.resolve([]), []) });
  const { data: predictionCount = 0 } = useQuery({ queryKey:['fan-predictions'], queryFn:()=>safe(getPublicFanPredictionCount(), 0) });
  const { data: followers = [] } = useQuery({ queryKey:['fan-followers'], queryFn:()=>safe(skor.entities.ClubFollower?.list?.('-created_date', 500) || Promise.resolve([]), []) });
  const { data: stories = [] } = useQuery({ queryKey:['fan-stories'], queryFn:()=>safe(skor.entities.MatchStory?.filter?.({status:'published'}, '-created_date', 20) || Promise.resolve([]), []) });
  const { data: media = [] } = useQuery({ queryKey:['fan-media'], queryFn:()=>safe(skor.entities.MediaAsset?.filter?.({status:'published'}, '-created_date', 20) || Promise.resolve([]), []) });

  const state = useMemo(()=>buildUnifiedLiveState({ matches, matchEvents:events, standings, playerStats, fanReactions:reactions, fanPredictionCount:predictionCount, clubFollowers:followers, stories, mediaAssets:media }), [matches, events, standings, playerStats, reactions, predictionCount, followers, stories, media]);
  const featuredMatch = state.liveMatches[0] || state.upcomingMatches[0] || matches[0];

  const commentMutation = useMutation({
    mutationFn: async () => { const post = await skor.entities.FanPost.create({ user_id:user?.id || user?.email || fanName, user_name: fanName, content: comment, match_id: featuredMatch?.id, tournament_id: featuredMatch?.tournament_id, status:'approved' }); await trackFanAction({ user: user || { id: fanName, full_name: fanName }, target_type:'comment', target_id: post?.id || featuredMatch?.id || 'fan-wall', reaction_type:'comment', points:2 }); return post; },
    onSuccess:()=>{ setComment(''); qc.invalidateQueries({ queryKey:['fan-posts']}); }
  });
  const predictionMutation = useMutation({
    mutationFn: async () => { if (!user?.id) throw new Error('Sign in to predict'); const home=Number(prediction.home_score)||0; const away=Number(prediction.away_score)||0; const pred = await saveMatchPrediction({ matchId: featuredMatch?.id, home, away }); await trackFanAction({ user, target_type:'prediction', target_id: pred?.id || featuredMatch?.id, reaction_type:'prediction', points:3 }); return pred; },
    onSuccess:()=>{ setPrediction({ match_id:'', home_score:'', away_score:'' }); qc.invalidateQueries({ queryKey:['fan-predictions']}); },
    onError:error=>alert(error.message || 'Prediction could not be saved')
  });

  const reactTo = async (type) => {
    if (!featuredMatch?.id) return;
    await trackFanAction({ user: user || { id: fanName, full_name: fanName }, target_type:'match', target_id:featuredMatch.id, reaction_type:type, points:1 });
    qc.invalidateQueries({ queryKey:['fan-reactions']});
  };

  const topFans = Array.from(state.topFans?.values?.() || []).sort((a,b)=>(b.points||0)-(a.points||0)).slice(0,8);

  return <div className="max-w-7xl mx-auto px-4 py-10 space-y-8">
    <section className="rounded-[2rem] border border-border bg-gradient-to-br from-primary/15 via-card to-card p-8">
      <Badge className="mb-4 bg-primary text-primary-foreground">Fan Layer</Badge>
      <h1 className="font-heading text-5xl md:text-7xl leading-none">FAN ZONE</h1>
      <p className="text-muted-foreground max-w-2xl mt-4">Predictions, reactions, comments, supporter badges and club following — the missing football emotion layer for Skor Africa.</p>
      <div className="flex gap-3 mt-6 flex-wrap">
        <Button asChild><Link to="/match-centre"><Radio className="w-4 h-4 mr-2"/>Match Centre</Link></Button>
        <Button asChild className="bg-primary text-primary-foreground"><Link to="/predict"><Target className="w-4 h-4 mr-2"/>Prediction Center</Link></Button>
        <Button variant="outline" asChild><Link to="/fan-leaderboard"><Crown className="w-4 h-4 mr-2"/>Leaderboard</Link></Button><Button variant="outline" asChild><Link to="/fan-missions">Missions</Link></Button><Button variant="outline" asChild><Link to="/pulse">SKOR Pulse</Link></Button>
      </div>
    </section>

    <CommercialSponsorSlot placementKey="fan_zone_inline" />

    <LiveDataEnginePanel state={state} />

    <div className="grid lg:grid-cols-[1fr_360px] gap-6">
      <Card className="overflow-hidden">
        <CardHeader><CardTitle className="font-heading text-2xl flex items-center gap-2"><Flame className="text-primary"/> Matchday Pulse</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {featuredMatch ? <div className="rounded-3xl bg-background border border-border p-6"><p className="text-sm text-muted-foreground mb-3">Featured match</p><div className="flex items-center justify-between gap-4"><h3 className="font-heading text-2xl">{featuredMatch.home_team_name || featuredMatch.home_team || 'Home Team'}</h3><span className="font-heading text-3xl text-primary">{featuredMatch.home_score ?? 0} : {featuredMatch.away_score ?? 0}</span><h3 className="font-heading text-2xl text-right">{featuredMatch.away_team_name || featuredMatch.away_team || 'Away Team'}</h3></div></div> : <p className="text-muted-foreground">No matches yet.</p>}

          {state.upcomingMatches.length > 0 && (
            <div>
              <p className="text-sm text-muted-foreground mb-3">Upcoming fixtures</p>
              <div className="space-y-2">
                {state.upcomingMatches.slice(0, 5).map(m => (
                  <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl bg-secondary p-3">
                    <p className="text-sm truncate">{m.home_team_name || m.home_team} <span className="text-muted-foreground">vs</span> {m.away_team_name || m.away_team}</p>
                    <PredictionButton match={m} compact />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">{['fire','goal','heart','clap','respect','shock'].map(r=><Button key={r} variant="outline" onClick={()=>reactTo(r)}><Heart className="w-4 h-4 mr-2"/>{r}</Button>)}</div>
          <div className="grid md:grid-cols-[1fr_auto_auto_auto] gap-3"><Input value={fanName} onChange={e=>setFanName(e.target.value)} placeholder="Fan name"/><Input type="number" min="0" value={prediction.home_score} onChange={e=>setPrediction({...prediction,home_score:e.target.value})} placeholder="Home"/><Input type="number" min="0" value={prediction.away_score} onChange={e=>setPrediction({...prediction,away_score:e.target.value})} placeholder="Away"/><Button onClick={()=>predictionMutation.mutate()} disabled={!user || !featuredMatch || prediction.home_score==='' || prediction.away_score===''}>{user ? 'Predict' : 'Sign in to predict'}</Button></div>
          <Textarea value={comment} onChange={e=>setComment(e.target.value)} placeholder="Drop your matchday comment..." />
          <Button onClick={()=>commentMutation.mutate()} disabled={!comment.trim()}><Send className="w-4 h-4 mr-2"/>Post Fan Comment</Button>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Star className="text-primary"/>Top Supporters</CardTitle></CardHeader><CardContent className="space-y-3">{topFans.length ? topFans.map((fan,i)=><div key={fan.user_id||i} className="flex justify-between rounded-xl bg-secondary p-3"><span>{i+1}. {fan.user_name}</span><Badge>{fan.points} pts</Badge></div>) : <p className="text-muted-foreground text-sm">Club followers will appear here.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle className="font-heading flex items-center gap-2"><Users className="text-primary"/>Fan Activity</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 text-center"><div className="bg-secondary rounded-xl p-4"><p className="font-heading text-3xl">{reactions.length}</p><p className="text-xs text-muted-foreground">Reactions</p></div><div className="bg-secondary rounded-xl p-4"><p className="font-heading text-3xl">{predictionCount}</p><p className="text-xs text-muted-foreground">Predictions</p></div></CardContent></Card>
      </div>
    </div>

    <Card><CardHeader><CardTitle className="font-heading flex items-center gap-2"><MessageCircle className="text-primary"/>Fan Wall</CardTitle></CardHeader><CardContent className="grid md:grid-cols-2 gap-4">{fanPosts.slice(0,8).map(post=><div key={post.id} className="rounded-2xl bg-secondary p-4"><p className="font-semibold">{post.user_name || 'Skor Fan'}</p><p className="text-muted-foreground mt-2">{post.content}</p></div>)}{!fanPosts.length && <p className="text-muted-foreground">No fan comments yet.</p>}</CardContent></Card>
  </div>;
}
