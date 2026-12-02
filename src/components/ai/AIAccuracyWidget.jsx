import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Target } from "lucide-react";

const S = {
  surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)",
  green: "#4CAF50", red: "#E53935",
};

export default function AIAccuracyWidget({ tournamentId }) {
  const { data: analyses = [] } = useQuery({
    queryKey: ["ai-accuracy", tournamentId],
    queryFn: () => skor.entities.AIAnalysis.filter(
      { tournament_id: tournamentId, analysis_type: "pre_match" }, "", 100
    ),
    staleTime: 60000,
  });

  const withResults = analyses.filter(a => a.was_correct !== null && a.was_correct !== undefined);
  const correct = withResults.filter(a => a.was_correct).length;
  const total = analyses.length;
  const accuracy = withResults.length > 0
    ? Math.round((correct / withResults.length) * 100)
    : null;

  if (total === 0) return null;

  return (
    <div style={{
      background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14,
      padding: "12px 16px", display: "flex", alignItems: "center", gap: 12
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: "50%",
        background: S.acd, border: `1px solid ${S.acb}`,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
      }}>
        <Target size={16} color={S.ac} />
      </div>
      <div style={{ flex: 1 }}>
        <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", color: S.ac, textTransform: "uppercase" }}>
          Skôr AI Accuracy
        </p>
        <p style={{ fontSize: 12, color: S.w6 }}>
          {total} prediction{total !== 1 ? "s" : ""} made
          {accuracy !== null && ` · ${correct}/${withResults.length} correct`}
        </p>
      </div>
      {accuracy !== null && (
        <div style={{ textAlign: "right" }}>
          <p style={{
            fontFamily: "Bebas Neue, sans-serif", fontSize: 28,
            color: accuracy >= 60 ? S.green : accuracy >= 40 ? S.ac : S.red,
            lineHeight: 1
          }}>
            {accuracy}%
          </p>
          <p style={{ fontSize: 10, color: S.w4 }}>win prediction</p>
        </div>
      )}
      {accuracy === null && (
        <div style={{ textAlign: "right" }}>
          <p style={{ fontSize: 11, color: S.w4 }}>Awaiting results</p>
        </div>
      )}
    </div>
  );
}
