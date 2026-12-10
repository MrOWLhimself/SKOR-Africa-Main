import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { skor } from "@/api/skorClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { parseTeamList, normalizedRosterName } from "@/lib/teamListImport";

export default function TeamListUpload({ team, tournamentId }) {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [saved, setSaved] = useState(new Set());
  const qc = useQueryClient();
  const id = tournamentId || team?.tournament_id;
  if (!team?.id || !id) return null;
  function preview(value = text) {
    try { setRows(parseTeamList(value)); setMessage(''); setSaved(new Set()); }
    catch (e) { setRows([]); setMessage(e.message); }
  }
  async function readFile(event) {
    const file = event.target.files?.[0]; if (!file) return;
    if (file.size > 1024 * 1024) { setMessage('Use a CSV or text file smaller than 1 MB.'); return; }
    try { const value = await file.text(); setText(value); preview(value); }
    catch { setMessage('Could not read this file. Try a CSV or paste the list.'); }
  }
  async function save() {
    setBusy(true); setMessage(''); let count = 0; const done = new Set(saved);
    try {
      const existing = await skor.entities.TournamentPlayer.filter({ tournament_id: id, team_id: team.id }, 'display_name', 1000);
      const names = new Set(existing.map(p => normalizedRosterName(p.display_name)));
      const numbers = new Set(existing.filter(p => p.jersey_number !== null && p.jersey_number !== undefined).map(p => Number(p.jersey_number)));
      for (const r of rows) {
        if (done.has(r.row)) continue;
        if (names.has(normalizedRosterName(r.display_name))) throw new Error(`${r.display_name} may already be on this squad. Review the existing entry before importing this row.`);
        if (r.jersey_number !== null && numbers.has(r.jersey_number)) throw new Error(`Shirt ${r.jersey_number} is already used on this squad. Review the list.`);
      }
      for (const r of rows) {
        if (done.has(r.row)) continue;
        // is_verified is not a tournament_players column; sending it made the database reject every row.
        const created = await skor.entities.TournamentPlayer.create({ tournament_id: id, team_id: team.id, display_name: r.display_name, position: r.position || null, jersey_number: r.jersey_number, player_phone: r.whatsapp || null, source: r.moved_from ? 'organizer_transfer_registration' : 'tournament_registration' });
        if (r.moved_from && created?.id) {
          const { error } = await skor.supabase.rpc('skor_set_player_transferred_from', { p_player_id: String(created.id), p_from: r.moved_from });
          if (error) throw new Error(`${r.display_name} was added, but "moved from" was not saved: ${error.message}`);
        }
        done.add(r.row); setSaved(new Set(done)); count++;
      }
      setMessage(`${done.size} players added to ${team.name}. Entries remain unverified.`);
    } catch (e) { setMessage(`${count ? `${count} players added in this attempt. ` : ''}${e.message || 'Import failed. Please try again.'}`); }
    finally { setBusy(false); await qc.invalidateQueries({ predicate: q => /player/i.test(String(q.queryKey[0])) }); }
  }
  const invalid = rows.some(r => r.errors.length);
  return <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <DialogTrigger asChild><button type="button" className="flex items-center gap-1 text-xs font-bold text-primary border border-primary/30 rounded-lg px-2.5 py-1.5 hover:bg-primary/10"><Upload className="w-3.5 h-3.5" /> Upload team list</button></DialogTrigger>
    <DialogContent onEscapeKeyDown={event=>{event.preventDefault();if(!busy)setOpen(false);}} className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Upload team list: {team.name}</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Add players to this team's competition squad. Upload a CSV or paste typed names from the submitted list. Columns: name, position, shirt number, phone, moved from. Only the name is required. Fill "moved from" (for example Civil Engineering) for a player who switched from a department that is not in this competition; it shows in the Transfers tab. This creates squad entries without linking or merging player accounts.</p>
      <label className="text-sm">CSV or text file<input type="file" accept=".csv,.txt,.tsv" disabled={busy} onChange={readFile} className="block mt-2 w-full" /></label>
      <label className="text-sm">Or paste the list<textarea disabled={busy} value={text} onChange={e => { setText(e.target.value); setRows([]); setSaved(new Set()); }} placeholder={'Name,Position,Shirt number,Phone\nSamuel Shoyemi,Goalkeeper,1,\nEmmanuel Simon,Defender,20,'} className="mt-2 min-h-32 w-full rounded-xl bg-secondary p-3" /></label>
      <button type="button" disabled={busy || !text.trim()} onClick={() => preview()} className="rounded-lg border border-border px-3 py-2 text-sm">Preview list</button>
      {!!rows.length && <div className="overflow-auto max-h-64"><table className="w-full text-sm"><thead><tr><th className="text-left">Name</th><th>Position</th><th>Shirt</th><th>From</th><th>Review</th></tr></thead><tbody>{rows.map(r => <tr key={r.row} className="border-t border-border"><td className="py-2">{r.display_name}</td><td>{r.position || '-'}</td><td>{r.jersey_number ?? '-'}</td><td className="text-xs">{r.moved_from || '-'}</td><td className="text-xs">{saved.has(r.row) ? 'Added' : r.errors.join('; ') || 'Ready'}</td></tr>)}</tbody></table></div>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!!rows.length && <button type="button" onClick={save} disabled={busy || invalid || saved.size === rows.length} className="rounded-xl bg-primary text-primary-foreground px-4 py-3 font-bold disabled:opacity-50">{busy ? 'Adding players...' : `Add ${rows.length - saved.size} players to ${team.name}`}</button>}
    </DialogContent>
  </Dialog>;
}
