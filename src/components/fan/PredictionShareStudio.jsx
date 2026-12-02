import React, { useEffect, useMemo, useRef, useState } from "react";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, Link2, MessageCircle, Share2, Swords, Video, Check, Smartphone, Square, RectangleHorizontal, Facebook } from "lucide-react";
import { toast } from "sonner";
import PredictionShareCard from "./PredictionShareCard";

function sessionKey(){
  let key=sessionStorage.getItem('skor_prediction_share_session');
  if(!key){key=`ps_${Date.now()}_${Math.random().toString(36).slice(2)}`;sessionStorage.setItem('skor_prediction_share_session',key)}
  return key;
}

async function blobFromNode(node){
  const canvas=await html2canvas(node,{backgroundColor:"#060807",scale:3,useCORS:true,allowTaint:false,logging:false});
  return await new Promise(resolve=>canvas.toBlob(resolve,"image/png",0.96));
}

function downloadBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

export default function PredictionShareStudio({ open, onOpenChange, prediction, match, userName }){
  const [format,setFormat]=useState('story');
  const [mode,setMode]=useState('share');
  const [template,setTemplate]=useState('skor-dark');
  const [card,setCard]=useState(null);
  const [loading,setLoading]=useState(false);
  const [copied,setCopied]=useState(false);
  const [targetName,setTargetName]=useState('');
  const previewRef=useRef(null);

  const [logos,setLogos]=useState({home:null,away:null});
  useEffect(()=>{if(!open||!match)return;let dead=false;(async()=>{try{const [h,a]=await Promise.all([
    match.home_team_id?skor.entities.Team.filter({id:match.home_team_id}):Promise.resolve([]),
    match.away_team_id?skor.entities.Team.filter({id:match.away_team_id}):Promise.resolve([]),
  ]);if(!dead)setLogos({home:h?.[0]?.logo_url||null,away:a?.[0]?.logo_url||null})}catch(error){console.warn('[SKOR recovery] src/components/fan/PredictionShareStudio.jsx', error)}})();return()=>{dead=true}},[open,match?.id]);

  async function ensureCard(nextMode=mode){
    if(!prediction?.id) throw new Error('Prediction is required');
    if(card && nextMode===mode) return card;
    setLoading(true);
    try{
      const {data,error}=await skor.supabase.rpc('create_prediction_share',{p_prediction_id:prediction.id,p_format:format,p_template:template,p_mode:nextMode,p_target_name:targetName||null});
      if(error) throw error;
      const created=data?.card||data;
      setCard(created); setMode(nextMode);
      if(Number(data?.xp_awarded||0)>0) toast.success(`Share card ready • +${data.xp_awarded} XP`);
      return created;
    }finally{setLoading(false)}
  }

  useEffect(()=>{if(open&&prediction?.id&&!card)ensureCard('share').catch(e=>toast.error(e.message||'Could not create share card'))},[open,prediction?.id,template]);
  useEffect(()=>{if(!open){setCard(null);setMode('share');setTemplate('skor-dark');setTargetName('')}},[open]);

  const shareUrl=card?.share_token?`${window.location.origin}/p/${card.share_token}`:'';
  const text=useMemo(()=>`${userName||'I'} predicted ${match?.home_team_name||'Home'} ${prediction?.predicted_home_score ?? ''}-${prediction?.predicted_away_score ?? ''} ${match?.away_team_name||'Away'} on SKOR Africa. Drop yours and see if you can beat me.`,[userName,match,prediction]);

  async function track(platform,event='shared'){if(!card?.share_token)return;try{await skor.supabase.rpc('track_prediction_share',{p_token:card.share_token,p_event:event,p_platform:platform,p_session_key:sessionKey()})}catch(error){console.warn('[SKOR recovery] src/components/fan/PredictionShareStudio.jsx', error)}}
  async function imageBlob(){const node=previewRef.current;if(!node)throw new Error('Share card is not ready');return blobFromNode(node)}

  async function nativeShare(){
    try{const c=await ensureCard(mode);const blob=await imageBlob();const file=new File([blob],`skor-prediction-${c.share_token}.png`,{type:'image/png'});if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){await navigator.share({title:'My SKOR Prediction',text,url:shareUrl,files:[file]});await track('native');return}downloadBlob(blob,`skor-prediction-${c.share_token}.png`);await track('download');toast.success('Card saved. Post it to your Status or Story.')}catch(e){if(e?.name!=='AbortError')toast.error(e.message||'Could not share')}
  }
  async function whatsapp(){try{await ensureCard(mode);await track('whatsapp');window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${shareUrl}`)}`,'_blank')}catch(e){toast.error(e.message||'Could not share')}}
  async function copy(){try{await ensureCard(mode);await navigator.clipboard.writeText(shareUrl);await track('copy_link');setCopied(true);setTimeout(()=>setCopied(false),1800)}catch(e){toast.error(e.message||'Could not copy link')}}
  async function facebook(){try{await ensureCard(mode);await track('facebook');window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,'_blank')}catch(e){toast.error(e.message||'Could not share')}}
  async function xShare(){try{await ensureCard(mode);await track('x');window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`,'_blank')}catch(e){toast.error(e.message||'Could not share')}}
  async function savePng(){try{await ensureCard(mode);const blob=await imageBlob();downloadBlob(blob,`skor-prediction-${format}-${card?.share_token||'card'}.png`);await track('download')}catch(e){toast.error(e.message||'Could not save card')}}

  async function challenge(){try{setCard(null);const created=await ensureCard('challenge');setMode('challenge');toast.success(targetName?`Challenge ready for ${targetName}`:'Challenge link ready');return created}catch(e){toast.error(e.message||'Could not create challenge')}}

  async function motionStory(){
    try{
      const c=await ensureCard(mode);if(typeof MediaRecorder==='undefined'){toast.error('Motion export is not supported in this browser');return}
      const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;const ctx=canvas.getContext('2d');const stream=canvas.captureStream(30);const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';const rec=new MediaRecorder(stream,{mimeType:mime});const chunks=[];rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);const done=new Promise(r=>rec.onstop=r);rec.start();
      const start=performance.now();await new Promise(resolve=>{function frame(now){const t=(now-start)/1000;ctx.fillStyle='#050706';ctx.fillRect(0,0,720,1280);const glow=0.12+Math.sin(t*4)*0.05;ctx.fillStyle=`rgba(191,254,0,${glow})`;ctx.beginPath();ctx.arc(570,220,190,0,Math.PI*2);ctx.fill();ctx.fillStyle='#bffe00';ctx.font='700 24px sans-serif';ctx.fillText('SKOR PREDICTION',54,90);ctx.fillStyle='#fff';ctx.font='700 38px sans-serif';ctx.textAlign='center';ctx.fillText(match?.home_team_name||'HOME',200,510);ctx.fillText(match?.away_team_name||'AWAY',520,510);ctx.font='900 120px sans-serif';ctx.fillText(`${prediction?.predicted_home_score ?? 0} : ${prediction?.predicted_away_score ?? 0}`,360,690);ctx.font='600 24px sans-serif';ctx.fillStyle='#bffe00';ctx.fillText('CAN YOU BEAT THIS?',360,830);ctx.fillStyle='rgba(255,255,255,.7)';ctx.font='500 20px sans-serif';ctx.fillText('Drop your own prediction on SKOR.AFRICA',360,875);ctx.fillStyle='#fff';ctx.font='700 28px sans-serif';ctx.fillText(userName||'SKOR FAN',360,1040);if(t<4){requestAnimationFrame(frame)}else resolve()}requestAnimationFrame(frame)});rec.stop();await done;const blob=new Blob(chunks,{type:mime});downloadBlob(blob,`skor-prediction-motion-${c.share_token}.webm`);await track('motion_story');toast.success('Motion Story saved')
    }catch(e){toast.error(e.message||'Could not create motion story')}
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-5xl max-h-[95vh] overflow-y-auto bg-[#090b0a] border-white/10">
      <DialogHeader><DialogTitle className="font-heading text-3xl">SHARE YOUR PREDICTION</DialogTitle></DialogHeader>
      <div className="grid lg:grid-cols-[1fr_330px] gap-6 items-start">
        <div className="min-h-[520px] rounded-3xl bg-black/40 border border-white/5 p-4 sm:p-6 flex items-center justify-center overflow-auto">
          <div ref={previewRef}><PredictionShareCard card={card} match={match} prediction={prediction} userName={userName} homeLogo={logos.home} awayLogo={logos.away} shareUrl={shareUrl} format={format} animated /></div>
        </div>
        <div className="space-y-5">
          <div><p className="text-xs uppercase tracking-[.2em] text-white/45 mb-2">Card style</p><div className="grid grid-cols-3 gap-2 mb-4">{[['skor-dark','SKOR'],['competition-accent','Competition'],['sponsor-featured','Sponsor']].map(([k,l])=><button key={k} onClick={()=>{setTemplate(k);setCard(null)}} className={`rounded-xl border px-2 py-2 text-xs font-bold ${template===k?'border-primary bg-primary/10 text-primary':'border-white/10 bg-white/5 text-white/60'}`}>{l}</button>)}</div><p className="text-xs uppercase tracking-[.2em] text-white/45 mb-2">Card format</p><div className="grid grid-cols-3 gap-2">
            {[['story',Smartphone,'9:16'],['square',Square,'1:1'],['landscape',RectangleHorizontal,'16:9']].map(([k,I,l])=><button key={k} onClick={()=>setFormat(k)} className={`rounded-xl border p-3 text-center ${format===k?'border-primary bg-primary/10 text-primary':'border-white/10 bg-white/5 text-white/65'}`}><I className="h-4 w-4 mx-auto"/><span className="mt-1 block text-xs">{l}</span></button>)}
          </div></div>
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4"><p className="text-sm font-bold text-primary">Growth rewards</p><p className="mt-1 text-xs text-white/60">First share of a prediction earns +5 XP. Every new fan who predicts from your link earns you +10 XP and grows your Influence Score.</p></div>
          <div className="space-y-2">
            <Button className="w-full" onClick={nativeShare} disabled={loading}><Share2 className="h-4 w-4 mr-2"/>Share to Status / Story</Button>
            <Button className="w-full bg-[#25D366] text-black hover:bg-[#25D366]/90" onClick={whatsapp} disabled={loading}><MessageCircle className="h-4 w-4 mr-2"/>WhatsApp</Button>
            <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={facebook}><Facebook className="h-4 w-4 mr-2"/>Facebook</Button><Button variant="outline" onClick={xShare}><span className="font-black mr-2">X</span>Share</Button></div>
            <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={savePng}><Download className="h-4 w-4 mr-2"/>Save PNG</Button><Button variant="outline" onClick={copy}>{copied?<Check className="h-4 w-4 mr-2"/>:<Link2 className="h-4 w-4 mr-2"/>}{copied?'Copied':'Copy Link'}</Button></div>
            <Button variant="outline" className="w-full" onClick={motionStory}><Video className="h-4 w-4 mr-2"/>Save Motion Story</Button>
          </div>
          <div className="border-t border-white/10 pt-4"><p className="text-xs uppercase tracking-[.2em] text-white/45 mb-2">Challenge a friend</p><input value={targetName} onChange={e=>setTargetName(e.target.value)} placeholder="Friend's name (optional)" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-primary"/><Button variant="outline" className="w-full mt-2 border-primary/30 text-primary" onClick={challenge}><Swords className="h-4 w-4 mr-2"/>Create Challenge Link</Button>{mode==='challenge'&&<p className="mt-2 text-xs text-primary">Challenge mode is active. Your shared link will track who accepts and predicts.</p>}</div>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
