import React, { useState } from "react";
import { SectionHeader, SettingsCard, SettingsRow, BottomSheet } from "./SettingsSection";
import { Code, Globe, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export default function SettingsAdvanced({ tournamentId, tournament }) {
  const [activeSheet, setActiveSheet] = useState(null);
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);

  const embedCode = `<iframe src="${window.location.origin}/tournament?id=${tournamentId}&embed=1" width="100%" height="600" frameborder="0"></iframe>`;
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tournament-public-api?tournament=${encodeURIComponent(tournamentId)}`;

  const handleDelete = async () => {
    if (confirmName !== tournament?.name) return;
    setDeleting(true);
    try {
      const { skor } = await import("@/api/skorClient");
      const result = await skor.functions.invoke("deleteTournamentCascade", { tournament_id: tournamentId });
      if (result?.data?.success === false) throw new Error(result.data.error || "Delete failed");
      toast.success("Tournament deleted");
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error(error?.message || "Could not delete tournament");
      setDeleting(false);
    }
  };

  return (
    <div>
      <SectionHeader label="Advanced Options" />
      <SettingsCard>
        <SettingsRow
          icon={Code}
          label="HTML Embedding"
          subtitle="Embed bracket and standings on external sites"
          action={
            <button onClick={() => setActiveSheet("embed")}
              className="text-xs font-semibold text-primary border border-primary/40 rounded-full px-3 py-1 hover:bg-primary/10 transition-colors">
              Share
            </button>
          }
        />
        <SettingsRow
          icon={Globe}
          label="API JSON"
          subtitle="Public JSON endpoint for fixtures, standings and results"
          action={
            <button onClick={() => setActiveSheet("api")}
              className="text-xs font-semibold text-primary border border-primary/40 rounded-full px-3 py-1 hover:bg-primary/10 transition-colors">
              Show
            </button>
          }
        />
      </SettingsCard>

      {/* Danger Zone */}
      <div className="mt-6">
        <SectionHeader label="Danger Zone" />
        <button
          onClick={() => setActiveSheet("delete")}
          className="w-full flex items-center justify-center gap-2 bg-destructive/10 border border-destructive/40 text-destructive rounded-2xl py-4 font-semibold hover:bg-destructive/20 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          Remove Tournament
        </button>
      </div>

      {/* Embed Sheet */}
      <BottomSheet open={activeSheet === "embed"} onClose={() => setActiveSheet(null)} title="HTML Embedding">
        <p className="text-xs text-muted-foreground mb-3">Copy this code to embed on your website:</p>
        <div className="bg-secondary rounded-xl p-3 mb-3">
          <code className="text-xs text-primary break-all">{embedCode}</code>
        </div>
        <Button className="w-full bg-primary text-primary-foreground" onClick={() => { navigator.clipboard.writeText(embedCode); toast.success("Embed code copied!"); }}>
          Copy Embed Code
        </Button>
      </BottomSheet>

      {/* API Sheet */}
      <BottomSheet open={activeSheet === "api"} onClose={() => setActiveSheet(null)} title="API JSON">
        <p className="text-xs text-muted-foreground mb-3">Public API endpoint for this tournament:</p>
        <div className="bg-secondary rounded-xl p-3 mb-3">
          <code className="text-xs text-primary break-all">{apiUrl}</code>
        </div>
        <Button className="w-full bg-primary text-primary-foreground" onClick={() => { navigator.clipboard.writeText(apiUrl); toast.success("API URL copied!"); }}>
          Copy API URL
        </Button>
      </BottomSheet>

      {/* Delete Confirmation Sheet */}
      <BottomSheet open={activeSheet === "delete"} onClose={() => { setActiveSheet(null); setConfirmName(""); }} title="Remove Tournament">
        <div className="space-y-4">
          <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4">
            <p className="text-sm text-destructive font-semibold mb-1">⚠️ This cannot be undone</p>
            <p className="text-xs text-muted-foreground">This will permanently delete all teams, players, fixtures and match data.</p>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Type the tournament name to confirm:</label>
            <p className="text-xs font-bold text-foreground mb-1 mt-1">"{tournament?.name}"</p>
            <Input
              value={confirmName}
              onChange={e => setConfirmName(e.target.value)}
              placeholder="Type tournament name..."
              className="bg-secondary border-border"
            />
          </div>
          <Button
            disabled={confirmName !== tournament?.name || deleting}
            onClick={handleDelete}
            className="w-full bg-destructive text-white disabled:opacity-40"
          >
            {deleting ? "Deleting..." : "Delete Tournament Forever"}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}