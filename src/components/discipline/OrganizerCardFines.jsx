import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, Loader2, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { getOrgCardFines, money, saveCardFineSettings, updateCardFine } from "@/lib/discipline";

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const STATUS = { unpaid: ["Unpaid", "bg-amber-500/15 text-amber-300"], paid: ["Paid", "bg-emerald-500/15 text-emerald-300"], waived: ["Waived", "bg-sky-500/15 text-sky-300"] };
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** Organiser: card fines for a competition. Set fees and how to pay, then clear each card once the team pays. */
export default function OrganizerCardFines({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["org-card-fines", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, enabled: !!tournamentId, queryFn: () => getOrgCardFines(tournamentId) });
  const [s, setS] = useState(null), [busy, setBusy] = useState(""), [show, setShow] = useState("unpaid"), [team, setTeam] = useState(""), [q, setQ] = useState(""), [view, setView] = useState("teams");
  useEffect(() => { if (data?.settings) setS({ enabled: data.settings.enabled !== false, yellow_fee: data.settings.yellow_fee ?? "", red_fee: data.settings.red_fee ?? "", currency: data.settings.currency || "NGN", payment_note: data.settings.payment_note || "" }); }, [data?.settings]);
  const cards = data?.cards || [];
  const teams = useMemo(() => [...new Map(cards.map((c) => [c.team_id, c.team])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), [cards]);
  const byTeam = useMemo(() => {
    const m = new Map();
    for (const c of cards) {
      const t = m.get(c.team_id) || { team_id: c.team_id, team: c.team || "Team", yellow: 0, red: 0, unpaid: 0, unpaidAmt: 0, paid: 0, paidAmt: 0, waived: 0, players: new Set() };
      t[c.type === "red" ? "red" : "yellow"] += 1; if (c.player_id) t.players.add(c.player_id); else t.unnamed = (t.unnamed || 0) + 1;
      if (c.status === "unpaid") { t.unpaid += 1; t.unpaidAmt += Number(c.amount || 0); } else if (c.status === "paid") { t.paid += 1; t.paidAmt += Number(c.amount || 0); } else if (c.status === "waived") t.waived += 1;
      m.set(c.team_id, t);
    }
    // Fair-play points: yellow 1, red 3 (lower is better).
    return [...m.values()].map((t) => ({ ...t, players: t.players.size, points: t.yellow + t.red * 3 })).sort((a, b) => b.points - a.points || b.unpaid - a.unpaid || String(a.team).localeCompare(String(b.team)));
  }, [cards]);
  const rows = cards.filter((c) => (show === "all" || c.status === show) && (!team || c.team_id === team) && `${c.player} ${c.team} ${c.match}`.toLowerCase().includes(q.toLowerCase()));
  if (!tournamentId) return <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Create a tournament or season first.</p>;
  if (isLoading || !s) return <div className="grid place-items-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error) return <p className="rounded-xl border border-red-500/30 p-6 text-sm text-red-300">{error.message}</p>;
  const cur = s.currency || "NGN"; const t = data.totals || {};
  const save = async (e) => { e.preventDefault(); setBusy("settings"); try { const r = await saveCardFineSettings(tournamentId, s); qc.setQueryData(key, r); toast.success("Card fines saved"); } catch (err) { toast.error(err.message); } finally { setBusy(""); } };
  const set = async (c, status) => {
    let amount = null;
    if (status === "paid" && !c.amount) { const v = window.prompt(`Amount paid for ${c.player}'s ${c.type} card (leave empty if none)`, ""); if (v === null) return; amount = v ? Number(v.replace(/[^\d.]/g, "")) || null : null; }
    setBusy(c.id);
    try { await updateCardFine(c.id, status, amount); qc.invalidateQueries({ queryKey: key }); toast.success(status === "unpaid" ? "Marked unpaid again" : `Cleared: ${c.player} (${status}). The team has been told.`); }
    catch (err) { toast.error(err.message); } finally { setBusy(""); }
  };
  const payTeam = async (t) => {
    const list = cards.filter((c) => c.team_id === t.team_id && c.status === "unpaid");
    if (!list.length || !window.confirm(`Mark all ${list.length} unpaid card${list.length === 1 ? "" : "s"} of ${t.team} as paid${t.unpaidAmt ? ` (${money(t.unpaidAmt, cur)})` : ""}?`)) return;
    setBusy(`team-${t.team_id}`);
    try { for (const c of list) await updateCardFine(c.id, "paid", null); qc.invalidateQueries({ queryKey: key }); toast.success(`${t.team}: ${list.length} card${list.length === 1 ? "" : "s"} cleared. The team has been told.`); }
    catch (err) { toast.error(err.message); qc.invalidateQueries({ queryKey: key }); } finally { setBusy(""); }
  };
  return (
    <div className="space-y-6">
      <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Discipline</p><h2 className="font-heading text-3xl">Cards and fines</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Every card in this competition. Teams are notified when a player is booked and see their cards on their club dashboard. When a team pays, clear the card here so your records stay correct.</p></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Unpaid", `${t.unpaid || 0}${t.unpaid_amount ? ` · ${money(t.unpaid_amount, cur)}` : ""}`], ["Paid", `${t.paid || 0}${t.paid_amount ? ` · ${money(t.paid_amount, cur)}` : ""}`], ["Waived", t.waived || 0], ["Cards", `${t.yellow || 0} yellow · ${t.red || 0} red`]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-card p-3"><p className="text-lg font-black">{v}</p><p className="text-xs text-muted-foreground">{k}</p></div>))}
      </div>
      <form onSubmit={save} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4">
        <p className="font-bold sm:col-span-4">Fines</p>
        <label className="text-xs font-bold">Yellow card fine<input inputMode="decimal" value={s.yellow_fee} onChange={(e) => setS({ ...s, yellow_fee: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 1000" className={field} /></label>
        <label className="text-xs font-bold">Red card fine<input inputMode="decimal" value={s.red_fee} onChange={(e) => setS({ ...s, red_fee: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 3000" className={field} /></label>
        <label className="text-xs font-bold">Currency<input value={s.currency} maxLength={5} onChange={(e) => setS({ ...s, currency: e.target.value.toUpperCase() })} className={field} /></label>
        <label className="flex items-end gap-2 pb-2 text-xs font-bold"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} className="h-4 w-4" />Track cards for this competition</label>
        <label className="text-xs font-bold sm:col-span-4">How teams pay (shown on their dashboard)<input value={s.payment_note} maxLength={400} onChange={(e) => setS({ ...s, payment_note: e.target.value })} placeholder="e.g. Transfer to 0123456789 (GTBank, IHFL), or cash to the match commissioner before kick-off" className={field} /></label>
        <div className="sm:col-span-4"><button disabled={busy === "settings"} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-black text-primary-foreground">{busy === "settings" && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>
          <span className="ml-3 text-xs text-muted-foreground">Leave the fines empty if cards are tracked without a fee.</span></div>
      </form>
      <div className="flex rounded-xl border border-border bg-card p-1 w-fit">{[["teams", "By team"], ["cards", "By player"]].map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`rounded-lg px-4 py-1.5 text-sm font-bold ${view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{l}</button>)}</div>
      {view === "teams" && <section className="overflow-x-auto rounded-2xl border border-border bg-card">
        {byTeam.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No cards yet.</p> : <table className="w-full min-w-[680px] text-sm">
          <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="px-3 py-2">Team</th><th className="px-2">Yellow</th><th className="px-2">Red</th><th className="px-2" title="Yellow 1 point, red 3 points. Lower is better.">Fair-play pts</th><th className="px-2">Players booked</th><th className="px-2">Unpaid</th><th className="px-2">Paid</th><th /></tr></thead>
          <tbody className="divide-y divide-border/60">{byTeam.map((t) => <tr key={t.team_id}>
            <td className="px-3 py-2.5 font-bold"><button type="button" onClick={() => { setTeam(t.team_id); setShow("all"); setView("cards"); }} className="text-left hover:text-primary">{t.team}</button></td>
            <td className="px-2"><span className="mr-1.5 inline-block h-4 w-3 rounded-[2px] bg-yellow-400 align-middle" />{t.yellow}</td>
            <td className="px-2"><span className="mr-1.5 inline-block h-4 w-3 rounded-[2px] bg-red-500 align-middle" />{t.red}</td>
            <td className="px-2 font-black">{t.points}</td><td className="px-2">{t.players}{t.unnamed ? <span className="block text-[11px] text-amber-300">{t.unnamed} not named</span> : null}</td>
            <td className="px-2">{t.unpaid ? <b className="text-amber-300">{t.unpaid}{t.unpaidAmt ? ` · ${money(t.unpaidAmt, cur)}` : ""}</b> : <span className="text-muted-foreground">—</span>}</td>
            <td className="px-2">{t.paid ? `${t.paid}${t.paidAmt ? ` · ${money(t.paidAmt, cur)}` : ""}` : <span className="text-muted-foreground">—</span>}{t.waived ? <span className="text-xs text-muted-foreground"> · {t.waived} waived</span> : null}</td>
            <td className="px-3 text-right">{t.unpaid > 0 && <button type="button" disabled={!!busy} onClick={() => payTeam(t)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-black text-primary-foreground">{busy === `team-${t.team_id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}Mark all paid</button>}</td>
          </tr>)}</tbody>
        </table>}
        <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">Fair-play points: yellow card 1, red card 3. Tap a team to see its cards one by one.</p>
      </section>}
      {view === "cards" && <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-border bg-card p-1">{[["unpaid", "Unpaid"], ["paid", "Paid"], ["waived", "Waived"], ["all", "All"]].map(([k, l]) => <button key={k} type="button" onClick={() => setShow(k)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${show === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{l}</button>)}</div>
          <select value={team} onChange={(e) => setTeam(e.target.value)} className="min-h-10 rounded-xl border border-border bg-card px-2 text-sm"><option value="">All teams</option>{teams.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          <label className="relative ml-auto"><Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player, team, match" className="min-h-10 rounded-xl border border-border bg-card pl-8 pr-3 text-sm" /></label>
        </div>
        <div className="divide-y divide-border rounded-2xl border border-border bg-card">
          {rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{show === "unpaid" ? "Nothing to clear. Every card is settled." : "No cards here."}</p>}
          {rows.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <span className={`inline-block h-5 w-3.5 shrink-0 rounded-[2px] ${c.type === "red" ? "bg-red-500" : "bg-yellow-400"}`} aria-label={`${c.type} card`} />
              <span className="min-w-0 flex-1"><b>{c.player}</b> <span className="text-muted-foreground">· {c.team}</span><span className="block text-xs text-muted-foreground">{c.match}{c.minute != null ? ` · ${c.minute}'` : ""} · {fmt(c.date)}{c.note ? ` · ${c.note}` : ""}</span></span>
              {c.amount ? <span className="text-xs font-bold">{money(c.amount, cur)}</span> : null}
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${STATUS[c.status]?.[1] || ""}`}>{STATUS[c.status]?.[0] || c.status}</span>
              {c.status === "unpaid" ? (<>
                <button type="button" disabled={busy === c.id} onClick={() => set(c, "paid")} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-black text-primary-foreground">{busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Mark paid</button>
                <button type="button" disabled={busy === c.id} onClick={() => set(c, "waived")} className="min-h-9 rounded-lg border border-border px-3 text-xs font-bold">Waive</button>
              </>) : <button type="button" disabled={busy === c.id} onClick={() => set(c, "unpaid")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-3 text-xs font-bold text-muted-foreground"><RotateCcw className="h-3.5 w-3.5" />Undo</button>}
            </div>))}
        </div>
      </section>}
    </div>
  );
}
