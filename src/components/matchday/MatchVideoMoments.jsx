import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, PlayCircle, Radio, Share2 } from "lucide-react";
import { toast } from "sonner";
import { matchVideoService, formatVideoTime, extractYouTubeId } from "@/lib/matchVideoService";
import { supabase } from "@/lib/supabase";

const LABEL = {
  goal: ["Goal", "⚽"], penalty_goal: ["Penalty goal", "⚽"], own_goal: ["Own goal", "⚽"], penalty_miss: ["Penalty missed", "✖"], penalty_save: ["Penalty saved", "🧤"],
  yellow_card: ["Yellow card", "🟨"], second_yellow_red: ["Second yellow", "🟨🟥"], second_yellow: ["Second yellow", "🟨🟥"], red_card: ["Red card", "🟥"],
  kickoff: ["Kick-off", "▶"], second_half_start: ["Second half", "▶"],
};
const KEY = new Set(["goal", "penalty_goal", "own_goal", "red_card", "second_yellow_red", "second_yellow", "penalty_miss", "penalty_save"]);

/**
 * Public match video. With a full-match video saved by the organiser, every goal, card and penalty becomes a moment:
 * tap it and the video jumps there (a few seconds early). A live stream link is shown as before.
 * Opening the page with ?t=SECONDS starts the video at that point (used by "Share this moment").
 */
export default function MatchVideoMoments({ match }) {
  const matchId = match?.id;
  const { data } = useQuery({ queryKey: ["match-video-moments", matchId], queryFn: () => matchVideoService.moments(matchId), enabled: !!matchId, staleTime: 60000 });
  const [start, setStart] = useState(() => { const t = Number(new URLSearchParams(window.location.search).get("t")); return Number.isFinite(t) && t > 0 ? t : null; });
  const [allMoments, setAllMoments] = useState(false);
  // Until the database function is available (or if it fails), fall back to the live stream link as before.
  // Skor Cast: the match desk can set a watch link and switch the LIVE badge on.
  const { data: cast } = useQuery({ queryKey: ["match-stream", matchId], enabled: !!matchId, staleTime: 30000, refetchInterval: (q) => (q.state.data?.is_live ? 60000 : false),
    queryFn: async () => { const { data: d, error } = await supabase.rpc("skor_match_stream", { p_match_id: matchId }); if (error) return null; return d; } });
  const stream = String(cast?.watch_url || match?.livestream_link || "").trim();
  const video = (cast?.is_live && /^https:\/\//i.test(stream) ? { url: stream, youtube_id: extractYouTubeId(stream) || null, synced: false } : null) || data?.video || (/^https?:\/\//i.test(stream) ? { url: stream, youtube_id: extractYouTubeId(stream) || null, synced: false } : null);
  const moments = useMemo(() => (data?.moments || []).filter(m => m.video_seconds != null), [data]);
  const shown = allMoments ? moments : moments.filter(m => KEY.has(m.type));
  useEffect(() => { if (start != null) document.getElementById("match-video")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [start]);

  if (!video?.url) return null;
  const live = cast?.is_live === true || String(match?.status || "").toLowerCase() === "live";
  const yt = video.youtube_id;
  const src = yt ? `https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1${start != null ? `&start=${Math.floor(start)}&autoplay=1` : ""}` : null;
  const teamName = side => (side === "home" ? match.home_team_name : side === "away" ? match.away_team_name : "");
  const share = async (m) => {
    const url = `${window.location.origin}${window.location.pathname}?t=${m.video_seconds}`;
    const [label] = LABEL[m.type] || [m.type];
    const text = `${label} ${m.minute}': ${m.player || teamName(m.side) || ""} (${match.home_team_name} v ${match.away_team_name})`;
    try { if (navigator.share) await navigator.share({ title: text, text, url }); else { await navigator.clipboard.writeText(url); toast.success("Moment link copied"); } } catch { /* cancelled */ }
  };

  return (
    <section id="match-video" className="mt-5 scroll-mt-20 overflow-hidden rounded-3xl border border-white/10 bg-[#0D1310]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-xl ${live ? "bg-red-500/15 text-red-300" : "bg-white/[.06] text-white/60"}`}>{live ? <Radio className="h-5 w-5" /> : <PlayCircle className="h-5 w-5" />}</span>
          <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{video.synced ? "Full match video" : "Match broadcast"}</p><h2 className="text-lg font-black">{live ? "Live now" : video.synced && moments.length ? "Watch every key moment" : "Watch match video"}</h2></div>
        </div>
        <a href={video.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 px-4 text-xs font-black text-white hover:bg-white/[.05]">Open on YouTube <ExternalLink className="h-4 w-4" /></a>
      </div>
      {src ? <div className="aspect-video bg-black"><iframe key={src} className="h-full w-full" src={src} title={`${match.home_team_name || "Home"} vs ${match.away_team_name || "Away"} video`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen loading="lazy" /></div>
        : <div className="p-6 text-center text-sm text-white/55">This video is on an external service. Use "Open" to watch.</div>}
      {video.synced && moments.length > 0 && <div className="px-4 py-4 sm:px-6">
        <div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs font-black uppercase tracking-wider text-white/45">Key moments</p>
          {moments.length !== shown.length || allMoments ? <button type="button" onClick={() => setAllMoments(v => !v)} className="text-xs font-bold text-[#BFFE00]">{allMoments ? "Goals and big moments only" : `Show all ${moments.length}`}</button> : null}</div>
        <ol className="grid gap-1.5 sm:grid-cols-2">{shown.map(m => { const [label, icon] = LABEL[m.type] || [m.type, "•"]; return (
          <li key={m.id} className="flex items-center gap-2 rounded-xl bg-white/[.03] pr-1">
            <button type="button" onClick={() => setStart(m.video_seconds)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/[.05]" aria-label={`Play ${label} ${m.minute} minutes`}>
              <span className="w-9 shrink-0 text-sm font-black text-[#BFFE00]">{m.minute}'</span>
              <span className="shrink-0" aria-hidden>{icon}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{m.player || label}</span><span className="block truncate text-[11px] text-white/40">{label}{teamName(m.side) ? ` · ${teamName(m.side)}` : ""} · {formatVideoTime(m.video_seconds)}</span></span>
            </button>
            {KEY.has(m.type) && <button type="button" onClick={() => share(m)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/40 hover:bg-white/[.06] hover:text-white" aria-label="Share this moment"><Share2 className="h-4 w-4" /></button>}
          </li>); })}</ol>
        <p className="mt-2 text-[11px] text-white/30">Moments are placed from the match clock and may be a few seconds off.</p>
      </div>}
    </section>
  );
}
