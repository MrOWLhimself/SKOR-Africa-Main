import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Radio, Save, Smartphone, Youtube } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { extractYouTubeId, matchVideoService, parseVideoTime, formatVideoTime } from "@/lib/matchVideoService";

const isSafePublicUrl = value => {
  try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; }
};

export function MatchBroadcastViewer({ match }) {
  const url = match?.livestream_link?.trim();
  const youtubeId = useMemo(() => extractYouTubeId(url), [url]);
  if (!url || !isSafePublicUrl(url)) return null;
  const live = String(match?.status || "").toLowerCase() === "live";
  return (
    <section className="mt-5 overflow-hidden rounded-3xl border border-white/10 bg-[#0D1310]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-xl ${live ? "bg-red-500/15 text-red-300" : "bg-white/[.06] text-white/60"}`}><Radio className="h-5 w-5" /></span><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Match broadcast</p><h2 className="text-lg font-black">{live ? "Live now" : "Watch match video"}</h2></div></div>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 px-4 text-xs font-black text-white hover:bg-white/[.05]">Open broadcast <ExternalLink className="h-4 w-4" /></a>
      </div>
      {youtubeId ? <div className="aspect-video bg-black"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${youtubeId}`} title={`${match.home_team_name || "Home"} vs ${match.away_team_name || "Away"} broadcast`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen loading="lazy" /></div> : <div className="p-6 text-center text-sm text-white/55">This match is streaming on an external service. Use “Open broadcast” to watch.</div>}
    </section>
  );
}

export default function MatchBroadcastPanel({ match }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState(match?.livestream_link || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => setUrl(match?.livestream_link || ""), [match?.livestream_link]);
  const youtubeId = useMemo(() => extractYouTubeId(url), [url]);
  const save = async () => {
    const clean = url.trim();
    if (clean && !isSafePublicUrl(clean)) return toast.error("Enter a complete public http or https link.");
    setSaving(true);
    try {
      await skor.entities.Match.update(match.id, { livestream_link: clean || null });
      await qc.invalidateQueries({ queryKey: ["match", match.id] });
      toast.success(clean ? "Match broadcast published" : "Match broadcast removed");
    } catch (error) { toast.error(error.message || "Could not save the broadcast link"); }
    finally { setSaving(false); }
  };
  return (
    <section className="overflow-hidden rounded-2xl border border-[#BFFE00]/20 bg-[#101812]">
      <div className="border-b border-white/[.06] px-4 py-4"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Live broadcast</p><h2 className="mt-1 text-xl font-black">Stream this match from your phone</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-white/45">Start the stream in YouTube or another broadcast app, then paste its public watch link here. YouTube links play directly on SKOR. Other services open in a secure new tab.</p></div>
      <div className="space-y-4 p-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <a href="https://www.youtube.com/live_dashboard" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm font-bold hover:border-red-400/40"><Youtube className="h-5 w-5 text-red-400" />Start YouTube Live</a>
          <a href="https://www.facebook.com/live/producer" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm font-bold hover:border-blue-400/40"><Smartphone className="h-5 w-5 text-blue-400" />Facebook Live</a>
          <a href="https://streamyard.com" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm font-bold hover:border-[#BFFE00]/40"><Radio className="h-5 w-5 text-[#BFFE00]" />External studio</a>
        </div>
        <div><label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-white/45">Public YouTube or streaming link</label><input type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://youtube.com/watch?v=..." className="min-h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4 text-sm text-white outline-none focus:border-[#BFFE00]/50" />{url && <p className="mt-2 text-xs text-white/40">{youtubeId ? "YouTube detected. The video will play inside the public match page." : "External provider detected. Fans will receive a watch button."}</p>}</div>
        <button onClick={save} disabled={saving} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-[#071008] disabled:opacity-50"><Save className="h-4 w-4" />{saving ? "Saving…" : "Publish broadcast"}</button>
      </div>
    </section>
  );
}

/**
 * Organiser: full-match video (replay) with sync times, so goals and cards become clickable moments for fans.
 * Upload the match to YouTube (unlisted is fine), paste the link and the two times from the video.
 */
export function MatchReplayVideoPanel({ match }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["match-video-moments", match?.id], queryFn: () => matchVideoService.moments(match.id), enabled: !!match?.id, retry: false });
  const saved = data?.video?.synced ? data.video : null;
  const [url, setUrl] = useState(""), [kickoff, setKickoff] = useState(""), [second, setSecond] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (saved) { setUrl(saved.url || ""); setKickoff(formatVideoTime(saved.kickoff_seconds)); } }, [saved?.url, saved?.kickoff_seconds]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (remove = false) => {
    const k = parseVideoTime(kickoff), s = parseVideoTime(second);
    if (!remove) {
      if (!extractYouTubeId(url)) return toast.error("Paste a YouTube link (youtube.com/watch?v=… or youtu.be/…).");
      if (Number.isNaN(k) || Number.isNaN(s)) return toast.error("Write times as minutes:seconds, for example 4:35 or 1:02:10.");
      if (s != null && s <= (k || 0)) return toast.error("The second half must start later in the video than kick-off.");
    }
    setBusy(true);
    try {
      await matchVideoService.setMatchVideo({ matchId: match.id, url: remove ? null : url.trim(), kickoffSeconds: k || 0, secondHalfSeconds: s });
      await qc.invalidateQueries({ queryKey: ["match-video-moments", match.id] });
      toast.success(remove ? "Match video removed" : "Match video saved. Fans can now jump to every goal and card.");
      if (remove) { setUrl(""); setKickoff(""); setSecond(""); }
    } catch (error) { toast.error(error.message || "Could not save the match video"); }
    finally { setBusy(false); }
  };
  const field = "min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-[#BFFE00]/50";
  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#101812]">
      <div className="border-b border-white/[.06] px-4 py-4"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Full match video</p><h2 className="mt-1 text-xl font-black">Turn the match video into highlights</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-white/45">Upload the whole match to YouTube ("Unlisted" is fine) and paste the link. Tell us where kick-off and the second half start in the video. Every goal, card and penalty on the Match Desk then becomes a moment fans can tap to watch and share.</p></div>
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <label className="sm:col-span-2 text-xs font-bold uppercase tracking-wider text-white/45">YouTube link<input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://youtu.be/…" className={`${field} mt-1.5 normal-case tracking-normal`} /></label>
        <label className="text-xs font-bold uppercase tracking-wider text-white/45">Kick-off is at (in the video)<input value={kickoff} onChange={e => setKickoff(e.target.value)} placeholder="e.g. 4:35" inputMode="numeric" className={`${field} mt-1.5 normal-case tracking-normal`} /></label>
        <label className="text-xs font-bold uppercase tracking-wider text-white/45">Second half starts at<input value={second} onChange={e => setSecond(e.target.value)} placeholder="e.g. 52:10 (optional)" inputMode="numeric" className={`${field} mt-1.5 normal-case tracking-normal`} /></label>
        <p className="sm:col-span-2 text-[11px] text-white/35">Without the second-half time, second-half moments assume the video ran straight through half-time and may land in the break.</p>
        <div className="sm:col-span-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => save(false)} disabled={busy || !url.trim()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-[#071008] disabled:opacity-50"><Save className="h-4 w-4" />{busy ? "Saving…" : saved ? "Update match video" : "Save match video"}</button>
          {saved && <button type="button" onClick={() => save(true)} disabled={busy} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold text-white/70">Remove</button>}
        </div>
        {saved && <a href={`/analyst/video?match=${encodeURIComponent(match.id)}`} className="sm:col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#BFFE00]/40 px-4 text-sm font-black text-[#BFFE00] hover:bg-[#BFFE00]/10">Tag actions from this video (analyst)</a>}
        {saved && data?.moments?.length > 0 && <p className="sm:col-span-2 text-xs text-[#BFFE00]">{data.moments.filter(m => m.video_seconds != null).length} moments are linked to the video on the public match page.</p>}
      </div>
    </section>
  );
}
