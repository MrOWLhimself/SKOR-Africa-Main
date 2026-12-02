import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Loader2, Radio, Trash2, Trophy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { grantDeskAnalyst, listDeskAnalysts, revokeDeskAnalyst } from "@/lib/deskAccess";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const SCOPE = { fixture: "Fixture", competition: "Whole competition", all: "All competitions" };
const fmtDate = (d, t) => (d ? `${new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}${t ? ` · ${String(t).slice(0, 5)}` : ""}` : "Date TBC");

async function loadCompetitions() {
  const { data, error } = await supabase.from("tournaments").select("id,name,status,start_date").order("start_date", { ascending: false, nullsFirst: false }).limit(1000);
  if (error) throw error;
  return data || [];
}
async function loadFixtures(tid) {
  const { data, error } = await supabase.from("matches").select("id,home_team_name,away_team_name,match_date,match_time,status,round_name,group_name,venue")
    .eq("tournament_id", tid).order("match_date", { nullsFirst: false }).order("match_time").limit(1000);
  if (error) throw error;
  return data || [];
}

/** /admin/match-analysts: SKOR admins choose who may use the Match Desk, for a whole competition or for chosen fixtures. */
export default function AdminMatchAnalysts() {
  usePageMeta({ title: "Match Desk analysts | SKOR admin", description: "Assign Match Desk analysts.", robots: "noindex, nofollow" });
  const qc = useQueryClient();
  const { data: analysts = [], isLoading } = useQuery({ queryKey: ["desk-analysts"], queryFn: listDeskAnalysts });
  const { data: comps = [] } = useQuery({ queryKey: ["admin-analyst-comps"], queryFn: loadCompetitions, staleTime: 300000 });
  const [emails, setEmails] = useState(""), [note, setNote] = useState("");
  const [compQ, setCompQ] = useState(""), [tid, setTid] = useState(""), [scope, setScope] = useState("competition");
  const [picked, setPicked] = useState(() => new Set()), [showPast, setShowPast] = useState(false), [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const { data: fixtures = [], isFetching: loadingFx } = useQuery({ queryKey: ["admin-analyst-fixtures", tid], queryFn: () => loadFixtures(tid), enabled: !!tid && scope === "fixture" });

  const compOptions = useMemo(() => comps.filter((c) => c.name?.toLowerCase().includes(compQ.toLowerCase())).slice(0, 60), [comps, compQ]);
  const today = new Date().toISOString().slice(0, 10);
  const fxShown = fixtures.filter((m) => showPast || !m.match_date || m.match_date >= today || !/full|final|complete|ft/i.test(m.status || ""));
  const covering = useMemo(() => { const map = new Map(); for (const a of analysts) if (a.match_id) map.set(a.match_id, [...(map.get(a.match_id) || []), a.name]); return map; }, [analysts]);
  const compCover = useMemo(() => { const map = new Map(); for (const a of analysts) if (a.scope === "competition") map.set(a.tournament_id, [...(map.get(a.tournament_id) || []), a.name]); return map; }, [analysts]);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);

  const assign = async (e) => {
    e.preventDefault();
    if (!list.length) return toast.error("Add at least one email");
    if (scope !== "all" && !tid) return toast.error("Choose a competition");
    if (scope === "fixture" && !picked.size) return toast.error("Tick at least one fixture");
    setBusy(true);
    const failed = [];
    let added = 0;
    for (const email of list) {
      try {
        const r = await grantDeskAnalyst(email, scope === "competition" ? tid : null, scope === "fixture" ? [...picked] : null, note);
        added += r?.added || 0;
      } catch (err) { failed.push(`${email}: ${err.message}`); }
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["desk-analysts"] });
    if (added) toast.success(`${added} assignment${added === 1 ? "" : "s"} added. They've been notified.`);
    else if (!failed.length) toast.message("Already assigned, nothing new added.");
    if (failed.length) toast.error(failed.join("\n"), { duration: 9000 });
    else { setEmails(""); setPicked(new Set()); setNote(""); }
  };
  const remove = async (a) => {
    if (!window.confirm(`Remove ${a.name} from ${a.match || a.tournament}?`)) return;
    try { await revokeDeskAnalyst(a.id); qc.invalidateQueries({ queryKey: ["desk-analysts"] }); } catch (err) { toast.error(err.message); }
  };

  const groups = useMemo(() => {
    const f = filter.toLowerCase();
    const map = new Map();
    for (const a of analysts) {
      if (f && !`${a.name} ${a.email} ${a.tournament} ${a.match || ""}`.toLowerCase().includes(f)) continue;
      const k = a.tournament || "All competitions";
      map.set(k, [...(map.get(k) || []), a]);
    }
    return [...map.entries()];
  }, [analysts, filter]);
  const people = new Set(analysts.map((a) => a.user_id)).size;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">SKOR admin</p><h1 className="font-heading text-4xl">Match Desk analysts</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Analysts open the Match Desk for the fixtures you give them: they record every event, assists and possession, and can undo their own entries. They can't start or end matches, change results or open other admin pages. You can put several analysts on the same fixture.</p></div>
        <Link to="/admin/match-desk" className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold"><Radio className="h-4 w-4" />Open Match Desk</Link>
      </header>

      <form onSubmit={assign} className="space-y-4 rounded-2xl border border-primary/30 bg-card p-5">
        <h2 className="flex items-center gap-2 font-heading text-2xl"><UserPlus className="h-5 w-5 text-primary" />Assign analysts</h2>
        <label className="block text-xs font-bold">SKOR account emails<span className="font-normal text-muted-foreground"> (one or more, separated by commas or new lines)</span>
          <textarea rows={2} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="analyst1@gmail.com, analyst2@gmail.com" className={field} /></label>
        <div className="flex flex-wrap gap-2">{Object.entries({ competition: "Whole competition", fixture: "Chosen fixtures", all: "All competitions" }).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setScope(k)} className={`rounded-xl border px-3 py-2 text-sm font-bold ${scope === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{label}</button>))}</div>
        {scope !== "all" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">Find competition<input value={compQ} onChange={(e) => setCompQ(e.target.value)} placeholder="Type to search" className={field} /></label>
            <label className="text-xs font-bold">Competition<select value={tid} onChange={(e) => { setTid(e.target.value); setPicked(new Set()); }} className={field}>
              <option value="">Choose…</option>{compOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>)}
        {scope === "competition" && tid && compCover.get(tid)?.length > 0 && <p className="text-xs text-muted-foreground">Already on this competition: {compCover.get(tid).join(", ")}</p>}
        {scope === "fixture" && tid && (
          <div className="rounded-xl border border-border">
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2 text-xs">
              <b>{picked.size} selected</b>
              <button type="button" className="font-bold text-primary" onClick={() => setPicked(new Set(fxShown.map((m) => m.id)))}>Select all shown</button>
              <button type="button" className="font-bold" onClick={() => setPicked(new Set())}>Clear</button>
              <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />Show finished</label>
            </div>
            <div className="max-h-80 divide-y divide-border overflow-y-auto">
              {loadingFx && <p className="flex items-center gap-2 p-3 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading fixtures…</p>}
              {!loadingFx && fxShown.length === 0 && <p className="p-3 text-sm text-muted-foreground">No fixtures to show.</p>}
              {fxShown.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/40">
                  <input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} className="h-4 w-4" />
                  <span className="min-w-0 flex-1"><b>{m.home_team_name} vs {m.away_team_name}</b>
                    <span className="block text-xs text-muted-foreground">{fmtDate(m.match_date, m.match_time)}{m.round_name || m.group_name ? ` · ${m.round_name || m.group_name}` : ""}{m.venue ? ` · ${m.venue}` : ""}</span></span>
                  {covering.get(m.id) && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">{covering.get(m.id).join(", ")}</span>}
                </label>))}
            </div>
          </div>)}
        <label className="block text-xs font-bold">Note<span className="font-normal text-muted-foreground"> (optional, e.g. "home team events")</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} className={field} /></label>
        <button disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-black text-primary-foreground disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Assign {list.length > 1 ? `${list.length} analysts` : "analyst"}</button>
      </form>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-heading text-2xl">Current analysts</h2>
          <span className="text-xs text-muted-foreground">{people} {people === 1 ? "person" : "people"} · {analysts.length} assignment{analysts.length === 1 ? "" : "s"}</span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name, email, competition or team" className="ml-auto min-w-[220px] rounded-xl border border-border bg-background px-3 py-2 text-sm" /></div>
        {isLoading ? <p className="mt-4 flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p> : groups.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No analysts yet.</p> : (
          <div className="mt-4 space-y-5">{groups.map(([comp, rows]) => (
            <div key={comp}><p className="flex items-center gap-2 text-sm font-black"><Trophy className="h-4 w-4 text-primary" />{comp}</p>
              <div className="mt-2 divide-y divide-border rounded-xl border border-border">{rows.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1"><b>{a.name}</b> <span className="text-muted-foreground">{a.email}</span>{a.note && <span className="block text-xs text-muted-foreground">{a.note}</span>}</span>
                  <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-bold">{a.scope === "fixture" ? <><CalendarDays className="h-3.5 w-3.5" />{a.match} · {fmtDate(a.match_date, a.match_time)}</> : SCOPE[a.scope]}</span>
                  <button type="button" onClick={() => remove(a)} aria-label={`Remove ${a.name}`} className="rounded-lg border border-border p-2 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>))}</div>
            </div>))}</div>)}
      </section>
    </div>
  );
}
