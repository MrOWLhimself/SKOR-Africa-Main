import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, Loader2, Plus, Shuffle, Sparkles, Trash2, X } from "lucide-react";
import { useSquadReadiness } from "@/hooks/useSquadReadiness";
import { supabase } from "@/lib/supabase";
import ProgressionBracketModal from "@/components/knockout/ProgressionBracketModal";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]];
const rpc = async (args) => { const { data, error } = await supabase.rpc("skor_generate_fixtures", args); if (error) throw new Error(error.message); return data; };
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Date TBC");
const defaultFormat = (type) => { const t = String(type || "").toLowerCase(); if (t.includes("knockout") && !t.includes("group") && !t.includes("round")) return "knockout"; return t.includes("group") ? "groups" : "league"; };

/**
 * Auto-generate fixtures: league or groups (round robin, single or home & away), with an optional schedule
 * (start date, match days, kick-off times, venues). Shows a preview first; nothing is saved until "Create fixtures".
 * Knockout opens the knockout bracket builder.
 */
export default function FixtureGeneratorDialog({ open, onClose, onDone, tournamentId, tournamentType }) {
  const [format, setFormat] = useState(defaultFormat(tournamentType));
  const [legs, setLegs] = useState(1);
  const [groupCount, setGroupCount] = useState(2);
  const [draw, setDraw] = useState("random");
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 1e6)));
  const [startDate, setStartDate] = useState("");
  const [days, setDays] = useState([6]);
  const [times, setTimes] = useState(["15:00"]);
  const [newTime, setNewTime] = useState("17:00");
  const [venues, setVenues] = useState("");
  const [perDay, setPerDay] = useState("");
  const [replace, setReplace] = useState(false);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null);
  const { data: emptySquads = [] } = useSquadReadiness(tournamentId, { enabled: open });

  const options = useMemo(() => ({
    format, legs, group_count: groupCount, draw, seed,
    start_date: startDate || null, days, times, venues: venues.split(/\n|,/).map((v) => v.trim()).filter(Boolean),
    per_day: perDay ? Number(perDay) : null, replace_unplayed: replace,
  }), [format, legs, groupCount, draw, seed, startDate, days, times, venues, perDay, replace]);

  if (!open) return null;
  if (format === "knockout") return <ProgressionBracketModal tournamentId={tournamentId} onClose={() => { setFormat("league"); onClose(); onDone?.(); }} />;

  const change = (fn) => (...a) => { fn(...a); setPreview(null); };
  const runPreview = async (opts = options) => {
    setBusy("preview");
    try { setPreview(await rpc({ p_tournament: tournamentId, p_options: opts, p_commit: false })); }
    catch (e) { toast.error(e.message); setPreview(null); } finally { setBusy(null); }
  };
  const reshuffle = () => { const s = String(Math.floor(Math.random() * 1e6)); setSeed(s); runPreview({ ...options, seed: s }); };
  const create = async () => {
    setBusy("save");
    try {
      const r = await rpc({ p_tournament: tournamentId, p_options: options, p_commit: true });
      toast.success(`${r.fixtures_count} fixtures created across ${r.rounds} rounds${r.replaced ? ` (replaced ${r.replaced})` : ""}`);
      onDone?.(); onClose();
    } catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };

  const rounds = preview ? Object.entries((preview.fixtures || []).reduce((acc, f) => { (acc[f.round] ||= []).push(f); return acc; }, {})) : [];
  const chip = (on) => `min-h-10 rounded-xl px-3 text-sm font-bold ${on ? "bg-primary text-primary-foreground" : "bg-secondary/60 text-foreground"}`;

  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Generate fixtures">
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-border bg-card sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Matches</p><h2 className="flex items-center gap-2 font-heading text-2xl"><Sparkles className="h-5 w-5 text-primary" />Generate fixtures</h2></div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-secondary"><X className="h-5 w-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* Settings */}
          <div className="space-y-5 border-b border-border p-5 md:border-b-0 md:border-r">
            <section>
              <p className="mb-2 text-xs font-black uppercase tracking-wider text-muted-foreground">Format</p>
              <div className="grid grid-cols-3 gap-2">
                {[["league", "League"], ["groups", "Groups"], ["knockout", "Knockout"]].map(([k, l]) => <button key={k} type="button" onClick={change(() => setFormat(k))} className={chip(format === k)}>{l}</button>)}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{format === "league" ? "Every approved team plays every other team." : "Teams are drawn into groups; each group plays a round robin."}</p>
            </section>
            <section>
              <p className="mb-2 text-xs font-black uppercase tracking-wider text-muted-foreground">Rounds</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={change(() => setLegs(1))} className={chip(legs === 1)}>Play once</button>
                <button type="button" onClick={change(() => setLegs(2))} className={chip(legs === 2)}>Home &amp; away</button>
              </div>
            </section>
            {format === "groups" && (
              <section className="grid grid-cols-2 gap-3">
                <label className="text-sm font-bold">Number of groups<input type="number" min={1} max={16} value={groupCount} onChange={change((e) => setGroupCount(Number(e.target.value) || 1))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
                <label className="text-sm font-bold">Draw<select value={draw} onChange={change((e) => setDraw(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"><option value="random">Random draw</option><option value="existing">Use groups already drawn</option></select></label>
              </section>
            )}
            <section className="space-y-3 rounded-2xl border border-border p-4">
              <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-muted-foreground"><CalendarDays className="h-4 w-4" />Schedule (optional)</p>
              <label className="block text-sm font-bold">First match day<input type="date" value={startDate} onChange={change((e) => setStartDate(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
              {startDate && (
                <>
                  <div>
                    <p className="text-sm font-bold">Match days</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">{DAYS.map(([n, l]) => <button key={n} type="button" onClick={change(() => setDays((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n])))} className={`min-h-9 rounded-lg px-2.5 text-xs font-black ${days.includes(n) ? "bg-primary text-primary-foreground" : "bg-secondary/60"}`}>{l}</button>)}</div>
                  </div>
                  <div>
                    <p className="text-sm font-bold">Kick-off times</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {times.map((t) => <span key={t} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-secondary/60 pl-2.5 pr-1 text-xs font-black">{t}<button type="button" aria-label={`Remove ${t}`} onClick={change(() => setTimes((x) => x.filter((y) => y !== t)))} className="grid h-7 w-7 place-items-center"><Trash2 className="h-3.5 w-3.5" /></button></span>)}
                      <input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className="min-h-9 rounded-lg border border-border bg-background px-2 text-xs" />
                      <button type="button" onClick={change(() => newTime && setTimes((x) => [...new Set([...x, newTime])].sort()))} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold"><Plus className="h-3.5 w-3.5" />Add</button>
                    </div>
                  </div>
                  <label className="block text-sm font-bold">Venues <span className="font-normal text-muted-foreground">(one per line, optional)</span><textarea rows={2} value={venues} onChange={change((e) => setVenues(e.target.value))} placeholder={"Main pitch\nPitch 2"} className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" /></label>
                  <label className="block text-sm font-bold">Max matches per day <span className="font-normal text-muted-foreground">(default: times × venues)</span><input type="number" min={1} value={perDay} onChange={change((e) => setPerDay(e.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
                </>
              )}
              {!startDate && <p className="text-xs text-muted-foreground">Leave empty to create the fixtures without dates. You can set dates later on each match.</p>}
            </section>
            <button type="button" onClick={() => runPreview()} disabled={!!busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-primary-foreground disabled:opacity-50">{busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{preview ? "Update preview" : "Preview fixtures"}</button>
          </div>

          {/* Preview */}
          <div className="p-5">
            {!preview ? (
              <div className="grid h-full min-h-[200px] place-items-center rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Choose the format and schedule, then tap “Preview fixtures”. Nothing is saved until you create them.</div>
            ) : (
              <div className="space-y-4">
                {emptySquads.length > 0 && (
                  <div role="status" className="flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div>
                      <p className="font-bold">{emptySquads.length === 1 ? "1 team has" : `${emptySquads.length} teams have`} no registered players</p>
                      <p className="mt-1 text-xs text-muted-foreground">{emptySquads.slice(0, 6).map((t) => t.name).join(", ")}{emptySquads.length > 6 ? ` and ${emptySquads.length - 6} more` : ""}. You can still create fixtures, but goals and stats in their matches can't be credited to any player. Send each team its player link from the Teams page.</p>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[["Teams", preview.teams], ["Fixtures", preview.fixtures_count], ["Rounds", preview.rounds]].map(([l, v]) => <div key={l} className="rounded-2xl bg-secondary/50 p-3"><p className="font-heading text-2xl leading-none">{v}</p><p className="mt-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">{l}</p></div>)}
                </div>
                {preview.first_date && <p className="text-sm text-muted-foreground">{fmtDate(preview.first_date)} → {fmtDate(preview.last_date)}</p>}
                {format === "groups" && (preview.groups || []).length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">{preview.groups.map((g) => <div key={g.name} className="rounded-xl border border-border p-3"><p className="text-xs font-black text-primary">{g.name}</p><p className="mt-1 text-xs text-muted-foreground">{(g.teams || []).join(" · ")}</p></div>)}</div>
                )}
                {(format === "groups" && draw === "random") || format === "league" ? <button type="button" onClick={reshuffle} disabled={!!busy} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold disabled:opacity-50"><Shuffle className="h-4 w-4" />{format === "groups" ? "Redraw groups" : "Reshuffle order"}</button> : null}
                <div className="max-h-[42vh] space-y-3 overflow-y-auto pr-1">
                  {rounds.map(([r, list]) => (
                    <div key={r} className="rounded-xl border border-border">
                      <p className="border-b border-border bg-secondary/40 px-3 py-1.5 text-xs font-black">Round {r}{legs === 2 && Number(r) > preview.rounds / 2 ? " · return leg" : ""}</p>
                      {list.map((f, i) => (
                        <div key={i} className="flex items-center gap-2 border-b border-border/50 px-3 py-2 text-sm last:border-0">
                          <span className="w-24 shrink-0 text-[11px] text-muted-foreground">{f.date ? `${fmtDate(f.date)}${f.time ? ` ${f.time}` : ""}` : "TBC"}</span>
                          <span className="min-w-0 flex-1 truncate font-semibold">{f.home} <span className="text-muted-foreground">vs</span> {f.away}</span>
                          {(f.group || f.venue) && <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:block">{[f.group, f.venue].filter(Boolean).join(" · ")}</span>}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                {preview.existing > 0 && (
                  <label className={`flex items-start gap-2 rounded-xl p-3 text-sm ${preview.started ? "bg-red-500/10 text-red-200" : "bg-amber-400/10"}`}>
                    <input type="checkbox" checked={replace} disabled={!!preview.started} onChange={(e) => setReplace(e.target.checked)} className="mt-1" />
                    <span>{preview.started ? `${preview.started} match(es) have already started or finished, so fixtures can't be rebuilt.` : `This tournament already has ${preview.existing} fixture(s). Replace fixtures that have not started.`}</span>
                  </label>
                )}
                <button type="button" onClick={create} disabled={!!busy || (preview.existing > 0 && !replace)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-primary-foreground disabled:opacity-40">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Create {preview.fixtures_count} fixtures</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
