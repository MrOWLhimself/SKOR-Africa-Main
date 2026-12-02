import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Copy, ExternalLink, Eye, Loader2, Lock, Plus, Share2, Trash2, Unlock, Users, Vote, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { copyPollLink, getPollAnalytics, pct, pollUrl, shareTargets, trackPoll } from "@/lib/polls";

/** Polls for one tournament: create, share, open/close and see reach and engagement. */
export default function OrganizerPollsPanel({ tournamentId, tournamentName }) {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);
  const key = ["poll-analytics", tournamentId];
  const { data: polls = [], isLoading, error } = useQuery({ queryKey: key, queryFn: () => getPollAnalytics(tournamentId), enabled: !!tournamentId, refetchInterval: 30000 });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const totals = useMemo(() => polls.reduce((a, p) => ({ reach: a.reach + p.reach, votes: a.votes + p.votes, shares: a.shares + p.shares, views: a.views + p.views }), { reach: 0, votes: 0, shares: 0, views: 0 }), [polls]);

  const update = async (p, patch, msg) => {
    const { error: e } = await supabase.from("tournament_polls").update(patch).eq("id", p.id);
    if (e) toast.error(e.message); else { toast.success(msg); refresh(); }
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete the poll "${p.question}" and its ${p.votes} votes?`)) return;
    const { error: e } = await supabase.from("tournament_polls").delete().eq("id", p.id);
    if (e) toast.error(e.message); else { toast.success("Poll deleted"); refresh(); }
  };

  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament to run polls.</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-heading text-2xl">Polls & fan votes</h2><p className="text-sm text-muted-foreground">Create a poll, share the link anywhere, and see who it reached.</p></div>
        <button type="button" onClick={() => setCreating(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><Plus className="h-4 w-4" />New poll</button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["People reached", totals.reach, Users], ["Poll views", totals.views, Eye], ["Votes", totals.votes, Vote], ["Shares", totals.shares, Share2]].map(([label, v, Icon]) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-4"><Icon className="h-4 w-4 text-primary" /><p className="mt-2 text-2xl font-black tabular-nums">{Number(v).toLocaleString()}</p><p className="text-xs text-muted-foreground">{label}</p></div>
        ))}
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading polls…</p> : error ? <p className="text-sm text-red-400">{error.message}</p> : !polls.length ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center"><Vote className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-2 font-black">No polls yet</p><p className="text-sm text-muted-foreground">Try "Who wins the final?" or "Player of the week". Fans can vote without an account.</p></div>
      ) : (
        <div className="space-y-3">{polls.map((p) => {
          const expanded = openId === p.id;
          const conversion = pct(p.votes, p.reach);
          return (
            <div key={p.id} className="rounded-2xl border border-border bg-card">
              <button type="button" onClick={() => setOpenId(expanded ? null : p.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-black">{p.question}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{p.open ? "Open" : "Closed"}{!p.is_visible ? " · hidden" : ""} · {p.reach} reached · {p.votes} votes · {conversion}% voted · {p.shares} shares</span>
                </span>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </button>
              {expanded && (
                <div className="space-y-4 border-t border-border p-4">
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">Results</p>
                      {(p.results || []).slice().sort((a, b) => b.votes - a.votes).map((r) => (
                        <div key={r.id} className="mb-1.5">
                          <div className="flex justify-between text-sm"><span className="truncate">{r.text}</span><span className="font-mono font-bold">{r.votes} · {pct(r.votes, p.votes)}%</span></div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-primary" style={{ width: `${pct(r.votes, p.votes)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-3 text-sm">
                      <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Engagement</p>
                      <Row label="Views (one per device per hour)" value={p.views} />
                      <Row label="People reached" value={p.reach} />
                      <Row label="Voted after seeing it" value={`${conversion}%`} />
                      <Row label="Signed-in / guest votes" value={`${p.signed_in_votes} / ${p.guest_votes}`} />
                      <Row label="Fans can change their vote" value={p.allow_vote_change ? "Yes" : "No"} />
                      <Row label="Shares" value={Object.entries(p.shares_by_channel || {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "0"} />
                      <Row label="Votes came from" value={Object.entries(p.votes_by_source || {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"} />
                      {p.daily?.length > 0 && <div><p className="mb-1 text-xs text-muted-foreground">Daily views / votes</p><div className="flex items-end gap-1" style={{ height: 56 }}>{p.daily.slice(-14).map((d) => { const max = Math.max(1, ...p.daily.map((x) => x.views)); return <div key={d.day} title={`${d.day}: ${d.views} views, ${d.votes} votes`} className="flex-1 rounded-t bg-primary/60" style={{ height: `${Math.max(6, (100 * d.views) / max)}%` }} />; })}</div></div>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => copyPollLink(p.id, p.share_code).then(() => toast.success("Link copied"))} className="btn-o"><Copy className="h-4 w-4" />Copy link</button>
                    {shareTargets(p.share_code, p.question).slice(0, 2).map((t) => <a key={t.key} href={t.href} target="_blank" rel="noopener noreferrer" onClick={() => trackPoll(p.id, "share", t.key)} className="btn-o"><Share2 className="h-4 w-4" />{t.label}</a>)}
                    <a href={pollUrl(p.share_code)} target="_blank" rel="noopener noreferrer" className="btn-o"><ExternalLink className="h-4 w-4" />Open</a>
                    <button type="button" onClick={() => update(p, { voting_open: !p.open, closes_at: null }, p.open ? "Voting closed" : "Voting opened")} className="btn-o">{p.open ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}{p.open ? "Close voting" : "Reopen"}</button>
                    <button type="button" onClick={() => update(p, { allow_vote_change: !p.allow_vote_change }, p.allow_vote_change ? "Votes can no longer be changed" : "Fans can now change their vote")} className="btn-o">{p.allow_vote_change ? "Lock votes" : "Allow vote changes"}</button>
                    <button type="button" onClick={() => update(p, { is_visible: !p.is_visible }, p.is_visible ? "Poll hidden" : "Poll visible")} className="btn-o"><Eye className="h-4 w-4" />{p.is_visible ? "Hide" : "Show"}</button>
                    <button type="button" onClick={() => remove(p)} className="btn-o text-red-300"><Trash2 className="h-4 w-4" />Delete</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}</div>
      )}
      <style>{".btn-o{display:inline-flex;align-items:center;gap:.4rem;min-height:2.6rem;border-radius:.75rem;border:1px solid hsl(var(--border));padding:0 .85rem;font-size:.8rem;font-weight:700}.btn-o:hover{border-color:hsl(var(--primary)/.5)}"}</style>
      {creating && <CreatePoll tournamentId={tournamentId} tournamentName={tournamentName} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); refresh(); }} />}
    </div>
  );
}

const Row = ({ label, value }) => <div className="flex justify-between gap-3 border-b border-border/50 pb-1.5"><span className="text-muted-foreground">{label}</span><span className="text-right font-semibold">{value}</span></div>;

function CreatePoll({ tournamentId, onClose, onCreated }) {
  const { user } = useAuth();
  const [type, setType] = useState("poll");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [picked, setPicked] = useState([]);
  const [search, setSearch] = useState("");
  const [closes, setCloses] = useState("");
  const [flags, setFlags] = useState({ show_results: true, allow_guest_votes: true, allow_multiple: false, allow_vote_change: false });
  const [busy, setBusy] = useState(false);
  const { data: players = [] } = useQuery({
    queryKey: ["poll-players", tournamentId],
    queryFn: async () => { const { data, error } = await supabase.from("tournament_players").select("id,display_name,team_id,jersey_number").eq("tournament_id", tournamentId).order("display_name").limit(1000); if (error) throw error; return data || []; },
    enabled: type === "voting",
  });
  const filtered = players.filter((p) => !search || p.display_name?.toLowerCase().includes(search.toLowerCase())).slice(0, 60);
  const save = async () => {
    const alternatives = type === "poll"
      ? options.map((t) => t.trim()).filter(Boolean).map((t, i) => ({ id: String(i + 1), text: t }))
      : players.filter((p) => picked.includes(p.id)).map((p) => ({ id: p.id, player_id: p.id, text: p.display_name, player_name: p.display_name }));
    if (question.trim().length < 5) { toast.error("Write the question"); return; }
    if (alternatives.length < 2) { toast.error(type === "poll" ? "Add at least two options" : "Pick at least two players"); return; }
    setBusy(true);
    const { error } = await supabase.from("tournament_polls").insert({
      tournament_id: tournamentId, poll_type: type, question: question.trim(), description: description.trim() || null, alternatives,
      is_visible: true, voting_open: true, show_results: flags.show_results, allow_multiple: type === "poll" && flags.allow_multiple,
      allow_guest_votes: flags.allow_guest_votes, allow_vote_change: flags.allow_vote_change, closes_at: closes ? new Date(closes).toISOString() : null, created_by: user?.id || null,
      player_selection: type === "voting" ? "select_players" : null, selected_player_ids: type === "voting" ? picked : [], votes_count: 0,
    });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success("Poll created. Copy the link to share it."); onCreated(); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="New poll">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-border bg-card p-5 sm:max-w-lg sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between"><h3 className="text-lg font-black">New poll</h3><button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-xl border border-border"><X className="h-4 w-4" /></button></div>
        <div className="grid grid-cols-2 gap-2">{[["poll", "Question with options"], ["voting", "Vote for a player"]].map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} aria-pressed={type === k} className={`min-h-11 rounded-xl border text-sm font-bold ${type === k ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
        <label className="mt-4 block text-xs font-bold text-muted-foreground">Question<input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={type === "poll" ? "Who will win the final?" : "Player of the week"} className="mt-1 min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base" /></label>
        <label className="mt-3 block text-xs font-bold text-muted-foreground">Description (optional)<input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
        {type === "poll" ? (
          <div className="mt-3 space-y-2">{options.map((o, i) => (
            <div key={i} className="flex gap-2"><input value={o} onChange={(e) => setOptions((x) => x.map((v, j) => (j === i ? e.target.value : v)))} placeholder={`Option ${i + 1}`} className="min-h-11 flex-1 rounded-xl border border-border bg-background px-3 text-sm" />{options.length > 2 && <button type="button" onClick={() => setOptions((x) => x.filter((_, j) => j !== i))} aria-label="Remove option" className="grid h-11 w-11 place-items-center rounded-xl border border-border"><Trash2 className="h-4 w-4" /></button>}</div>
          ))}<button type="button" onClick={() => setOptions((x) => [...x, ""])} className="text-sm font-bold text-primary">+ Add option</button></div>
        ) : (
          <div className="mt-3">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search players" className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            <p className="mt-1 text-xs text-muted-foreground">{picked.length} selected</p>
            <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">{filtered.map((p) => { const on = picked.includes(p.id); return <button key={p.id} type="button" onClick={() => setPicked((x) => (on ? x.filter((y) => y !== p.id) : [...x, p.id]))} className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm ${on ? "bg-primary/15 text-primary" : "hover:bg-white/5"}`}><span className="w-7 font-mono">{p.jersey_number ?? "–"}</span>{p.display_name}</button>; })}</div>
          </div>
        )}
        <label className="mt-4 block text-xs font-bold text-muted-foreground">Closes (optional)<input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
        <div className="mt-3 space-y-2 text-sm">
          {[["allow_guest_votes", "Fans can vote without an account (one vote per device)"], ["allow_vote_change", "Fans can change their vote"], ["show_results", "Show results before voting"], ...(type === "poll" ? [["allow_multiple", "Allow more than one choice"]] : [])].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={flags[k]} onChange={(e) => setFlags((f) => ({ ...f, [k]: e.target.checked }))} className="h-4 w-4" />{l}</label>
          ))}
        </div>
        <button type="button" onClick={save} disabled={busy} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-black text-primary-foreground disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Create poll</button>
      </div>
    </div>
  );
}
