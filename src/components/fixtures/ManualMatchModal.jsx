import React, { useState, useEffect } from "react";
import VenueInput from "@/components/venues/VenueInput";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";
import { PlusCircle, Pencil } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { assignCoreReferee } from "@/lib/coreMatchService";

const MATCH_TYPES = ["League", "Group", "Knockout", "Friendly", "Final"];
const DEFAULT_FORM = {
  home_team_id: "",
  away_team_id: "",
  round_name: "",
  match_date: "",
  match_time: "",
  venue: "",
  match_type: "League",
  stage: "",
  referee_name: "",
  referee_profile_id: "",
  status: "Scheduled",
};

export default function ManualMatchModal({
  open,
  onClose,
  tournamentId,
  competitionId,
  seasonId,
  teams = [],
  match = null, // pass to edit an existing match
}) {
  const { user } = useAuth();
  const isEdit = !!match;

  const [form, setForm] = useState(DEFAULT_FORM);
  const [loading, setLoading] = useState(false);
  const { data: referees = [] } = useQuery({
    queryKey: ["simple-referee-options"],
    queryFn: () => skor.entities.RefereeProfile.filter({ is_public: true }, "full_name", 300),
    staleTime: 60000,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      if (match) {
        setForm({
          home_team_id: match.home_team_id || "",
          away_team_id: match.away_team_id || "",
          round_name: match.round_name || "",
          match_date: match.match_date || "",
          match_time: match.match_time || "",
          venue: match.venue || "",
          match_type: match.match_type || "League",
          stage: match.stage || "",
          referee_name: match.referee_name || "",
          referee_profile_id: "",
          status: match.status || "Scheduled",
        });
      } else {
        setForm(DEFAULT_FORM);
      }
    }
  }, [open, match]);


  useEffect(() => {
    if (!open || !match?.referee_name || !referees.length || form.referee_profile_id) return;
    const current = referees.find(r => (r.full_name || "").trim().toLowerCase() === match.referee_name.trim().toLowerCase());
    if (current) setForm(f => ({ ...f, referee_profile_id: current.id }));
  }, [open, match?.referee_name, referees, form.referee_profile_id]);

  const update = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const validate = () => {
    if (!form.home_team_id) { toast.error("Home team is required."); return false; }
    if (!form.away_team_id) { toast.error("Away team is required."); return false; }
    if (form.home_team_id === form.away_team_id) { toast.error("Home and away teams must be different."); return false; }
    if (!form.match_date) { toast.error("Kickoff date is required."); return false; }
    if (!form.match_time) { toast.error("Kickoff time is required."); return false; }
    if (!tournamentId && !seasonId) { toast.error("No tournament or season linked."); return false; }
    return true;
  };

  const handleSave = async () => {
    if (!validate()) return;

    const homeTeam = teams.find(t => t.id === form.home_team_id);
    const awayTeam = teams.find(t => t.id === form.away_team_id);

    const payload = {
      home_team_id: form.home_team_id,
      away_team_id: form.away_team_id,
      home_team_name: homeTeam?.name || "",
      away_team_name: awayTeam?.name || "",
      round_name: form.round_name || "Matchday 1",
      match_date: form.match_date,
      match_time: form.match_time,
      venue: form.venue || null,
      match_type: form.match_type,
      stage: form.stage || null,
      status: isEdit ? form.status : "Scheduled",
    };

    if (!isEdit) {
      // Only set IDs and scores on create
      payload.tournament_id = tournamentId || null;
      payload.competition_id = competitionId || null;
      payload.season_id = seasonId || null;
      payload.home_score = 0;
      payload.away_score = 0;
      if (user?.email) payload.organizer_email = user.email;
    }

    setLoading(true);
    try {
      if (isEdit) {
        await skor.entities.Match.update(match.id, payload);
        await assignCoreReferee(match.id, form.referee_profile_id || null);
        toast.success("Match updated!");
      } else {
        const created = await skor.entities.Match.create(payload);
        if (created?.id && form.referee_profile_id) await assignCoreReferee(created.id, form.referee_profile_id);
        toast.success("Match created!");
      }
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to save match");
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit
              ? <><Pencil className="w-5 h-5 text-primary" /> Edit Match</>
              : <><PlusCircle className="w-5 h-5 text-primary" /> Create Match Manually</>
            }
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Teams */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Home Team *</Label>
              <Select value={form.home_team_id} onValueChange={v => update("home_team_id", v)}>
                <SelectTrigger className="bg-secondary">
                  <SelectValue placeholder="Select home team" />
                </SelectTrigger>
                <SelectContent>
                  {teams.map(t => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Away Team *</Label>
              <Select value={form.away_team_id} onValueChange={v => update("away_team_id", v)}>
                <SelectTrigger className="bg-secondary">
                  <SelectValue placeholder="Select away team" />
                </SelectTrigger>
                <SelectContent>
                  {teams.map(t => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Round & Match Type */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Matchday / Round</Label>
              <Input
                value={form.round_name}
                onChange={e => update("round_name", e.target.value)}
                placeholder="e.g. Matchday 1, Semi-Final"
                className="bg-secondary"
              />
            </div>
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Match Type</Label>
              <Select value={form.match_type} onValueChange={v => update("match_type", v)}>
                <SelectTrigger className="bg-secondary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MATCH_TYPES.map(t => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Kickoff Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Kickoff Date *</Label>
              <Input type="date" value={form.match_date} onChange={e => update("match_date", e.target.value)} className="bg-secondary" />
            </div>
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Kickoff Time *</Label>
              <Input type="time" value={form.match_time} onChange={e => update("match_time", e.target.value)} className="bg-secondary" />
            </div>
          </div>

          {/* Venue */}
          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Venue (optional)</Label>
            <VenueInput value={form.venue} onChange={v => update("venue", v)} placeholder="e.g. National Stadium" />
          </div>

          {/* Group / Stage (optional) */}
          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Group / Stage (optional)</Label>
            <Input value={form.stage} onChange={e => update("stage", e.target.value)} placeholder="e.g. Group A, Quarter Final" className="bg-secondary" />
          </div>

          {/* Referee */}
          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Referee (optional)</Label>
            <Select value={form.referee_profile_id || "none"} onValueChange={v => {
              const id = v === "none" ? "" : v;
              const ref = referees.find(r => r.id === id);
              setForm(f => ({ ...f, referee_profile_id: id, referee_name: ref?.full_name || "" }));
            }}>
              <SelectTrigger className="bg-secondary"><SelectValue placeholder="No referee assigned" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No referee assigned</SelectItem>
                {referees.map(ref => <SelectItem key={ref.id} value={ref.id}>{ref.full_name || "Referee"}{ref.badge_level ? ` · ${ref.badge_level}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground mt-1">Optional. The fixture can start without a referee.</p>
          </div>

          {/* Status — only shown in edit mode */}
          {isEdit && (
            <div>
              <Label className="text-sm font-semibold mb-1.5 block">Status</Label>
              <Select value={form.status} onValueChange={v => update("status", v)}>
                <SelectTrigger className="bg-secondary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["Scheduled", "Live", "Completed", "postponed", "cancelled"].map(s => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <Button variant="outline" onClick={onClose} className="flex-1 border-border">Cancel</Button>
          <Button onClick={handleSave} disabled={loading} className="flex-1 bg-primary text-primary-foreground">
            {loading ? "Saving..." : isEdit ? "Update Match" : "Create Match"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}