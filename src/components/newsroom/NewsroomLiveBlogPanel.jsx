import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pin, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteLiveUpdate, fetchLiveUpdates, fmtTime, saveLiveUpdate } from "@/lib/newsroom";

const KINDS = [["update", "Update"], ["goal", "Goal"], ["card", "Card"], ["sub", "Substitution"], ["key", "Key moment"], ["whistle", "Whistle"]];
const EMPTY = { minute_label: "", kind: "update", headline: "", body: "", is_pinned: false };

// Minute-by-minute updates for a live blog story. Readers see new entries within 20 seconds.
export default function NewsroomLiveBlogPanel({ postId }) {
  const qc = useQueryClient();
  const { data: updates = [] } = useQuery({ queryKey: ["live-blog", postId], queryFn: () => fetchLiveUpdates(postId), refetchInterval: 15000 });
  const [draft, setDraft] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["live-blog", postId] });

  const post = async (e) => {
    e.preventDefault();
    if (!draft.body.trim()) return;
    setBusy(true);
    try { await saveLiveUpdate(postId, draft); setDraft({ ...EMPTY, kind: draft.kind }); refresh(); toast.success("Update posted"); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const togglePin = async (u) => { try { await saveLiveUpdate(postId, { ...u, is_pinned: !u.is_pinned }, u.id); refresh(); } catch (err) { toast.error(err.message); } };
  const remove = async (u) => { if (!confirm("Delete this update?")) return; try { await deleteLiveUpdate(postId, u.id); refresh(); } catch (err) { toast.error(err.message); } };

  return <div className="space-y-5">
    <form onSubmit={post} className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-[90px_160px_1fr]">
        <Input value={draft.minute_label} onChange={(e) => setDraft({ ...draft, minute_label: e.target.value })} maxLength={12} placeholder="45+2'" aria-label="Minute" />
        <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} className="h-10 rounded-md border border-border bg-secondary px-3 text-sm" aria-label="Type">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Input value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} maxLength={160} placeholder="Headline (optional)" />
      </div>
      <Textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} maxLength={4000} placeholder="What just happened?" className="h-24" required />
      <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_pinned} onChange={(e) => setDraft({ ...draft, is_pinned: e.target.checked })} /> Pin to the top</label><Button type="submit" disabled={busy || !draft.body.trim()}>Post update</Button></div>
    </form>
    <ol className="space-y-2">
      {updates.map((u) => <li key={u.id} className={`rounded-xl border p-3 ${u.is_pinned ? "border-primary/40 bg-primary/5" : "border-border"}`}>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">{u.minute_label && <span className="rounded bg-foreground px-1.5 font-black text-background">{u.minute_label}</span>}<span className="font-bold uppercase">{u.kind}</span><span>{fmtTime(u.created_at)}</span>
          <div className="ml-auto flex gap-1"><Button size="icon" variant="ghost" className="h-7 w-7" title={u.is_pinned ? "Unpin" : "Pin"} onClick={() => togglePin(u)}><Pin className={`h-3.5 w-3.5 ${u.is_pinned ? "text-primary" : ""}`} /></Button><Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" title="Delete" onClick={() => remove(u)}><Trash2 className="h-3.5 w-3.5" /></Button></div></div>
        {u.headline && <p className="mt-1 font-bold">{u.headline}</p>}
        <p className="mt-1 whitespace-pre-line text-sm">{u.body}</p>
      </li>)}
      {!updates.length && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No updates yet. The first one appears on the story straight away.</p>}
    </ol>
  </div>;
}
