import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Keyboard, Loader2, Pause, Play, RefreshCw, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { matchVideoService, formatVideoTime } from "@/lib/matchVideoService";
import { ACTION_GROUPS, VIDEO_ACTIONS, clockLabel, deleteVideoTag, officialLineup, recentTags, recordVideoTag, refreshMatchStats, videoToClock } from "@/lib/videoTagging";

// 18 optional pitch zones (6 columns x 3 rows), home attacking left to right (same as the Match Desk).
const ZONES = Array.from({ length: 18 }, (_, i) => ({ id: i + 1, x: ((i % 6) + 0.5) * (100 / 6), y: (Math.floor(i / 6) + 0.5) * (100 / 3) }));
const TONE = { good: "border-emerald-500/40 hover:bg-emerald-500/15", bad: "border-red-500/40 hover:bg-red-500/15", warn: "border-amber-500/40 hover:bg-amber-500/15", info: "border-white/15 hover:bg-white/10" };
const ACTION_NAME = Object.fromEntries(VIDEO_ACTIONS.map((a) => [`${a.code}|${a.outcome || ""}`, a.label]));

let ytApi;
function loadYouTubeApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.async = true; document.head.appendChild(s);
  });
  return ytApi;
}

/** Analyst tagging from the full-match video: pick a player, tap what they did; the video time becomes the match minute. */
export default function AnalystVideoTagger() {
  const [params] = useSearchParams();
  const matchId = params.get("match");
  const qc = useQueryClient();
  const [holderEl, setHolderEl] = useState(null), player = useRef(null);
  const [now, setNow] = useState(0), [playing, setPlaying] = useState(false), [rate, setRate] = useState(1);
  const [side, setSide] = useState("home"), [picked, setPicked] = useState(null), [zone, setZone] = useState(null), [useZones, setUseZones] = useState(false);
  const [busy, setBusy] = useState(false), [refreshing, setRefreshing] = useState(false), [showKeys, setShowKeys] = useState(false);

  const matchQ = useQuery({ queryKey: ["tagger-match", matchId], enabled: !!matchId, queryFn: async () => (await skor.entities.Match.filter({ id: matchId }))[0] || null });
  const videoQ = useQuery({ queryKey: ["match-video-moments", matchId], enabled: !!matchId, queryFn: () => matchVideoService.moments(matchId) });
  const lineupQ = useQuery({ queryKey: ["tagger-lineup", matchId], enabled: !!matchId, queryFn: () => officialLineup(matchId) });
  const tagsQ = useQuery({ queryKey: ["tagger-tags", matchId], enabled: !!matchId, queryFn: () => recentTags(matchId), retry: false });

  const match = matchQ.data, video = videoQ.data?.video;
  const teams = useMemo(() => {
    const byTeam = Object.fromEntries((lineupQ.data?.teams || []).map((t) => [t.team_id, t.players || []]));
    return {
      home: { id: match?.home_team_id, name: match?.home_team_name || "Home", players: byTeam[match?.home_team_id] || [] },
      away: { id: match?.away_team_id, name: match?.away_team_name || "Away", players: byTeam[match?.away_team_id] || [] },
    };
  }, [lineupQ.data, match]);
  const nameOf = useMemo(() => { const m = {}; for (const t of Object.values(teams)) for (const p of t.players) m[p.tournament_player_id] = `${p.jersey_number != null ? `#${p.jersey_number} ` : ""}${p.display_name}`; return m; }, [teams]);
  const team = teams[side];
  const where = videoToClock(now, video);

  // YouTube player with the JS API (so we can read the current time).
  useEffect(() => {
    if (!video?.youtube_id || !holderEl) return undefined;
    let cancelled = false, timer;
    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const mount = document.createElement('div'); holderEl.replaceChildren(mount);
      player.current = new YT.Player(mount, {
        videoId: video.youtube_id, playerVars: { rel: 0, playsinline: 1, modestbranding: 1, start: Math.floor(Number(video.kickoff_seconds) || 0) },
        events: { onStateChange: (e) => setPlaying(e.data === YT.PlayerState.PLAYING) },
      });
      timer = setInterval(() => { const t = player.current?.getCurrentTime?.(); if (typeof t === "number") setNow(t); }, 250);
    });
    return () => { cancelled = true; clearInterval(timer); try { player.current?.destroy?.(); } catch { /* ignore */ } player.current = null; };
  }, [video?.youtube_id, holderEl]); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = useCallback((delta) => { const p = player.current; if (!p?.getCurrentTime) return; p.seekTo(Math.max(0, p.getCurrentTime() + delta), true); }, []);
  const seekTo = useCallback((t) => { player.current?.seekTo?.(Math.max(0, t - 2), true); }, []);
  const toggle = useCallback(() => { const p = player.current; if (!p) return; if (playing) p.pauseVideo(); else p.playVideo(); }, [playing]);
  const setSpeed = (r) => { setRate(r); player.current?.setPlaybackRate?.(r); };

  const tag = useCallback(async (action) => {
    if (busy) return;
    if (!picked) return toast.error("Pick a player first.");
    const pos = videoToClock(player.current?.getCurrentTime?.() ?? now, video);
    if (pos.beforeKickoff) return toast.error("The video is before kick-off. Move to the moment in the match.");
    if (pos.halfTime) return toast.error("The video looks like it is in the half-time break.");
    setBusy(true);
    try {
      await recordVideoTag({ matchId, teamId: team.id, playerId: picked.tournament_player_id, action, clock: pos.clock, period: pos.period, videoSeconds: player.current?.getCurrentTime?.() ?? now, zone: useZones ? zone : null });
      toast.success(`${action.label} · ${picked.display_name} · ${clockLabel(pos.clock)}`, { duration: 1200 });
      setZone(null);
      qc.invalidateQueries({ queryKey: ["tagger-tags", matchId] });
    } catch (e) { toast.error(e.message || "Could not save the tag"); }
    finally { setBusy(false); }
  }, [busy, picked, now, video, matchId, team?.id, useZones, zone, qc]);

  // Keyboard: space play/pause, arrows seek, 1/2 team, letter keys = actions.
  useEffect(() => {
    const onKey = (e) => {
      if (/input|textarea|select/i.test(e.target?.tagName)) return;
      if (e.key === " ") { e.preventDefault(); toggle(); return; }
      if (e.key === "ArrowLeft") { seek(e.shiftKey ? -15 : -5); return; }
      if (e.key === "ArrowRight") { seek(e.shiftKey ? 15 : 5); return; }
      if (e.key === "1") { setSide("home"); setPicked(null); return; }
      if (e.key === "2") { setSide("away"); setPicked(null); return; }
      const a = VIDEO_ACTIONS.find((x) => x.key === e.key.toLowerCase());
      if (a) { e.preventDefault(); tag(a); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, tag]);

  const remove = async (t) => {
    try { await deleteVideoTag(t.id); qc.invalidateQueries({ queryKey: ["tagger-tags", matchId] }); toast.success("Tag removed"); }
    catch (e) { toast.error(e.message || "Could not remove the tag"); }
  };
  const refresh = async () => {
    setRefreshing(true);
    try { const r = await refreshMatchStats(matchId); toast.success(`Player stats updated from ${r?.analysis_events ?? 0} tagged actions.`); }
    catch (e) { toast.error(e.message || "Could not update stats"); }
    finally { setRefreshing(false); }
  };

  if (!matchId) return <Shell><p className="text-white/60">Open the tagger from a match page (Edit, Full match video, Tag actions from this video).</p></Shell>;
  if (matchQ.isLoading || videoQ.isLoading || lineupQ.isLoading) return <Shell><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></Shell>;
  const back = <Link to={`/matches/${encodeURIComponent(matchId)}`} className="inline-flex items-center gap-1 text-sm text-white/50 hover:text-white"><ArrowLeft className="h-4 w-4" />Back to match</Link>;
  if (!video?.synced || !video?.youtube_id) return <Shell>{back}<h1 className="mt-4 text-2xl font-black">Add the match video first</h1><p className="mt-2 text-white/60">On the match page, open Edit, then "Full match video": paste the YouTube link and the kick-off time in the video.</p></Shell>;
  if (!teams.home.players.length && !teams.away.players.length) return <Shell>{back}<h1 className="mt-4 text-2xl font-black">No locked lineup for this match</h1><p className="mt-2 text-white/60">Tags are linked to players in the official lineup. Approve and lock at least one team's lineup, then come back.</p></Shell>;

  const tags = (tagsQ.data || []).filter((t) => t.source === "ANALYST_VIDEO");
  const starters = team.players.filter((p) => p.is_starting), bench = team.players.filter((p) => !p.is_starting);
  return (
    <div className="min-h-screen bg-[#07100B] text-white">
      <div className="mx-auto max-w-[1500px] px-3 py-4 sm:px-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          {back}
          <h1 className="min-w-0 flex-1 truncate text-lg font-black sm:text-xl">Video tagging · {match?.home_team_name} v {match?.away_team_name}</h1>
          <span className="rounded-full bg-white/[.06] px-3 py-1 text-xs font-bold">{tags.length} tags</span>
          <button type="button" onClick={() => setShowKeys((v) => !v)} className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs font-bold"><Keyboard className="h-4 w-4" />Shortcuts</button>
          <button type="button" onClick={refresh} disabled={refreshing} className="inline-flex items-center gap-1 rounded-xl bg-[#BFFE00] px-3 py-2 text-xs font-black text-black disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Update player stats</button>
        </div>
        {showKeys && <p className="mb-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-xs text-white/60">Space play/pause · ← → 5 s (Shift: 15 s) · 1 home, 2 away · letter on each button records that action for the picked player.</p>}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)]">
          <div className="space-y-3">
            <div className="aspect-video overflow-hidden rounded-2xl bg-black"><div ref={setHolderEl} className="h-full w-full [&_iframe]:h-full [&_iframe]:w-full" /></div>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[.03] p-3">
              <button type="button" onClick={() => seek(-5)} className="rounded-lg border border-white/10 p-2" aria-label="Back 5 seconds"><RotateCcw className="h-4 w-4" /></button>
              <button type="button" onClick={toggle} className="rounded-lg bg-white/10 p-2" aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
              <button type="button" onClick={() => seek(5)} className="rounded-lg border border-white/10 p-2" aria-label="Forward 5 seconds"><RotateCw className="h-4 w-4" /></button>
              <div className="flex gap-1">{[0.5, 1, 1.5, 2].map((r) => <button key={r} type="button" onClick={() => setSpeed(r)} className={`rounded-lg px-2 py-1 text-xs font-bold ${rate === r ? "bg-[#BFFE00] text-black" : "border border-white/10"}`}>{r}×</button>)}</div>
              <span className="ml-auto text-right text-xs text-white/50">Video {formatVideoTime(now)}<br /><b className={`text-base ${where.beforeKickoff || where.halfTime ? "text-amber-300" : "text-[#BFFE00]"}`}>{where.beforeKickoff ? "Before kick-off" : where.halfTime ? "Half-time?" : `${clockLabel(where.clock)} · ${where.period === "SECOND_HALF" ? "2nd half" : "1st half"}`}</b></span>
            </div>
            <section className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
              <p className="mb-2 text-xs font-black uppercase tracking-wider text-white/45">Tagged from this video</p>
              {tags.length === 0 ? <p className="py-4 text-center text-sm text-white/40">No tags yet. Pick a player and tap what they did.</p>
                : <ol className="max-h-72 space-y-1 overflow-y-auto pr-1">{tags.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 rounded-lg bg-white/[.03] px-2 py-1.5 text-sm">
                    <button type="button" onClick={() => t.metadata?.video_seconds != null && seekTo(Number(t.metadata.video_seconds))} className="flex min-w-0 flex-1 items-center gap-2 text-left" title="Watch this moment">
                      <span className="w-12 shrink-0 font-black tabular-nums text-[#BFFE00]">{t.minute}:{String(t.second || 0).padStart(2, "0")}</span>
                      <span className="min-w-0 flex-1 truncate">{ACTION_NAME[`${t.event_type}|${t.outcome || ""}`] || `${t.event_type}${t.outcome ? ` ${t.outcome.toLowerCase()}` : ""}`} · <span className="text-white/60">{nameOf[t.player_id] || nameOf[t.tournament_player_id] || "Player"}</span></span>
                    </button>
                    <button type="button" onClick={() => remove(t)} className="rounded p-1 text-white/40 hover:bg-red-500/15 hover:text-red-300" aria-label="Remove tag"><Trash2 className="h-4 w-4" /></button>
                  </li>))}</ol>}
            </section>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">{["home", "away"].map((s, i) => <button key={s} type="button" onClick={() => { setSide(s); setPicked(null); }} className={`truncate rounded-xl px-3 py-2.5 text-sm font-black ${side === s ? "bg-[#BFFE00] text-black" : "border border-white/10"}`}>{i + 1} · {teams[s].name}</button>)}</div>
            <section className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
              {team.players.length === 0 ? <p className="py-4 text-center text-sm text-white/40">{team.name} has no locked lineup.</p> : <>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">{starters.map((p) => <PlayerBtn key={p.id} p={p} on={picked?.id === p.id} pick={setPicked} />)}</div>
                {bench.length > 0 && <><p className="mb-1 mt-2 text-[10px] font-black uppercase tracking-wider text-white/35">Bench</p><div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">{bench.map((p) => <PlayerBtn key={p.id} p={p} on={picked?.id === p.id} pick={setPicked} />)}</div></>}
              </>}
            </section>
            <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={useZones} onChange={(e) => { setUseZones(e.target.checked); setZone(null); }} />Also mark where on the pitch (for maps)</label>
            {useZones && <div className="relative grid aspect-[2/1] grid-cols-6 grid-rows-3 overflow-hidden rounded-xl border border-emerald-500/30 bg-emerald-900/30">
              {ZONES.map((z) => <button key={z.id} type="button" onClick={() => setZone(z)} className={`border border-white/5 ${zone?.id === z.id ? "bg-[#BFFE00]/50" : "hover:bg-white/10"}`} aria-label={`Zone ${z.id}`} />)}
              <span className="pointer-events-none absolute left-2 top-1 text-[10px] text-white/40">{teams.home.name} attacking →</span>
            </div>}
            {ACTION_GROUPS.map((g) => <section key={g}>
              <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-white/35">{g}</p>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">{VIDEO_ACTIONS.filter((a) => a.group === g).map((a) => (
                <button key={a.key} type="button" disabled={busy || !picked} onClick={() => tag(a)} className={`relative rounded-xl border bg-white/[.02] px-2 py-2.5 text-xs font-bold disabled:opacity-40 ${TONE[a.tone]}`}>
                  {a.label}<span className="absolute right-1 top-0.5 text-[9px] uppercase text-white/30">{a.key}</span></button>))}</div>
            </section>)}
            <p className="text-[11px] text-white/35">Tags feed player stats, passing and defensive maps and ratings. They never change the score or the official record. Press "Update player stats" when you finish.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerBtn({ p, on, pick }) {
  return <button type="button" onClick={() => pick(on ? null : p)} className={`min-w-0 rounded-xl px-2 py-2 text-left ${on ? "bg-[#BFFE00] text-black" : "border border-white/10 hover:bg-white/[.06]"}`}>
    <span className="block text-sm font-black">{p.jersey_number != null ? `#${p.jersey_number}` : "–"}{p.is_goalkeeper ? " GK" : ""}</span>
    <span className="block truncate text-[11px] opacity-80">{p.display_name}</span></button>;
}

function Shell({ children }) {
  return <div className="grid min-h-screen place-items-center bg-[#07100B] px-4 text-white"><div className="max-w-lg text-center">{children}</div></div>;
}
