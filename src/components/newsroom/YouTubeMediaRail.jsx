import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Play, Youtube } from "lucide-react";
import { growthAction } from "@/lib/growthMeasurement";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";

function embedUrl(item){
 if(item.source_type==="video")return `https://www.youtube-nocookie.com/embed/${item.youtube_id}?rel=0`;
 if(item.source_type==="playlist")return `https://www.youtube-nocookie.com/embed/videoseries?list=${item.youtube_id}&rel=0`;
 return "";
}
function youtubeUrl(item){
 if(item.source_type==="video")return `https://www.youtube.com/watch?v=${item.youtube_id}`;
 if(item.source_type==="playlist")return `https://www.youtube.com/playlist?list=${item.youtube_id}`;
 return item.youtube_id.startsWith("@")?`https://www.youtube.com/${item.youtube_id}`:`https://www.youtube.com/channel/${item.youtube_id}`;
}

export default function YouTubeMediaRail({section="newsroom"}){
 const{data=[]}=useQuery({queryKey:["youtube-media",section],queryFn:()=>growthAction("videos",{section}).then(r=>r.videos||[]),staleTime:5*60*1000});
 const playable=data.filter(x=>x.source_type!=="channel");
 const[activeId,setActiveId]=useState(null);
 const active=playable.find(x=>x.id===activeId)||playable[0];
 if(!data.length)return null;
 return <section className="rounded-3xl border border-white/10 bg-[#0E1318] overflow-hidden">
  <div className="p-5 sm:p-7 border-b border-white/10 flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] tracking-[.2em] uppercase text-[#BFFE00] font-black">SKOR TV</p><h2 className="text-3xl font-black mt-1">Watch from the Newsroom</h2></div>{data.find(x=>x.source_type==="channel")&&<a href={youtubeUrl(data.find(x=>x.source_type==="channel"))} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-black"><Youtube size={18}/>Visit channel</a>}</div>
  {active&&<div className="grid lg:grid-cols-[1.35fr_.65fr]"><div className="aspect-video bg-black"><iframe title={active.title} src={embedUrl(active)} className="w-full h-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen onLoad={()=>trackCustomEvent("video_view",{video_id:active.youtube_id,video_title:active.title})}/></div><div className="p-5 space-y-2 max-h-[520px] overflow-y-auto">{playable.map(x=><button key={x.id} onClick={()=>{setActiveId(x.id);trackCustomEvent("select_content",{content_type:"youtube_video",item_id:x.youtube_id})}} className={`w-full text-left rounded-xl border p-3 flex gap-3 ${active.id===x.id?"border-[#BFFE00]/45 bg-[#BFFE00]/5":"border-white/10"}`}><div className="w-24 aspect-video rounded-lg overflow-hidden bg-black shrink-0">{x.thumbnail_url?<img src={x.thumbnail_url} alt="" className="w-full h-full object-cover"/>:<div className="w-full h-full grid place-items-center"><Play size={18}/></div>}</div><div><p className="text-[10px] uppercase text-[#BFFE00]">{x.source_type}</p><p className="text-sm font-bold line-clamp-2">{x.title}</p></div></button>)}</div></div>}
  {!active&&<div className="p-8 text-center"><a href={youtubeUrl(data[0])} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-black text-[#BFFE00]">Open the SKOR YouTube channel <ExternalLink size={16}/></a></div>}
 </section>;
}
