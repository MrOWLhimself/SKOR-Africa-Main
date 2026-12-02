import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, EyeOff, Flag, Heart, Loader2, MessageCircle, Reply, RotateCcw, Shirt, Trash2, TrendingUp, Users, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { getBanterAnalytics, getFantasyAnalytics, moderateBanter, setBanterEnabled, setFantasyEnabled } from "@/lib/fanEngagement";

const roundLabel = (n) => (n < 100000 ? `Round ${n}` : `Week of ${new Date(Date.UTC(2000, 0, 3) + (n - 100000) * 7 * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`);

const n = (v) => Number(v || 0).toLocaleString();
const Stat = ({ label, value, Icon }) => <div className="rounded-2xl border border-border bg-card p-4"><Icon className="h-4 w-4 text-primary" /><p className="mt-2 text-2xl font-black tabular-nums">{typeof value === "string" ? value : n(value)}</p><p className="text-xs text-muted-foreground">{label}</p></div>;
const Toggle = ({ on, busy, onClick, label }) => <button type="button" disabled={busy} onClick={onClick} aria-pressed={on} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-black ${on ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}>{label} {on ? "on" : "off"}</button>;
const Empty = ({ children }) => <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">{children}</p>;

function useToggle(key, fn, tournamentId, enabled, what) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return [busy, async () => {
    setBusy(true);
    try { await fn(tournamentId, !enabled); toast.success(`${what} turned ${enabled ? "off" : "on"}`); qc.invalidateQueries({ queryKey: key }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }];
}

export function OrganizerBanterPanel({ tournamentId, tournamentName }) {
  const qc = useQueryClient();
  const key = ["banter-analytics", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getBanterAnalytics(tournamentId), enabled: !!tournamentId, refetchInterval: 30000 });
  const enabled = data?.enabled !== false;
  const [busy, toggle] = useToggle(key, setBanterEnabled, tournamentId, enabled, "Banter");
  if (!tournamentId) return <Empty>Choose a season with a tournament to see banter.</Empty>;
  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <Empty>{error.message}</Empty>;
  const t = data.totals || {};
  const act = async (id, action, hours, ok) => { try { await moderateBanter(id, action, hours); toast.success(ok); qc.invalidateQueries({ queryKey: key }); } catch (e) { toast.error(e.message); } };
  const maxDay = Math.max(1, ...(data.daily || []).map((d) => d.messages));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-heading text-2xl">Banter</h2><p className="text-sm text-muted-foreground">Live chat on every {tournamentName || "competition"} match and a fan wall on the Fan Zone. Swear words are masked, links are blocked, and three reports hide a message until you review it.</p></div>
        <Toggle on={enabled} busy={busy} onClick={toggle} label="Banter" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Messages" value={t.messages} Icon={MessageCircle} /><Stat label="Fans talking" value={t.fans} Icon={Users} />
        <Stat label="Reactions" value={t.reactions} Icon={Heart} /><Stat label="Replies" value={t.replies} Icon={Reply} />
        <Stat label="Last 7 days" value={t.last_7_days} Icon={TrendingUp} /><Stat label="Reports" value={t.reports} Icon={Flag} />
        <Stat label="Hidden" value={t.hidden} Icon={EyeOff} /><Stat label="Muted now" value={t.muted} Icon={VolumeX} />
      </div>

      <section className="rounded-2xl border border-border bg-card p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-black"><Flag className="h-4 w-4 text-amber-500" />Review queue ({data.queue?.length || 0})</p>
        {!data.queue?.length ? <p className="text-sm text-muted-foreground">Nothing to review.</p> : (
          <ul className="divide-y divide-border">{data.queue.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground"><b className="text-foreground">{m.name}</b> · {new Date(m.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {m.status === "hidden" ? (m.hidden_reason || "Hidden") : "Visible"} · {m.reports || 0} report{m.reports === 1 ? "" : "s"}</p><p className="mt-1 break-words text-sm">{m.body}</p></div>
              <div className="flex flex-wrap gap-1.5">
                {m.status === "hidden" ? <button type="button" onClick={() => act(m.id, "restore", null, "Restored")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold"><RotateCcw className="h-3.5 w-3.5" />Restore</button>
                  : <button type="button" onClick={() => act(m.id, "hide", null, "Hidden")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold"><EyeOff className="h-3.5 w-3.5" />Hide</button>}
                <button type="button" onClick={() => act(m.id, "remove", null, "Removed")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold text-red-500"><Trash2 className="h-3.5 w-3.5" />Remove</button>
                <button type="button" onClick={() => act(m.id, "remove", 24 * 7, "Removed and author muted for 7 days")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold"><VolumeX className="h-3.5 w-3.5" />Remove + mute 7d</button>
              </div>
            </li>))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Messages per day</p>
          {!data.daily?.length ? <p className="text-sm text-muted-foreground">No banter yet.</p> : <div className="flex items-end gap-1" style={{ height: 96 }}>{data.daily.map((d) => <div key={d.day} title={`${d.day}: ${d.messages}`} className="flex-1 rounded-t bg-primary/70" style={{ height: `${Math.max(6, (100 * d.messages) / maxDay)}%` }} />)}</div>}
          <p className="mb-2 mt-5 text-sm font-black">Loudest fans</p>
          {!data.top_fans?.length ? <p className="text-sm text-muted-foreground">—</p> : <ol className="space-y-1.5 text-sm">{data.top_fans.map((f, i) => <li key={`${f.name}-${i}`} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {f.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{f.messages} msgs · {f.reactions} reactions</span></li>)}</ol>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Busiest matches</p>
          {!data.matches?.length ? <p className="text-sm text-muted-foreground">No match banter yet.</p> : (
            <ul className="space-y-3">{data.matches.map((m) => { const s = (m.home_fans || 0) + (m.away_fans || 0); return (
              <li key={m.id}><div className="flex justify-between gap-2 text-sm"><span className="truncate font-bold">{m.home} vs {m.away}</span><span className="shrink-0 text-muted-foreground">{m.messages} msgs · {m.fans} fans</span></div>
                {s > 0 && <><div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted"><span className="bg-primary" style={{ width: `${(100 * m.home_fans) / s}%` }} /><span className="bg-sky-500" style={{ width: `${(100 * m.away_fans) / s}%` }} /></div><p className="mt-0.5 text-[11px] text-muted-foreground">Home fans {Math.round((100 * m.home_fans) / s)}% · Away fans {Math.round((100 * m.away_fans) / s)}%</p></>}
              </li>); })}</ul>
          )}
        </section>
      </div>
    </div>
  );
}

export function OrganizerFantasyPanel({ tournamentId, tournamentName }) {
  const key = ["fantasy-analytics", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getFantasyAnalytics(tournamentId), enabled: !!tournamentId, refetchInterval: 60000 });
  const enabled = data?.enabled !== false;
  const [busy, toggle] = useToggle(key, setFantasyEnabled, tournamentId, enabled, "Fantasy");
  if (!tournamentId) return <Empty>Choose a season with a tournament to see fantasy.</Empty>;
  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <Empty>{error.message}</Empty>;
  const t = data.totals || {};
  const link = `${window.location.origin}/fantasy/${encodeURIComponent(tournamentId)}`;
  const maxRound = Math.max(1, ...(data.rounds || []).map((r) => r.best || 0));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-heading text-2xl">Fantasy</h2><p className="text-sm text-muted-foreground">Fans pick 11 players from {tournamentName || "your competition"}. Points come from your match records. Next deadline: {data.open_round ? `${data.open_round.label}, ${new Date(data.open_round.deadline).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "no round scheduled"}.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Could not copy"))} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-bold"><Copy className="h-4 w-4" />Copy fantasy link</button>
          <Toggle on={enabled} busy={busy} onClick={toggle} label="Fantasy" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Fantasy teams" value={t.teams} Icon={Shirt} /><Stat label="New this week" value={t.new_7_days} Icon={Users} />
        <Stat label="Updated this week" value={t.updated_7_days} Icon={TrendingUp} /><Stat label="Average points" value={t.avg_points ?? 0} Icon={Heart} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Most picked players</p>
          {!data.most_picked?.length ? <p className="text-sm text-muted-foreground">No teams yet. Share the fantasy link with your fans.</p> : <ol className="space-y-1.5 text-sm">{data.most_picked.map((p, i) => <li key={`${p.name}-${i}`} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {p.name} <span className="text-muted-foreground">· {p.slot} · {p.team}</span></span><span className="shrink-0 tabular-nums text-muted-foreground">{p.teams} teams{p.captain ? ` · ${p.captain}× C` : ""}</span></li>)}</ol>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Top scoring players</p>
          {!data.top_players?.length ? <p className="text-sm text-muted-foreground">Appears after the first finished match.</p> : <ol className="space-y-1.5 text-sm">{data.top_players.map((p, i) => <li key={`${p.name}-${i}`} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {p.name} <span className="text-muted-foreground">· {p.slot} · {p.team}</span></span><b className="shrink-0 tabular-nums">{p.points}</b></li>)}</ol>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Top fantasy teams</p>
          {!data.top_teams?.length ? <p className="text-sm text-muted-foreground">—</p> : <ol className="space-y-1.5 text-sm">{data.top_teams.map((r, i) => <li key={`${r.team}-${i}`} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {r.team} <span className="text-muted-foreground">· {r.manager}</span></span><b className="shrink-0 tabular-nums">{r.points}</b></li>)}</ol>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-black">Points per round (average vs best)</p>
          {!data.rounds?.length ? <p className="text-sm text-muted-foreground">—</p> : <ul className="space-y-2">{data.rounds.map((r) => <li key={r.round_no} className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-2 text-xs"><span className="truncate text-muted-foreground">{roundLabel(r.round_no)}</span><span className="relative h-2.5 rounded-full bg-muted"><span className="absolute inset-y-0 left-0 rounded-full bg-primary/30" style={{ width: `${(100 * r.best) / maxRound}%` }} /><span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${(100 * Math.max(0, r.avg)) / maxRound}%` }} /></span><span className="text-right tabular-nums">{r.avg} / {r.best}</span></li>)}</ul>}
        </section>
      </div>
    </div>
  );
}
