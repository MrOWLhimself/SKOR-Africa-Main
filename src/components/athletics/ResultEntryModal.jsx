import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import { useQuery } from "@tanstack/react-query";
import { SPECIAL_CODES } from "@/lib/athletics";
import { attemptMarks, beats, formatMark, laneDraw, parseMark, qualifyAcrossHeats, rankEntries, windLegal } from "@/lib/athleticsResults";
import { toast } from "sonner";

export default function ResultEntryModal({ open, onClose, round, event, tournamentId, isOrganizer }) {
  const [rows, setRows] = useState([]);
  const [windReading, setWindReading] = useState(round.wind_reading || "");
  const [saving, setSaving] = useState(false);
  const [newAthleteRow, setNewAthleteRow] = useState({ bib_number: "", athlete_name: "", team_name: "" });

  const { data: athletes = [] } = useQuery({
    queryKey: ["athletics-registrations", tournamentId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ tournament_id: tournamentId }, "bib_number", 300),
    enabled: !!tournamentId,
  });

  const { data: existingEntries = [] } = useQuery({
    queryKey: ["entries", round.id],
    queryFn: () => skor.entities.AthleticsEntry.filter({ round_id: round.id }, "position", 80),
    enabled: !!round.id,
  });

  const { data: existingAttempts = [] } = useQuery({
    queryKey: ["athletics-attempts", round.id],
    queryFn: () => skor.entities.AthleticsAttempt.filter({ round_id: round.id }, "attempt_number", 300),
    enabled: !!round.id,
  });
  const { data: existingPoints = [] } = useQuery({
    queryKey: ["athletics-points", round.id],
    queryFn: () => skor.entities.ChampionshipPointsLog.filter({ event_id: event.id }, "position", 100),
    enabled: !!event.id && !!round.is_final,
  });
  const isFieldEvent = event.result_type !== "time";
  const attemptCount = Number(event.attempts_final || event.attempts_qualifying || 6);

  useEffect(() => {
    if (existingEntries.length > 0) {
      setRows(existingEntries.map(e => ({
        id: e.id,
        athlete_id: e.athlete_id,
        team_id: e.team_id || null,
        bib_number: e.bib_number,
        athlete_name: e.athlete_name || "",
        team_name: e.team_name || "",
        lane_number: e.lane_number || null,
        result_raw: e.result_display || "",
        wind_reading: e.wind_reading ?? "",
        special_code: e.special_code || "",
        attempts: Array.from({ length: attemptCount }, (_, index) => {
          const attempt = existingAttempts.find(a => a.entry_id === e.id && a.attempt_number === index + 1);
          return { id: attempt?.id || null, value: attempt?.foul ? "X" : attempt?.pass ? "-" : attempt?.result_display || "" };
        }),
      })));
    }
  }, [existingEntries.length, existingAttempts.length]);

  const addAthleteRow = () => {
    if (!newAthleteRow.bib_number && !newAthleteRow.athlete_name) return;
    const athlete = athletes.find(a => a.bib_number == newAthleteRow.bib_number);
    setRows(prev => [...prev, {
      id: null,
      athlete_id: athlete?.id || newAthleteRow.bib_number,
      team_id: athlete?.team_id || null,
      bib_number: newAthleteRow.bib_number || "",
      athlete_name: athlete?.athlete_name || newAthleteRow.athlete_name,
      team_name: athlete?.team_name || newAthleteRow.team_name,
      result_raw: "",
      wind_reading: "",
      special_code: "",
      attempts: Array.from({ length: attemptCount }, () => ({ id: null, value: "" })),
    }]);
    setNewAthleteRow({ bib_number: "", athlete_name: "", team_name: "" });
  };

  const seedRegisteredAthletes = () => {
    const registered = athletes.filter(athlete => {
      if (!athlete.event_ids) return true;
      const eventIds = Array.isArray(athlete.event_ids) ? athlete.event_ids : String(athlete.event_ids).split(",");
      return eventIds.map(String).includes(String(event.id));
    });
    const alreadyAdded = new Set(rows.map(row => String(row.athlete_id)));
    const seeded = registered.filter(athlete => !alreadyAdded.has(String(athlete.id))).map((athlete, index) => ({
      id: null,
      athlete_id: athlete.id,
      team_id: athlete.team_id || null,
      bib_number: athlete.bib_number || "",
      athlete_name: athlete.athlete_name,
      team_name: athlete.team_name || "",
      lane_number: rows.length + index + 1,
      result_raw: "",
      wind_reading: "",
      special_code: "",
      attempts: Array.from({ length: attemptCount }, () => ({ id: null, value: "" })),
    }));
    setRows(previous => [...previous, ...seeded]);
  };

  const updateRow = (idx, field, value) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: value } : r));
  };

  // Qualifiers from the previous round, best first, with a lane draw (centre lanes to the best seeds).
  const seedQualifiers = async () => {
    const prevNo = Number(round.round_number || 1) - 1;
    if (prevNo < 1) return;
    const prevRounds = (await skor.entities.AthleticsRound.filter({ event_id: event.id }, "round_number", 50)).filter((r) => Number(r.round_number) === prevNo);
    let pool = [];
    for (const r of prevRounds) pool = pool.concat(await skor.entities.AthleticsEntry.filter({ round_id: r.id }, "position", 60));
    const cmp = (x, y) => (x.description === y.description ? (event.result_type === "time" ? (x.result_value ?? 1e9) - (y.result_value ?? 1e9) : (y.result_value ?? -1) - (x.result_value ?? -1)) : x.description === "Q" ? -1 : 1);
    const qualified = pool.filter((e) => e.qualified_for_next).sort(cmp);
    if (!qualified.length) { toast.error("No qualifiers marked in the previous round yet"); return; }
    const lanes = laneDraw(qualified.map((e) => e.athlete_id));
    const already = new Set(rows.map((row) => String(row.athlete_id)));
    setRows((prev) => [...prev, ...qualified.filter((e) => !already.has(String(e.athlete_id))).map((e) => ({
      id: null, athlete_id: e.athlete_id, team_id: e.team_id || null, bib_number: e.bib_number || "", athlete_name: e.athlete_name, team_name: e.team_name || "",
      lane_number: isFieldEvent ? null : lanes.get(e.athlete_id), result_raw: "", wind_reading: "", special_code: "",
      attempts: Array.from({ length: attemptCount }, () => ({ id: null, value: "" })),
    }))]);
    toast.success(`${qualified.length} qualifiers added${isFieldEvent ? "" : " with lanes drawn"}`);
  };

  const rankAndSave = async () => {
    setSaving(true);
    try {
      const resultType = event.result_type || "time";
      const normalizedRows = rows.map((row) => {
        if (!isFieldEvent || row.special_code || row.result_raw) return row;
        const best = attemptMarks(row.attempts, resultType)[0];
        return { ...row, result_raw: best != null ? formatMark(best, resultType) : "" };
      });
      if (windReading !== "") await skor.entities.AthleticsRound.update(round.id, { wind_reading: parseFloat(windReading) || null });

      const pos = rankEntries(normalizedRows.map((r) => ({ key: String(r.athlete_id), mark: parseMark(r.result_raw, resultType), special_code: r.special_code, attempts: r.attempts })), resultType);
      const pointsScale = [10, 8, 6, 5, 4, 3, 2, 1];

      // Records to beat: meet record for this discipline / gender, and each athlete's personal best.
      const records = await skor.entities.AthleticsRecord.filter({ tournament_id: tournamentId, discipline: event.discipline, gender: event.gender }, "", 20).catch(() => []);
      const meetRecord = records.filter((r) => r.record_type === "meet").sort((x, y) => (resultType === "time" ? x.result_value - y.result_value : y.result_value - x.result_value))[0];
      let bestSoFar = meetRecord?.result_value ?? null;

      const saved = [];
      for (const row of normalizedRows) {
        const value = row.special_code ? null : parseMark(row.result_raw, resultType);
        const position = row.special_code ? null : pos.get(String(row.athlete_id)) || null;
        const wind = row.wind_reading !== "" && row.wind_reading != null ? parseFloat(row.wind_reading) : windReading !== "" ? parseFloat(windReading) : null;
        const legal = !event.wind_required || windLegal(wind);
        const isMR = value != null && legal && beats(value, bestSoFar, resultType);
        let isPB = false;
        if (value != null && legal && row.athlete_name) {
          const pbs = await skor.entities.AthletePersonalBest.filter({ athlete_name: row.athlete_name, discipline: event.discipline }, "", 20).catch(() => []);
          const pb = pbs.filter((x) => x.result_value != null).sort((x, y) => (resultType === "time" ? x.result_value - y.result_value : y.result_value - x.result_value))[0];
          isPB = beats(value, pb?.result_value ?? null, resultType);
          if (isPB) {
            const pbPayload = { athlete_name: row.athlete_name, discipline: event.discipline, gender: event.gender || null, result_value: value, result_display: formatMark(value, resultType), wind_reading: wind, set_at_tournament_id: tournamentId, set_at_date: new Date().toISOString().slice(0, 10) };
            // A best set at another organiser's meet cannot be edited here: record the new best as its own row.
            const updated = pb?.id && pb.set_at_tournament_id === tournamentId ? await skor.entities.AthletePersonalBest.update(pb.id, pbPayload).catch(() => null) : null;
            if (!updated) await skor.entities.AthletePersonalBest.create(pbPayload).catch(() => null);
          }
        }
        if (isMR) bestSoFar = value;
        const payload = {
          round_id: round.id, event_id: event.id, tournament_id: tournamentId, athlete_id: row.athlete_id, team_id: row.team_id,
          bib_number: parseInt(row.bib_number) || null, athlete_name: row.athlete_name, team_name: row.team_name, lane_number: row.lane_number || null,
          result_display: value == null ? null : formatMark(value, resultType), result_value: value, wind_reading: Number.isFinite(wind) ? wind : null,
          special_code: row.special_code || null, position, is_meet_record: isMR, is_personal_best: isPB,
          qualified_for_next: false,
          championship_points: round.is_final && position ? Number(pointsScale[position - 1] || 0) * Number(event.championship_points_multiplier || 1) : 0,
        };
        const savedEntry = row.id ? await skor.entities.AthleticsEntry.update(row.id, payload) : await skor.entities.AthleticsEntry.create(payload);
        saved.push({ ...payload, id: savedEntry?.id || row.id });
        if (isFieldEvent) {
          for (let index = 0; index < row.attempts.length; index++) {
            const attempt = row.attempts[index];
            if (!attempt.value && !attempt.id) continue;
            const v = String(attempt.value || "").trim();
            const invalid = ["X", "-", "R", "P"].includes(v.toUpperCase());
            const attemptPayload = { entry_id: savedEntry.id, round_id: round.id, event_id: event.id, tournament_id: tournamentId, athlete_id: row.athlete_id, attempt_number: index + 1, foul: v.toUpperCase() === "X", pass: v === "-", result_display: invalid ? null : v || null, result_value: invalid ? null : parseMark(v, resultType) };
            if (attempt.id) await skor.entities.AthleticsAttempt.update(attempt.id, attemptPayload); else await skor.entities.AthleticsAttempt.create(attemptPayload);
          }
        }
        if (round.is_final && position) {
          const pointsPayload = { tournament_id: tournamentId, team_id: row.team_id || null, team_name: row.team_name, event_id: event.id, event_name: event.event_name, athlete_id: row.athlete_id, athlete_name: row.athlete_name, position, points_earned: payload.championship_points, is_relay: event.discipline === "relay" || /relay/i.test(event.discipline || "") };
          const existingPoint = existingPoints.find((point) => point.athlete_id === row.athlete_id && point.event_id === event.id);
          if (existingPoint) await skor.entities.ChampionshipPointsLog.update(existingPoint.id, pointsPayload); else await skor.entities.ChampionshipPointsLog.create(pointsPayload);
        }
      }

      // New meet record: save it.
      const mr = saved.filter((e) => e.is_meet_record).sort((x, y) => (resultType === "time" ? x.result_value - y.result_value : y.result_value - x.result_value))[0];
      if (mr) {
        const recPayload = { tournament_id: tournamentId, event_id: event.id, discipline: event.discipline, gender: event.gender, age_group: event.age_group || null, record_type: "meet", result_value: mr.result_value, result_display: mr.result_display, wind_reading: mr.wind_reading, athlete_id: mr.athlete_id, athlete_name: mr.athlete_name, team_id: mr.team_id, team_name: mr.team_name, set_at: new Date().toISOString().slice(0, 10) };
        if (meetRecord?.id) await skor.entities.AthleticsRecord.update(meetRecord.id, recPayload).catch(() => null); else await skor.entities.AthleticsRecord.create(recPayload).catch(() => null);
      }

      await skor.entities.AthleticsRound.update(round.id, { status: "completed" });

      // Qualification across every heat of this round: Q by place, q fastest losers.
      if (!round.is_final) {
        const sibling = (await skor.entities.AthleticsRound.filter({ event_id: event.id }, "round_number", 50)).filter((r) => Number(r.round_number) === Number(round.round_number) && !r.is_final);
        const heats = [];
        for (const r of sibling) {
          const es = r.id === round.id ? saved : await skor.entities.AthleticsEntry.filter({ round_id: r.id }, "position", 60);
          heats.push(es.map((e) => ({ ...e, key: e.id, mark: e.result_value })));
        }
        const perHeat = Number(round.advance_count || event.advance_per_heat || 0);
        const q = qualifyAcrossHeats(heats, { perHeat, fastest: Number(event.advance_fastest || 0), resultType });
        for (const e of heats.flat()) {
          const flag = q.get(e.key) || null;
          if (Boolean(flag) !== Boolean(e.qualified_for_next) || (flag || null) !== (e.description || null)) {
            await skor.entities.AthleticsEntry.update(e.id, { qualified_for_next: !!flag, description: flag });
          }
        }
      }
      toast.success("Results saved");
      onClose();
    } catch (e) {
      toast.error(e.message || "Could not save the results");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl bg-card border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">{event.event_name} · {round.round_name}</DialogTitle>
        </DialogHeader>

        {event.wind_required && (
          <div className="flex items-center gap-3 py-2 border-b border-border/30">
            <Label className="shrink-0">Wind reading (m/s)</Label>
            <Input type="number" step="0.1" value={windReading} onChange={e => setWindReading(e.target.value)} className="bg-secondary w-24" placeholder="+0.8" />
          </div>
        )}

        {/* Add athlete */}
        <div className="py-2 border-b border-border/30">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs text-muted-foreground font-bold uppercase">Add Athlete to Round</p>
            <div className="flex flex-wrap gap-2">{Number(round.round_number || 1) > 1 && <Button type="button" size="sm" variant="outline" onClick={seedQualifiers}>Add qualifiers from previous round</Button>}<Button type="button" size="sm" variant="outline" onClick={seedRegisteredAthletes}>Seed registered athletes</Button></div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Input
              value={newAthleteRow.bib_number}
              onChange={e => setNewAthleteRow(p => ({ ...p, bib_number: e.target.value }))}
              placeholder="Bib #" className="bg-secondary w-20"
            />
            <Input
              value={newAthleteRow.athlete_name}
              onChange={e => setNewAthleteRow(p => ({ ...p, athlete_name: e.target.value }))}
              placeholder="Athlete name" className="bg-secondary flex-1"
            />
            <Input
              value={newAthleteRow.team_name}
              onChange={e => setNewAthleteRow(p => ({ ...p, team_name: e.target.value }))}
              placeholder="Team" className="bg-secondary w-28"
            />
            <Button onClick={addAthleteRow} size="sm" variant="outline" className="border-border shrink-0">Add</Button>
          </div>
        </div>

        {/* Rows table */}
        <div className="space-y-2">
          {rows.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">Add athletes above to enter results</p>
          )}
          {rows.map((row, idx) => (
            <div key={idx} className="p-2 bg-secondary rounded-lg space-y-2">
              <div className="flex items-center gap-2">
              {event.result_type === "time" && <Input type="number" min="1" value={row.lane_number || idx + 1} onChange={e => updateRow(idx, "lane_number", Number(e.target.value))} className="bg-card w-14 text-xs" aria-label={`Lane for ${row.athlete_name}`} />}
              <span className="font-mono text-xs text-muted-foreground w-8 text-center">{row.bib_number || "—"}</span>
              <span className="text-sm font-medium flex-1 min-w-0 truncate">{row.athlete_name}</span>
              <span className="text-xs text-muted-foreground w-16 truncate hidden sm:block">{row.team_name}</span>
              <Input
                value={row.result_raw}
                onChange={e => updateRow(idx, "result_raw", e.target.value)}
                placeholder={event.result_type === "time" ? "10.82" : "7.91m"}
                className="bg-card w-24 text-sm font-mono"
                disabled={!!row.special_code}
              />
              {event.wind_required && (
                <Input
                  value={row.wind_reading}
                  onChange={e => updateRow(idx, "wind_reading", e.target.value)}
                  placeholder="wind"
                  className="bg-card w-16 text-xs"
                  disabled={!!row.special_code}
                />
              )}
              <Select value={row.special_code || "valid"} onValueChange={v => updateRow(idx, "special_code", v === "valid" ? "" : v)}>
                <SelectTrigger className="bg-card w-20 text-xs">
                  <SelectValue placeholder="Code" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="valid">Valid</SelectItem>
                  {SPECIAL_CODES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              </div>
              {isFieldEvent && <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 pl-10">{row.attempts.map((attempt, attemptIndex) => <Input key={attemptIndex} value={attempt.value} placeholder={`A${attemptIndex + 1}`} onChange={e => setRows(prev => prev.map((item, rowIndex) => rowIndex === idx ? { ...item, attempts: item.attempts.map((a, i) => i === attemptIndex ? { ...a, value: e.target.value } : a) } : item))} className="bg-card h-8 text-xs font-mono" />)}</div>}
            </div>
          ))}
        </div>

        <div className="flex justify-between items-center pt-2">
          <p className="text-xs text-muted-foreground">Results will be auto-ranked and round marked complete</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} className="border-border">Cancel</Button>
            <Button onClick={rankAndSave} disabled={rows.length === 0 || saving} className="bg-primary text-primary-foreground">
              {saving ? "Saving..." : "Save & Rank"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
