import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { useMutation } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

const MONTHS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

const NOT_HELD_REASONS = [
  { value: "covid", label: "COVID-19 pandemic" },
  { value: "funding", label: "Lack of funding" },
  { value: "venue", label: "Venue unavailable" },
  { value: "other", label: "Other reason" },
];

export default function AddHistoricalSeasonModal({
  competition,
  season,
  onClose,
  onSuccess,
}) {
  const [formData, setFormData] = useState({
    season_year: season?.season_year || new Date().getFullYear() - 1,
    season_label: season?.season_label || "",
    was_held: season?.was_held ?? true,
    not_held_reason: season?.not_held_reason || "",
    not_held_notes: season?.not_held_notes || "",
    start_month: season?.start_month || "",
    start_year: season?.start_year || "",
    end_month: season?.end_month || "",
    end_year: season?.end_year || "",
    champion_team: season?.champion_team || "",
    runner_up_team: season?.runner_up_team || "",
    third_place_team: season?.third_place_team || "",
    top_scorer_name: season?.top_scorer_name || "",
    top_scorer_goals: season?.top_scorer_goals || "",
    top_scorer_team: season?.top_scorer_team || "",
    best_player_name: season?.best_player_name || "",
    best_player_team: season?.best_player_team || "",
    best_goalkeeper_name: season?.best_goalkeeper_name || "",
    best_goalkeeper_team: season?.best_goalkeeper_team || "",
    fair_play_award: season?.fair_play_award || "",
    num_teams: season?.num_teams || "",
    matches_played: season?.matches_played || "",
    total_goals: season?.total_goals || "",
    venue_name: season?.venue_name || "",
    venue_city: season?.venue_city || "",
    venue_state: season?.venue_state || "",
    season_notes: season?.season_notes || "",
  });

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const payload = {
        ...data,
        competition_id: competition.id,
        detail_level: "basic",
      };

      if (season?.id) {
        return skor.entities.HistoricalSeason.update(season.id, payload);
      } else {
        return skor.entities.HistoricalSeason.create(payload);
      }
    },
    onSuccess: (data) => {
      toast.success(season ? "Season updated!" : "Previous season saved!");
      if (onSuccess) onSuccess(data);
    },
    onError: (err) => {
      toast.error("Failed to save: " + (err?.message || "Please try again."));
    },
  });

  const handleSave = () => {
    if (!competition?.id) {
      toast.error("Competition not loaded. Please try again.");
      return;
    }
    if (!formData.season_year) {
      toast.error("Season year is required.");
      return;
    }
    saveMutation.mutate(formData);
  };

  return (
    <Dialog open={true} onOpenChange={(isOpen) => { if (!isOpen && !saveMutation.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {season ? `Edit Season ${season.season_year}` : "Add Previous Season"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* BASIC INFORMATION */}
          <div className="space-y-4 border-b border-white/10 pb-4">
            <h3 className="font-heading font-bold text-sm uppercase tracking-wider">
              Basic Information
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-xs">Season Year *</Label>
                <Input
                  type="number"
                  value={formData.season_year}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      season_year: parseInt(e.target.value),
                    })
                  }
                  placeholder="2022"
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Season Label (optional)</Label>
                <Input
                  type="text"
                  value={formData.season_label}
                  onChange={(e) =>
                    setFormData({ ...formData, season_label: e.target.value })
                  }
                  placeholder="e.g. Season 4, Spring 2022"
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Was this season held?</Label>
              <div className="mt-2 flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="was_held"
                    checked={formData.was_held}
                    onChange={() => setFormData({ ...formData, was_held: true })}
                    className="w-4 h-4"
                  />
                  <span className="text-sm">Yes</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="was_held"
                    checked={!formData.was_held}
                    onChange={() =>
                      setFormData({ ...formData, was_held: false })
                    }
                    className="w-4 h-4"
                  />
                  <span className="text-sm">No (suspended/cancelled)</span>
                </label>
              </div>
            </div>

            {!formData.was_held && (
              <div>
                <Label className="text-xs">Reason</Label>
                <Select
                  value={formData.not_held_reason}
                  onValueChange={(value) =>
                    setFormData({ ...formData, not_held_reason: value })
                  }
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {NOT_HELD_REASONS.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formData.not_held_reason === "other" && (
                  <Input
                    type="text"
                    value={formData.not_held_notes}
                    onChange={(e) =>
                      setFormData({ ...formData, not_held_notes: e.target.value })
                    }
                    placeholder="Please specify..."
                    className="mt-2"
                  />
                )}
              </div>
            )}

            {formData.was_held && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs">Start Month/Year</Label>
                    <div className="flex gap-2 mt-1">
                      <Select
                        value={String(formData.start_month)}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            start_month: parseInt(value),
                          })
                        }
                      >
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Month" />
                        </SelectTrigger>
                        <SelectContent>
                          {MONTHS.map((m) => (
                            <SelectItem key={m.value} value={String(m.value)}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        value={formData.start_year}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            start_year: parseInt(e.target.value),
                          })
                        }
                        placeholder="Year"
                        className="w-24"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">End Month/Year</Label>
                    <div className="flex gap-2 mt-1">
                      <Select
                        value={String(formData.end_month)}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            end_month: parseInt(value),
                          })
                        }
                      >
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Month" />
                        </SelectTrigger>
                        <SelectContent>
                          {MONTHS.map((m) => (
                            <SelectItem key={m.value} value={String(m.value)}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        value={formData.end_year}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            end_year: parseInt(e.target.value),
                          })
                        }
                        placeholder="Year"
                        className="w-24"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* FINAL RESULTS (only if held) */}
          {formData.was_held && (
            <div className="space-y-4 border-b border-white/10 pb-4">
              <h3 className="font-heading font-bold text-sm uppercase tracking-wider">
                Final Results
              </h3>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs">Champion *</Label>
                  <Input
                    type="text"
                    value={formData.champion_team}
                    onChange={(e) =>
                      setFormData({ ...formData, champion_team: e.target.value })
                    }
                    placeholder="Team name"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Runner-up</Label>
                  <Input
                    type="text"
                    value={formData.runner_up_team}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        runner_up_team: e.target.value,
                      })
                    }
                    placeholder="Team name"
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Third Place</Label>
                <Input
                  type="text"
                  value={formData.third_place_team}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      third_place_team: e.target.value,
                    })
                  }
                  placeholder="Team name"
                  className="mt-1"
                />
              </div>

              <div className="bg-white/5 border border-white/10 rounded p-3 space-y-3">
                <h4 className="text-xs font-bold uppercase">Top Scorer</h4>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    type="text"
                    value={formData.top_scorer_name}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        top_scorer_name: e.target.value,
                      })
                    }
                    placeholder="Player name"
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      value={formData.top_scorer_goals}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          top_scorer_goals: parseInt(e.target.value),
                        })
                      }
                      placeholder="Goals"
                      className="w-20"
                    />
                    <Input
                      type="text"
                      value={formData.top_scorer_team}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          top_scorer_team: e.target.value,
                        })
                      }
                      placeholder="Team"
                      className="flex-1"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs">Best Player</Label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      type="text"
                      value={formData.best_player_name}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          best_player_name: e.target.value,
                        })
                      }
                      placeholder="Player name"
                      className="flex-1"
                    />
                    <Input
                      type="text"
                      value={formData.best_player_team}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          best_player_team: e.target.value,
                        })
                      }
                      placeholder="Team"
                      className="w-24"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Best Goalkeeper</Label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      type="text"
                      value={formData.best_goalkeeper_name}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          best_goalkeeper_name: e.target.value,
                        })
                      }
                      placeholder="Player name"
                      className="flex-1"
                    />
                    <Input
                      type="text"
                      value={formData.best_goalkeeper_team}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          best_goalkeeper_team: e.target.value,
                        })
                      }
                      placeholder="Team"
                      className="w-24"
                    />
                  </div>
                </div>
              </div>

              <div>
                <Label className="text-xs">Fair Play Award</Label>
                <Input
                  type="text"
                  value={formData.fair_play_award}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      fair_play_award: e.target.value,
                    })
                  }
                  placeholder="Team name"
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* SEASON STATISTICS */}
          {formData.was_held && (
            <div className="space-y-4 border-b border-white/10 pb-4">
              <h3 className="font-heading font-bold text-sm uppercase tracking-wider">
                Season Statistics
              </h3>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs">Number of Teams</Label>
                  <Input
                    type="number"
                    value={formData.num_teams}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        num_teams: parseInt(e.target.value),
                      })
                    }
                    placeholder="12"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Matches Played</Label>
                  <Input
                    type="number"
                    value={formData.matches_played}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        matches_played: parseInt(e.target.value),
                      })
                    }
                    placeholder="38"
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Total Goals Scored</Label>
                <Input
                  type="number"
                  value={formData.total_goals}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      total_goals: parseInt(e.target.value),
                    })
                  }
                  placeholder="94"
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* VENUE & LOCATION */}
          {formData.was_held && (
            <div className="space-y-4 border-b border-white/10 pb-4">
              <h3 className="font-heading font-bold text-sm uppercase tracking-wider">
                Venue & Location
              </h3>

              <div>
                <Label className="text-xs">Main Venue</Label>
                <Input
                  type="text"
                  value={formData.venue_name}
                  onChange={(e) =>
                    setFormData({ ...formData, venue_name: e.target.value })
                  }
                  placeholder="Stadium or venue name"
                  className="mt-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs">City</Label>
                  <Input
                    type="text"
                    value={formData.venue_city}
                    onChange={(e) =>
                      setFormData({ ...formData, venue_city: e.target.value })
                    }
                    placeholder="City"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">State</Label>
                  <Input
                    type="text"
                    value={formData.venue_state}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        venue_state: e.target.value,
                      })
                    }
                    placeholder="State/Province"
                    className="mt-1"
                  />
                </div>
              </div>
            </div>
          )}

          {/* NOTES */}
          {formData.was_held && (
            <div className="space-y-4">
              <h3 className="font-heading font-bold text-sm uppercase tracking-wider">
                Notes (Optional)
              </h3>

              <div>
                <Label className="text-xs">Season Notes & Memorable Moments</Label>
                <textarea
                  value={formData.season_notes}
                  onChange={(e) =>
                    setFormData({ ...formData, season_notes: e.target.value })
                  }
                  placeholder="Any memorable moments, stories, or context about this season..."
                  className="mt-1 w-full bg-input border border-input rounded-md p-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  rows="4"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saveMutation.isPending || !competition?.id}
              className="bg-primary hover:bg-primary/90"
            >
              {saveMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {season ? "Update Season" : "Save Season"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}