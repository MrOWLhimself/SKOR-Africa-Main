import React, { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { skor } from "@/api/skorClient";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";

export default function CreateSeasonModal({ open, onClose, competition }) {
  const requestId = useRef(null);
  const currentYear = new Date().getFullYear();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({
    year: currentYear,
    name: `Season ${currentYear}`,
  });

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    try {
      requestId.current ||= crypto.randomUUID();

      // Season creation is intentionally lightweight. The RPC creates the
      // linked draft tournament engine, then the organizer completes all
      // operational setup in Tournament Settings.
      const details = {
        year: Number(form.year),
        name: form.name.trim(),
        tournament_type: "League",
        max_teams: 16,
        registration_fee: 0,
        victory_points: 3,
        draw_points: 1,
        defeat_points: 0,
        allow_part_payment: false,
        minimum_deposit_percent: 100,
        is_public: true,
      };
      const bootstrapStages = [
        { name: "League", slug: "league", stage_type: "league", format: "League", order_index: 0, is_active: true },
      ];

      const { data, error: createError } = await skor.supabase.rpc("create_competition_season_v1", {
        p_competition_id: competition.id,
        p_request_id: requestId.current,
        p_details: details,
        p_stages: bootstrapStages,
        p_invited_team_ids: [],
      });
      if (createError) throw createError;
      if (!data?.season_id || !data?.tournament_id) throw new Error("Season creation did not return its linked tournament.");

      requestId.current = null;
      toast.success(`${details.name} created. Complete the setup in Tournament Settings.`);
      setForm({ year: currentYear, name: `Season ${currentYear}` });
      onClose(data.tournament_id);
    } catch (err) {
      console.error("CreateSeasonModal error:", err);
      const msg = err?.message || "Something went wrong. Please try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const valid = Number(form.year) >= 1900 && Number(form.year) <= 3000 && form.name.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !creating) onClose(); }}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl">Create new season</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Create the edition first. SKOR will create its linked tournament automatically and take you there to finish registration, format, dates, teams, stages, fixtures and match rules.
        </p>

        {error && (
          <div className="flex items-start gap-3 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 py-2">
          <div>
            <Label>Year</Label>
            <Input type="number" value={form.year} onChange={(e) => setForm((p) => ({ ...p, year: e.target.value }))} />
          </div>
          <div>
            <Label>Season name</Label>
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Season 4" />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onClose()} disabled={creating}>Cancel</Button>
          <Button onClick={handleCreate} disabled={!valid || creating}>
            {creating ? "Creating…" : "Create season & continue"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
