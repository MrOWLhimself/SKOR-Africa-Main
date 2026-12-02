import React, { useState, useCallback, useMemo } from "react";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  X, Plus, Trash2, Copy, AlertTriangle, CheckCircle2,
  Download, Upload, TableIcon, FileText, AlertCircle
} from "lucide-react";

// ── Constants ──────────────────────────────────────────────────────────────
const MATCH_TYPES = ["group", "knockout", "league", "friendly", "exhibition"];

const CSV_TEMPLATE = `Matchday,Home,Away,Date,Time,Venue,Group
1,Team A,Team B,2026-06-05,14:00,Main Pitch,A
1,Team C,Team D,2026-06-05,16:00,Main Pitch,B
2,Team A,Team C,2026-06-10,14:00,Main Pitch,A`;

// ── Helpers ────────────────────────────────────────────────────────────────
function normalize(str) {
  return (str || "").toLowerCase().trim().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ");
}

/** Try to auto-match a CSV name against registered teams. Returns team or null. */
function autoMatch(name, registeredTeams) {
  if (!name || !registeredTeams.length) return null;
  const n = normalize(name);
  // 1. Exact normalized match
  let found = registeredTeams.find(t => normalize(t.display_name) === n);
  if (found) return found;
  // 2. Contains match (longer names might differ slightly)
  found = registeredTeams.find(t => normalize(t.display_name).includes(n) || n.includes(normalize(t.display_name)));
  if (found) return found;
  return null;
}

function downloadTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bulk_matches_template.csv";
  a.click();
}

function parseCSV(raw, registeredTeams) {
  const lines = raw.trim().split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const first = lines[0].toLowerCase();
  const hasHeader = first.includes("matchday") || first.includes("home") || first.includes("round");
  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.map((line) => {
    const cols = line.match(/(".*?"|[^,]+|(?<=,)(?=,)|(?<=,)$|^(?=,))/g) || line.split(",");
    const clean = cols.map(c => (c || "").replace(/^"|"$/g, "").trim());

    const csvHome = clean[1] || "";
    const csvAway = clean[2] || "";
    const homeMatch = autoMatch(csvHome, registeredTeams);
    const awayMatch = autoMatch(csvAway, registeredTeams);

    return {
      id: Math.random().toString(36).slice(2),
      round: clean[0] || "",
      csv_home_name: csvHome,
      csv_away_name: csvAway,
      home_team: homeMatch || null,   // selected registered team object
      away_team: awayMatch || null,
      match_date: clean[3] || "",
      match_time: clean[4] || "",
      venue: clean[5] || "",
      group_name: clean[6] || "",
      match_type: "group",
      text_only: false,
      status: "pending",
      error: null,
    };
  }).filter(r => r.csv_home_name || r.csv_away_name);
}

function makeEmptyRow() {
  return {
    id: Math.random().toString(36).slice(2),
    round: "",
    csv_home_name: "",
    csv_away_name: "",
    home_team: null,
    away_team: null,
    match_date: "",
    match_time: "",
    venue: "",
    group_name: "",
    match_type: "group",
    text_only: false,
    status: "pending",
    error: null,
  };
}

function rowStatus(row) {
  if (row.status === "created") return { label: "✓ Saved", cls: "text-green-400" };
  if (row.status === "duplicate") return { label: "Duplicate", cls: "text-yellow-400" };
  if (row.status === "failed") return { label: `✗ ${row.error || "Failed"}`, cls: "text-red-400" };
  if (!row.home_team && !row.text_only) return { label: "Needs Home", cls: "text-orange-400" };
  if (!row.away_team && !row.text_only) return { label: "Needs Away", cls: "text-orange-400" };
  if (!row.match_date || !row.match_time) return { label: "Needs Date/Time", cls: "text-yellow-400" };
  return { label: "Ready", cls: "text-green-400" };
}

function isDuplicateRow(row, existingMatches) {
  const homeName = row.home_team?.display_name || row.csv_home_name;
  const awayName = row.away_team?.display_name || row.csv_away_name;
  return existingMatches.some(m => {
    const sameHome = (m.home_team_name || "").toLowerCase() === homeName.toLowerCase();
    const sameAway = (m.away_team_name || "").toLowerCase() === awayName.toLowerCase();
    const sameDate = (m.match_date || "") === row.match_date;
    const sameTime = (m.match_time || "") === row.match_time;
    return sameHome && sameAway && sameDate && sameTime;
  });
}

// ── Team Dropdown ──────────────────────────────────────────────────────────
function TeamDropdown({ value, onChange, registeredTeams, placeholder = "Select team" }) {
  return (
    <select
      value={value?.id || ""}
      onChange={e => {
        const found = registeredTeams.find(t => t.id === e.target.value);
        onChange(found || null);
      }}
      className={`h-7 w-40 text-xs px-1 rounded-md border bg-secondary focus:outline-none focus:ring-1 focus:ring-ring ${!value ? "border-orange-500/60 text-muted-foreground" : "border-border"}`}
    >
      <option value="">{placeholder}</option>
      {registeredTeams.map(t => (
        <option key={t.id} value={t.id}>{t.display_name}</option>
      ))}
    </select>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────
export default function BulkMatchCreateModal({
  open,
  onClose,
  tournamentId,
  competitionId,
  seasonId,
  teams = [],       // raw teams passed from parent (used to build registeredTeams)
  existingMatches = [],
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState("manual");
  const [rows, setRows] = useState([makeEmptyRow()]);
  const [csvText, setCsvText] = useState("");
  const [csvParsed, setCsvParsed] = useState([]);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState(null);

  // Build a normalized registered-team list from the teams prop
  const registeredTeams = useMemo(() => {
    return teams.map(t => ({
      id: t.id,
      team_id: t.id,
      club_id: t.club_id || null,
      team_registration_id: t.team_registration_id || null,
      display_name: t.name || t.display_name || "Unknown",
      logo_url: t.logo_url || null,
      registration_status: t.registration_status || null,
    })).filter(t => t.display_name && t.display_name !== "Unknown");
  }, [teams]);

  // ── Row operations ──────────────────────────────────────────────────────
  const updateRow = (id, patch) =>
    setRows(r => r.map(x => x.id === id ? { ...x, ...patch, status: "pending", error: null } : x));

  const addRow = () => setRows(r => [...r, makeEmptyRow()]);
  const removeRow = (id) => setRows(r => r.filter(x => x.id !== id));
  const duplicateRow = (id) => setRows(r => {
    const idx = r.findIndex(x => x.id === id);
    if (idx === -1) return r;
    const copy = { ...r[idx], id: Math.random().toString(36).slice(2), status: "pending", error: null };
    const next = [...r];
    next.splice(idx + 1, 0, copy);
    return next;
  });
  const clearAll = () => { setRows([makeEmptyRow()]); setSummary(null); };

  // ── CSV parse ───────────────────────────────────────────────────────────
  const handleParse = () => {
    const parsed = parseCSV(csvText, registeredTeams);
    if (!parsed.length) { toast.error("No valid rows found. Check your format."); return; }
    setCsvParsed(parsed);
    const unmatched = parsed.filter(r => !r.home_team || !r.away_team).length;
    if (unmatched > 0) {
      toast.warning(`${parsed.length} rows parsed. ${unmatched} row(s) need manual team mapping.`);
    } else {
      toast.success(`${parsed.length} rows parsed — all teams auto-matched!`);
    }
  };

  const updateCsvRow = (id, patch) =>
    setCsvParsed(r => r.map(x => x.id === id ? { ...x, ...patch, status: "pending", error: null } : x));

  // ── Save ─────────────────────────────────────────────────────────────────
  const save = useCallback(async (targetRows, updater) => {
    setSaving(true);
    setSummary(null);
    let created = 0, skipped = 0, failed = 0;
    const updated = [...targetRows];

    for (let i = 0; i < updated.length; i++) {
      const row = updated[i];
      if (row.status === "created") { created++; continue; } // already saved

      // Validation
      const errors = [];
      if (!row.round) errors.push("Matchday required");
      if (!row.match_date) errors.push("Date required");
      if (!row.match_time) errors.push("Time required");

      const homeTeam = row.home_team;
      const awayTeam = row.away_team;
      const homeName = homeTeam?.display_name || row.csv_home_name;
      const awayName = awayTeam?.display_name || row.csv_away_name;

      if (!homeName) errors.push("Home team required");
      if (!awayName) errors.push("Away team required");
      if (!row.text_only && !homeTeam) errors.push("Home team must be selected from registered teams");
      if (!row.text_only && !awayTeam) errors.push("Away team must be selected from registered teams");
      if (homeTeam && awayTeam && homeTeam.id === awayTeam.id) errors.push("Home and Away cannot be the same team");

      if (errors.length) {
        updated[i] = { ...row, status: "failed", error: errors.join("; ") };
        failed++;
        continue;
      }

      // Duplicate check
      if (isDuplicateRow(row, existingMatches)) {
        updated[i] = { ...row, status: "duplicate" };
        skipped++;
        continue;
      }

      const payload = {
        tournament_id: tournamentId,
        competition_id: competitionId || null,
        season_id: seasonId || null,
        home_team_id: homeTeam?.team_id || homeTeam?.id || null,
        away_team_id: awayTeam?.team_id || awayTeam?.id || null,
        home_team_name: homeName,
        away_team_name: awayName,
        home_club_id: homeTeam?.club_id || null,
        away_club_id: awayTeam?.club_id || null,
        home_team_registration_id: homeTeam?.team_registration_id || null,
        away_team_registration_id: awayTeam?.team_registration_id || null,
        round_number: parseInt(row.round) || null,
        round_name: `Matchday ${row.round}`,
        match_date: row.match_date,
        match_time: row.match_time,
        venue: row.venue || null,
        stage: row.match_type || "group",
        match_mode: "tournament",
        group_name: row.group_name || null,
        status: "Scheduled",
        source_type: competitionId ? "competition" : "tournament",
        organizer_email: user?.email || null,
      };

      try {
        await skor.entities.Match.create(payload);
        const warning = row.text_only ? "Text-only fixture — not linked to team stats." : null;
        updated[i] = { ...row, status: "created", error: null, warning };
        created++;
      } catch (err) {
        updated[i] = { ...row, status: "failed", error: err?.message || "Failed to save" };
        failed++;
      }
    }

    updater(updated);
    setSummary({ created, skipped, failed });
    setSaving(false);
    if (created > 0) toast.success(`${created} match${created !== 1 ? "es" : ""} created!`);
  }, [existingMatches, tournamentId, competitionId, seasonId, user]);

  if (!open) return null;

  const activeRows = tab === "manual" ? rows : csvParsed;
  const pendingCount = activeRows.filter(r => r.status !== "created" && r.status !== "duplicate").length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="relative w-full max-w-6xl max-h-[95vh] flex flex-col rounded-2xl border border-border bg-card overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="font-heading text-xl text-foreground">Bulk Create Matches</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {registeredTeams.length} registered team{registeredTeams.length !== 1 ? "s" : ""} available
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border shrink-0">
          <TabBtn active={tab === "manual"} onClick={() => { setTab("manual"); setSummary(null); }} icon={<TableIcon className="w-4 h-4" />} label="Manual Rows" />
          <TabBtn active={tab === "csv"} onClick={() => { setTab("csv"); setSummary(null); }} icon={<FileText className="w-4 h-4" />} label="Paste CSV" />
        </div>

        {/* Summary */}
        {summary && (
          <div className="mx-5 mt-4 shrink-0 p-3 rounded-xl border flex items-center gap-3 text-sm"
            style={{ background: summary.failed > 0 ? "rgba(239,68,68,0.08)" : "rgba(34,197,94,0.08)", borderColor: summary.failed > 0 ? "rgba(239,68,68,0.3)" : "rgba(34,197,94,0.3)" }}>
            {summary.failed > 0 ? <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />}
            <span className="font-medium">{summary.created} created · {summary.skipped} skipped (duplicate) · {summary.failed} failed</span>
          </div>
        )}

        {/* No teams warning */}
        {registeredTeams.length === 0 && (
          <div className="mx-5 mt-4 shrink-0 p-3 rounded-xl border border-yellow-500/30 bg-yellow-500/5 flex items-center gap-2 text-xs text-yellow-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            No registered teams found for this tournament/season. Teams must be registered before creating linked fixtures.
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">

          {/* ── MANUAL TAB ── */}
          {tab === "manual" && (
            <div>
              <div className="flex items-center gap-2 mb-4 flex-wrap">
                <Button size="sm" onClick={addRow} className="bg-primary text-primary-foreground gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </Button>
                <Button size="sm" variant="outline" onClick={clearAll} className="gap-1 border-border text-muted-foreground">
                  <Trash2 className="w-3.5 h-3.5" /> Clear All
                </Button>
                <Button size="sm" variant="outline" onClick={downloadTemplate} className="gap-1 border-border text-muted-foreground ml-auto">
                  <Download className="w-3.5 h-3.5" /> CSV Template
                </Button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs" style={{ minWidth: 960 }}>
                  <thead>
                    <tr className="border-b border-border bg-secondary/50">
                      {["Day", "Home Team", "Away Team", "Date", "Time", "Venue", "Type", "Group", "Status", ""].map(h => (
                        <th key={h} className="px-2 py-2 text-left font-semibold text-muted-foreground whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const st = rowStatus(row);
                      return (
                        <tr key={row.id} className={`border-b border-border/50 ${row.status === "failed" ? "bg-red-500/5" : row.status === "created" ? "bg-green-500/5" : row.status === "duplicate" ? "bg-yellow-500/5" : ""}`}>
                          <td className="px-2 py-1.5">
                            <Input value={row.round} onChange={e => updateRow(row.id, { round: e.target.value })}
                              placeholder="1" className="h-7 w-14 text-xs bg-secondary border-border" />
                          </td>
                          <td className="px-2 py-1.5">
                            <TeamDropdown value={row.home_team} onChange={v => updateRow(row.id, { home_team: v })} registeredTeams={registeredTeams} placeholder="Home team" />
                          </td>
                          <td className="px-2 py-1.5">
                            <TeamDropdown value={row.away_team} onChange={v => updateRow(row.id, { away_team: v })} registeredTeams={registeredTeams} placeholder="Away team" />
                          </td>
                          <td className="px-2 py-1.5">
                            <Input type="date" value={row.match_date} onChange={e => updateRow(row.id, { match_date: e.target.value })}
                              className="h-7 w-32 text-xs bg-secondary border-border" />
                          </td>
                          <td className="px-2 py-1.5">
                            <Input type="time" value={row.match_time} onChange={e => updateRow(row.id, { match_time: e.target.value })}
                              className="h-7 w-24 text-xs bg-secondary border-border" />
                          </td>
                          <td className="px-2 py-1.5">
                            <Input value={row.venue} onChange={e => updateRow(row.id, { venue: e.target.value })}
                              placeholder="Venue" className="h-7 w-24 text-xs bg-secondary border-border" />
                          </td>
                          <td className="px-2 py-1.5">
                            <select value={row.match_type} onChange={e => updateRow(row.id, { match_type: e.target.value })}
                              className="h-7 w-22 text-xs bg-secondary border border-border rounded-md px-1">
                              {MATCH_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <Input value={row.group_name} onChange={e => updateRow(row.id, { group_name: e.target.value })}
                              placeholder="A" className="h-7 w-12 text-xs bg-secondary border-border" />
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <span className={`text-[10px] font-medium ${st.cls}`}>{st.label}</span>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex gap-1">
                              <button onClick={() => duplicateRow(row.id)} title="Duplicate" className="text-muted-foreground hover:text-foreground p-1 rounded"><Copy className="w-3 h-3" /></button>
                              <button onClick={() => removeRow(row.id)} title="Remove" className="text-muted-foreground hover:text-red-400 p-1 rounded"><Trash2 className="w-3 h-3" /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── CSV TAB ── */}
          {tab === "csv" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={downloadTemplate} className="gap-1 border-border text-muted-foreground">
                  <Download className="w-3.5 h-3.5" /> Download Template
                </Button>
              </div>

              <div>
                <label className="block text-xs text-muted-foreground mb-2">
                  Paste CSV data (Matchday, Home, Away, Date, Time, Venue, Group). Team names will be auto-matched to registered teams.
                </label>
                <textarea
                  value={csvText}
                  onChange={e => { setCsvText(e.target.value); setCsvParsed([]); setSummary(null); }}
                  placeholder={CSV_TEMPLATE}
                  rows={7}
                  className="w-full bg-secondary border border-border rounded-xl px-4 py-3 text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-ring resize-y"
                />
                <Button size="sm" onClick={handleParse} disabled={!csvText.trim()} className="mt-2 bg-primary text-primary-foreground gap-1">
                  <Upload className="w-3.5 h-3.5" /> Parse &amp; Preview
                </Button>
              </div>

              {csvParsed.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <p className="text-xs text-muted-foreground">{csvParsed.length} rows · Use dropdowns to fix unmatched teams</p>
                    {csvParsed.some(r => !r.home_team || !r.away_team) && (
                      <span className="text-[10px] text-orange-400 bg-orange-500/10 border border-orange-500/20 rounded px-2 py-0.5">
                        {csvParsed.filter(r => !r.home_team || !r.away_team).length} need mapping
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-xs" style={{ minWidth: 860 }}>
                      <thead>
                        <tr className="border-b border-border bg-secondary/50">
                          {["Day", "CSV Home", "→ Home Team", "CSV Away", "→ Away Team", "Date", "Time", "Venue", "Group", "Status"].map(h => (
                            <th key={h} className="px-2 py-2 text-left font-semibold text-muted-foreground whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csvParsed.map((row) => {
                          const st = rowStatus(row);
                          return (
                            <tr key={row.id} className={`border-b border-border/50 ${row.status === "failed" ? "bg-red-500/5" : row.status === "created" ? "bg-green-500/5" : row.status === "duplicate" ? "bg-yellow-500/5" : (!row.home_team || !row.away_team) ? "bg-orange-500/5" : ""}`}>
                              <td className="px-2 py-1.5 font-mono">{row.round}</td>
                              <td className="px-2 py-1.5 text-muted-foreground italic truncate max-w-[90px]" title={row.csv_home_name}>{row.csv_home_name}</td>
                              <td className="px-2 py-1.5">
                                <TeamDropdown value={row.home_team} onChange={v => updateCsvRow(row.id, { home_team: v })} registeredTeams={registeredTeams} placeholder="Select home" />
                              </td>
                              <td className="px-2 py-1.5 text-muted-foreground italic truncate max-w-[90px]" title={row.csv_away_name}>{row.csv_away_name}</td>
                              <td className="px-2 py-1.5">
                                <TeamDropdown value={row.away_team} onChange={v => updateCsvRow(row.id, { away_team: v })} registeredTeams={registeredTeams} placeholder="Select away" />
                              </td>
                              <td className="px-2 py-1.5">
                                <Input type="date" value={row.match_date} onChange={e => updateCsvRow(row.id, { match_date: e.target.value })}
                                  className="h-7 w-28 text-xs bg-secondary border-border" />
                              </td>
                              <td className="px-2 py-1.5">
                                <Input type="time" value={row.match_time} onChange={e => updateCsvRow(row.id, { match_time: e.target.value })}
                                  className="h-7 w-22 text-xs bg-secondary border-border" />
                              </td>
                              <td className="px-2 py-1.5">
                                <Input value={row.venue} onChange={e => updateCsvRow(row.id, { venue: e.target.value })}
                                  placeholder="Venue" className="h-7 w-24 text-xs bg-secondary border-border" />
                              </td>
                              <td className="px-2 py-1.5 font-mono">{row.group_name}</td>
                              <td className="px-2 py-1.5 whitespace-nowrap">
                                <span className={`text-[10px] font-medium ${st.cls}`}>{st.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Text-only fallback info */}
                  <p className="text-[10px] text-muted-foreground mt-2">
                    All teams must be selected from registered teams. Fixtures without team selection will be skipped with a validation error.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-border shrink-0 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-muted-foreground">
            {activeRows.length} row{activeRows.length !== 1 ? "s" : ""} · {registeredTeams.length} registered team{registeredTeams.length !== 1 ? "s" : ""}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} className="border-border">
              {summary ? "Close" : "Cancel"}
            </Button>
            <Button
              onClick={() => {
                if (tab === "manual") save(rows, setRows);
                else save(csvParsed, setCsvParsed);
              }}
              disabled={saving || (tab === "csv" && csvParsed.length === 0)}
              className="bg-primary text-primary-foreground gap-1 min-w-[140px]"
            >
              {saving ? "Saving..." : `Save ${pendingCount} Match${pendingCount !== 1 ? "es" : ""}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors ${active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
    >
      {icon} {label}
    </button>
  );
}