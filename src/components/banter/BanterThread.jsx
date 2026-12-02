import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff, Flag, Loader2, MessageCircle, MoreHorizontal, Reply, RotateCcw, Send, Trash2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { deleteBanter, getBanter, moderateBanter, postBanter, reactBanter, reportBanter } from "@/lib/fanEngagement";
import { BANTER_MAX, REACTIONS, banterProblem, timeAgo } from "@/lib/fanEngagementRules";

const SIDE_TONE = { home: "border-[#BFFE00]/40 bg-[#BFFE00]/10 text-[#D9FF74]", away: "border-sky-400/40 bg-sky-400/10 text-sky-200" };
const isLive = (s) => ["live", "1st half", "2nd half", "half time", "ht", "in progress", "extra time"].includes(String(s || "").toLowerCase());

function Message({ m, homeName, awayName, canModerate, signedIn, onReply, onChanged }) {
  const [menu, setMenu] = useState(false);
  const act = async (fn, ok) => { setMenu(false); try { await fn(); if (ok) toast.success(ok); onChanged(); } catch (e) { toast.error(e.message); } };
  const hidden = m.status !== "visible";
  const sideName = m.side === "home" ? homeName : m.side === "away" ? awayName : null;
  return (
    <li className={`group rounded-2xl border px-3.5 py-3 ${hidden ? "border-amber-400/30 bg-amber-400/[.04]" : "border-white/[.06] bg-white/[.025]"}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border text-xs font-black ${SIDE_TONE[m.side] || "border-white/10 bg-white/[.05] text-white/70"}`}>{String(m.name || "?").slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <b className="text-white">{m.name}{m.mine ? " (you)" : ""}</b>
            {sideName && <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SIDE_TONE[m.side]}`}>{sideName}</span>}
            <span className="text-white/35">{timeAgo(m.created_at)}</span>
            {hidden && <span className="text-[10px] font-bold text-amber-300">{m.hidden_reason || "Hidden"}{m.reports ? ` · ${m.reports} report${m.reports === 1 ? "" : "s"}` : ""}</span>}
          </div>
          {m.reply && <p className="mt-1 truncate border-l-2 border-white/15 pl-2 text-[11px] text-white/45">↪ {m.reply.name}: {m.reply.body || "message removed"}</p>}
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/90">{m.body ?? "Message hidden"}</p>
          {!hidden && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {REACTIONS.map((r) => { const n = m.reactions?.[r.key] || 0; const on = m.my_reactions?.includes(r.key); if (!n && !signedIn) return null; return (
                <button key={r.key} type="button" aria-label={`${r.label}${n ? `, ${n}` : ""}`} aria-pressed={on} disabled={!signedIn}
                  onClick={() => act(() => reactBanter(m.id, r.key))}
                  className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs transition ${on ? "border-[#BFFE00]/60 bg-[#BFFE00]/15" : n ? "border-white/10 bg-white/[.04]" : "border-transparent opacity-0 group-hover:opacity-60 focus:opacity-100 max-sm:opacity-40"}`}>
                  <span aria-hidden="true">{r.emoji}</span>{n > 0 && <span className="tabular-nums text-white/70">{n}</span>}
                </button>); })}
              {signedIn && <button type="button" onClick={() => onReply(m)} className="ml-1 inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs text-white/45 hover:text-white"><Reply className="h-3.5 w-3.5" />Reply</button>}
            </div>
          )}
        </div>
        {(signedIn || canModerate) && (
          <div className="relative">
            <button type="button" aria-label="Message options" onClick={() => setMenu((v) => !v)} className="grid h-8 w-8 place-items-center rounded-full text-white/40 hover:bg-white/[.06] hover:text-white"><MoreHorizontal className="h-4 w-4" /></button>
            {menu && (
              <div className="absolute right-0 top-9 z-20 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#121a15] py-1 text-sm shadow-2xl">
                {m.mine && <button type="button" onClick={() => act(() => deleteBanter(m.id), "Deleted")} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-white/[.06]"><Trash2 className="h-4 w-4" />Delete</button>}
                {!m.mine && signedIn && !hidden && <button type="button" onClick={() => act(() => reportBanter(m.id, "abuse"), "Reported. Thanks for keeping it clean.")} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-white/[.06]"><Flag className="h-4 w-4" />Report</button>}
                {canModerate && (hidden
                  ? <button type="button" onClick={() => act(() => moderateBanter(m.id, "restore"), "Restored")} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-white/[.06]"><RotateCcw className="h-4 w-4" />Restore</button>
                  : <button type="button" onClick={() => act(() => moderateBanter(m.id, "hide"), "Hidden")} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-white/[.06]"><EyeOff className="h-4 w-4" />Hide</button>)}
                {canModerate && <button type="button" onClick={() => act(() => moderateBanter(m.id, "remove"), "Removed")} className="flex w-full items-center gap-2 px-3 py-2 text-red-300 hover:bg-white/[.06]"><Trash2 className="h-4 w-4" />Remove</button>}
                {canModerate && !m.mine && <button type="button" onClick={() => act(() => moderateBanter(m.id, "hide", 24), "Hidden and author muted for 24 hours")} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-white/[.06]"><VolumeX className="h-4 w-4" />Hide + mute 24h</button>}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** Live banter for one match (matchId) or a competition's fan wall (no matchId). */
export default function BanterThread({ tournamentId, matchId = null, homeName = "Home", awayName = "Away", status = null, title = null, compact = false }) {
  const qc = useQueryClient();
  const key = ["banter", tournamentId, matchId];
  const [text, setText] = useState("");
  const [side, setSide] = useState(() => { try { return localStorage.getItem(`skor-banter-side-${matchId || tournamentId}`) || null; } catch { return null; } });
  const [replyTo, setReplyTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const live = isLive(status);
  const q = useInfiniteQuery({
    queryKey: key, enabled: !!tournamentId, initialPageParam: null,
    queryFn: ({ pageParam }) => getBanter({ tournamentId, matchId, before: pageParam, limit: compact ? 15 : 40 }),
    getNextPageParam: (last) => (last?.messages?.length >= (compact ? 15 : 40) ? last.messages[last.messages.length - 1].created_at : undefined),
    refetchInterval: live ? 8000 : 30000, refetchIntervalInBackground: false,
  });
  const head = q.data?.pages?.[0];
  const messages = useMemo(() => { const seen = new Set(); return (q.data?.pages || []).flatMap((p) => p?.messages || []).filter((m) => !seen.has(m.id) && seen.add(m.id)); }, [q.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const chooseSide = (s) => { const v = side === s ? null : s; setSide(v); try { if (v) localStorage.setItem(`skor-banter-side-${matchId || tournamentId}`, v); else localStorage.removeItem(`skor-banter-side-${matchId || tournamentId}`); } catch { /* preference only */ } };
  const problem = banterProblem(text);
  const send = async (e) => {
    e.preventDefault();
    if (problem) { toast.error(problem); return; }
    setBusy(true);
    try { await postBanter({ tournamentId, matchId, body: text.trim(), side: matchId ? side : null, replyTo: replyTo?.id || null }); setText(""); setReplyTo(null); refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  if (!tournamentId) return null;
  const counts = head?.counts || {};
  const sideTotal = (counts.home || 0) + (counts.away || 0);
  return (
    <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-white sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-black"><MessageCircle className="h-5 w-5 text-[#BFFE00]" />{title || (matchId ? "Match banter" : "Fan wall")}{live && <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-black text-red-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />LIVE</span>}</h3>
        <span className="text-xs text-white/40">{counts.total || 0} message{counts.total === 1 ? "" : "s"}</span>
      </div>

      {matchId && sideTotal > 0 && (
        <div className="mb-4">
          <div className="flex h-2 overflow-hidden rounded-full bg-white/10"><span className="bg-[#BFFE00]" style={{ width: `${(100 * counts.home) / sideTotal}%` }} /><span className="bg-sky-400" style={{ width: `${(100 * counts.away) / sideTotal}%` }} /></div>
          <div className="mt-1 flex justify-between text-[11px] text-white/50"><span>{homeName} fans {Math.round((100 * counts.home) / sideTotal)}%</span><span>{Math.round((100 * counts.away) / sideTotal)}% {awayName} fans</span></div>
        </div>
      )}

      {head && !head.enabled ? <p className="mb-4 rounded-xl border border-white/10 p-3 text-center text-sm text-white/55">The organiser has paused banter for this competition.</p>
        : head && !head.signed_in ? <p className="mb-4 rounded-xl border border-white/10 p-3 text-center text-sm text-white/60"><Link to={`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`} className="font-black text-[#BFFE00]">Sign in</Link> to join the banter.</p>
        : head?.muted_until ? <p className="mb-4 rounded-xl border border-amber-400/30 p-3 text-center text-sm text-amber-200">You are muted here until {new Date(head.muted_until).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.</p>
        : head && (
          <form onSubmit={send} className="mb-4 space-y-2">
            {matchId && <div className="flex gap-2"><span className="self-center text-[11px] font-bold text-white/45">I support</span>{[["home", homeName], ["away", awayName]].map(([s, n]) => <button key={s} type="button" aria-pressed={side === s} onClick={() => chooseSide(s)} className={`min-h-9 max-w-[40%] truncate rounded-full border px-3 text-xs font-bold ${side === s ? SIDE_TONE[s] : "border-white/10 text-white/55"}`}>{n}</button>)}</div>}
            {replyTo && <div className="flex items-center justify-between rounded-xl bg-white/[.04] px-3 py-2 text-xs text-white/60"><span className="truncate">Replying to <b className="text-white">{replyTo.name}</b>: {replyTo.body}</span><button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><X className="h-4 w-4" /></button></div>}
            <div className="flex items-end gap-2">
              <label className="sr-only" htmlFor={`banter-${matchId || tournamentId}`}>Your message</label>
              <textarea id={`banter-${matchId || tournamentId}`} value={text} onChange={(e) => setText(e.target.value.slice(0, BANTER_MAX + 20))} rows={1} maxLength={BANTER_MAX + 20}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(e); } }}
                placeholder={matchId ? "Say something about this match…" : "Talk to other fans…"} className="min-h-11 flex-1 resize-none rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm outline-none focus:border-[#BFFE00]" />
              <button type="submit" aria-label="Send" disabled={busy || !!problem} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#BFFE00] text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
            </div>
            <p className={`text-right text-[10px] ${text.length > BANTER_MAX ? "text-red-300" : "text-white/30"}`}>{text.length}/{BANTER_MAX} · Keep it fun. Abuse gets reported and hidden.</p>
          </form>
        )}

      {q.isLoading ? <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-[#BFFE00]" />
        : q.error ? <p className="py-6 text-center text-sm text-white/55">Banter could not be loaded.</p>
        : messages.length === 0 ? <p className="py-6 text-center text-sm text-white/50">No banter yet. Start it.</p>
        : (
          <ul className="space-y-2">
            {messages.map((m) => <Message key={m.id} m={m} homeName={homeName} awayName={awayName} canModerate={head?.can_moderate} signedIn={head?.signed_in && !head?.muted_until && head?.enabled} onReply={setReplyTo} onChanged={refresh} />)}
          </ul>
        )}
      {q.hasNextPage && <button type="button" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage} className="mt-3 min-h-10 w-full rounded-xl border border-white/10 text-xs font-bold text-white/60">{q.isFetchingNextPage ? "Loading…" : "Older messages"}</button>}
    </section>
  );
}
