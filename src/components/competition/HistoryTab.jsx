import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Plus, Edit2, Trash2 } from "lucide-react";
import AddHistoricalSeasonModal from "./AddHistoricalSeasonModal";

export default function HistoryTab({ competition }) {
  const [showAddModal, setShowAddModal] = useState(false);
  const queryClient = useQueryClient();

  const { data: historicalSeasons = [], isLoading } = useQuery({
    queryKey: ["historicalSeasons", competition.id],
    queryFn: () =>
      skor.entities.HistoricalSeason.filter({
        competition_id: competition.id,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (seasonId) =>
      skor.entities.HistoricalSeason.delete(seasonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["historicalSeasons"] });
    },
  });

  const foundedYear = competition.founded_year;
  const orderedSeasons = [...historicalSeasons].sort((a, b) =>
    Number(b.season_year || b.end_year || b.start_year || 0) - Number(a.season_year || a.end_year || a.start_year || 0)
  );
  const currentYear = new Date().getFullYear();
  const missingYears = foundedYear
    ? Array.from({ length: currentYear - foundedYear }, (_, i) => foundedYear + i).filter(
        (year) => !historicalSeasons.some((s) => s.season_year === year)
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-heading font-bold mb-2">{competition.name} — History</h2>
        {foundedYear ? (
          <p className="text-white/60 text-sm">
            Running since {foundedYear} · {historicalSeasons.length} season(s) on Skôr Africa
          </p>
        ) : (
          <p className="text-white/60 text-sm text-yellow-500">
            ⚠️ Set the founding year to see missing seasons
          </p>
        )}
      </div>

      {/* Missing years alert */}
      {missingYears.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-lg p-4">
          <p className="text-sm text-white/70 mb-2">
            <strong>{missingYears.length}</strong> previous season(s) not yet added:
          </p>
          <p className="text-xs text-white/50 mb-3">{missingYears.join(", ")}</p>
          <Button
            onClick={() => setShowAddModal(true)}
            size="sm"
            className="bg-primary hover:bg-primary/90"
          >
            <Plus className="w-4 h-4 mr-1" /> Add Previous Season
          </Button>
        </div>
      )}

      {/* Added seasons */}
      {isLoading ? (
        <div className="text-center py-8 text-white/50">Loading seasons...</div>
      ) : historicalSeasons.length === 0 ? (
        <div className="bg-white/5 border border-white/10 rounded-lg p-8 text-center">
          <p className="text-white/60 mb-4">No historical seasons added yet</p>
          <Button
            onClick={() => setShowAddModal(true)}
            size="sm"
            className="bg-primary hover:bg-primary/90"
          >
            <Plus className="w-4 h-4 mr-1" /> Add First Season
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {orderedSeasons
            .map((season) => (
              <div
                key={season.id}
                className="bg-white/5 border border-white/10 rounded-lg p-4 hover:bg-white/8 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-heading text-lg font-bold">
                        {season.season_label || `Season ${season.season_year}`}
                      </h3>
                      {!season.was_held && (
                        <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-1 rounded">
                          Not held
                        </span>
                      )}
                      <span className="text-xs bg-white/10 text-white/60 px-2 py-1 rounded">
                        📁 Historical import
                      </span>
                    </div>
                    {season.was_held ? (
                      <>
                        <p className="text-sm text-white/70 mb-2">
                          {season.champion_team && (
                            <>
                              <strong>Champion:</strong> {season.champion_team}
                            </>
                          )}
                          {season.top_scorer_name && (
                            <>
                              {season.champion_team && " · "}
                              <strong>Top Scorer:</strong> {season.top_scorer_name} ({season.top_scorer_goals}G)
                            </>
                          )}
                        </p>
                        {season.venue_name && (
                          <p className="text-xs text-white/50">
                            📍 {season.venue_name}
                            {season.venue_city && `, ${season.venue_city}`}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-white/60 italic">
                        {season.not_held_notes || "Season not held"}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-white/60 hover:text-white"
                      onClick={() => setShowAddModal(season)}
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive/60 hover:text-destructive"
                      onClick={() => deleteMutation.mutate(season.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showAddModal && (
        <AddHistoricalSeasonModal
          competition={competition}
          season={showAddModal === true ? null : showAddModal}
          onClose={() => setShowAddModal(false)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["historicalSeasons"] });
            setShowAddModal(false);
          }}
        />
      )}
    </div>
  );
}
