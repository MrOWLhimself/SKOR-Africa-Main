import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";
import { Zap, ChevronDown, ChevronUp, RefreshCw, Star } from "lucide-react";

const S = {
  bg: "#0D1117",
  surf: "#161B22",
  surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)",
  ac: "#BFFE00",
  acd: "rgba(191,254,0,0.08)",
  acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)",
  w4: "rgba(255,255,255,0.4)",
  w3: "rgba(255,255,255,0.3)",
  gold: "#FFD700",
  red: "#E53935",
};

// Format the AI content — split on newlines, render as paragraphs
function AIContent({ content, expanded }) {
  const lines = content.split("\n").filter(l => l.trim());
  const displayLines = expanded ? lines : lines.slice(0, 6);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {displayLines.map((line, i) => {
        // Detect section headings (ALL CAPS or ends with colon)
        const isHeading = /^[A-Z\s]{4,}:/.test(line) || /^[A-Z ]{5,}$/.test(line.trim());
        return (
          <p key={i} style={{
            fontSize: isHeading ? 11 : 14,
            fontWeight: isHeading ? 800 : 400,
            letterSpacing: isHeading ? "0.1em" : 0,
            textTransform: isHeading ? "uppercase" : "none",
            color: isHeading ? S.ac : S.w6,
            lineHeight: 1.6,
            marginTop: isHeading ? 8 : 0,
          }}>
            {line}
          </p>
        );
      })}
    </div>
  );
}

// Confidence badge
function ConfidenceBadge({ pct }) {
  if (!pct) return null;
  const color = pct >= 70 ? "#4CAF50" : pct >= 50 ? S.gold : S.red;
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      background: `${color}18`, border: `1px solid ${color}40`,
      borderRadius: 999, padding: "3px 10px"
    }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
      <span style={{ fontSize: 11, fontWeight: 800, color, letterSpacing: "0.06em" }}>{pct}% confidence</span>
    </div>
  );
}

// Accuracy badge for verified predictions
function AccuracyBadge({ wasCorrect }) {
  if (wasCorrect === null || wasCorrect === undefined) return null;
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      background: wasCorrect ? "rgba(76,175,80,0.12)" : "rgba(229,57,53,0.12)",
      border: `1px solid ${wasCorrect ? "rgba(76,175,80,0.3)" : "rgba(229,57,53,0.3)"}`,
      borderRadius: 999, padding: "3px 10px"
    }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: wasCorrect ? "#4CAF50" : S.red }}>
        {wasCorrect ? "✓ Correct" : "✗ Wrong"}
      </span>
    </div>
  );
}

// Score prediction display
function ScorePrediction({ home, away, homeTeam, awayTeam }) {
  if (home === null || home === undefined || away === null || away === undefined) return null;
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center", gap: 12,
      background: S.surf2, borderRadius: 12, padding: "10px 16px", marginBottom: 12
    }}>
      <span style={{ fontSize: 12, color: S.w4, flex: 1, textAlign: "right" }}>{homeTeam}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: "#fff" }}>{home}</span>
        <span style={{ fontSize: 16, color: S.w3 }}>–</span>
        <span style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: "#fff" }}>{away}</span>
      </div>
      <span style={{ fontSize: 12, color: S.w4, flex: 1 }}>{awayTeam}</span>
    </div>
  );
}

// Main card component
export default function AIAnalysisCard({
  matchId,
  tournamentId,
  playerId,
  analysisType = "pre_match",
  homeTeam,
  awayTeam,
  isOrganizer = false,
  compact = false,
}) {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState(!compact);
  const [generating, setGenerating] = useState(false);

  // Fetch existing analysis
  const filterObj = matchId
    ? { match_id: matchId, analysis_type: analysisType }
    : playerId
    ? { player_id: playerId, analysis_type: "player_report" }
    : { tournament_id: tournamentId, analysis_type: analysisType };

  const { data: analyses = [], isLoading } = useQuery({
    queryKey: ["ai-analysis", matchId || tournamentId || playerId, analysisType],
    queryFn: () => skor.entities.AIAnalysis.filter(filterObj, "-generated_at", 1),
    staleTime: 60000,
  });

  const analysis = analyses[0] || null;

  const generate = async () => {
    setGenerating(true);
    try {
      let functionName, payload;

      if (matchId) {
        functionName = "generateMatchAnalysis";
        payload = { matchId, tournamentId, analysisType };
      } else if (playerId) {
        functionName = "generateAIReport";
        payload = { playerId };
      } else if (analysisType === "tournament_overview") {
        functionName = "generateTournamentOverview";
        payload = { tournamentId };
      } else if (analysisType === "knockout_prediction") {
        functionName = "generateKnockoutPrediction";
        payload = { tournamentId };
      } else {
        toast.error("Unknown analysis type");
        return;
      }

      await skor.functions.invoke(functionName, payload);
      qc.invalidateQueries({ queryKey: ["ai-analysis", matchId || tournamentId || playerId, analysisType] });
      toast.success("AI analysis generated!");
      setExpanded(true);
    } catch (err) {
      toast.error("AI generation failed. Check API key in settings.");
    } finally {
      setGenerating(false);
    }
  };

  // Type labels and icons
  const typeConfig = {
    pre_match: { label: "AI PREVIEW", icon: "⚡", color: S.ac },
    post_match: { label: "AI ANALYSIS", icon: "📊", color: "#4488FF" },
    tournament_overview: { label: "AI OVERVIEW", icon: "🏆", color: S.gold },
    player_report: { label: "AI SCOUT REPORT", icon: "👤", color: "#9C27B0" },
    knockout_prediction: { label: "AI PREDICTIONS", icon: "🎯", color: S.red },
  };
  const cfg = typeConfig[analysisType] || typeConfig.pre_match;

  const timeSince = (dt) => {
    if (!dt) return "";
    const m = Math.floor((Date.now() - new Date(dt)) / 60000);
    if (m < 60) return `${m}m ago`;
    if (m < 1440) return `${Math.floor(m / 60)}h ago`;
    return `${Math.floor(m / 1440)}d ago`;
  };

  if (isLoading) {
    return (
      <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: S.ac, animation: "pulse 1.4s ease infinite" }} />
          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", color: S.ac }}>SKÔR AI</span>
        </div>
        <div style={{ height: 12, background: S.surf2, borderRadius: 6, marginBottom: 8, width: "70%" }} />
        <div style={{ height: 12, background: S.surf2, borderRadius: 6, marginBottom: 8, width: "90%" }} />
        <div style={{ height: 12, background: S.surf2, borderRadius: 6, width: "60%" }} />
      </div>
    );
  }

  if (!analysis) {
    // Empty state — show generate button
    return (
      <div style={{ background: S.acd, border: `1px dashed ${S.acb}`, borderRadius: 16, padding: 20, textAlign: "center" }}>
        <p style={{ fontSize: 24, marginBottom: 8 }}>{cfg.icon}</p>
        <p style={{ fontSize: 13, fontWeight: 700, color: S.ac, marginBottom: 4 }}>
          {cfg.label}
        </p>
        <p style={{ fontSize: 12, color: S.w4, marginBottom: 16 }}>
          {analysisType === "pre_match"
            ? "Get an AI-powered match prediction before kickoff"
            : analysisType === "post_match"
            ? "Generate a full AI match report and player ratings"
            : analysisType === "tournament_overview"
            ? "Get an AI analysis of the tournament so far"
            : analysisType === "player_report"
            ? "Generate an AI scout report on this player"
            : "Get AI predictions for the knockout stage"}
        </p>
        {(isOrganizer || analysisType === "player_report") && (
          <button onClick={generate} disabled={generating} style={{
            background: S.ac, color: "#0D1117", border: "none", borderRadius: 10,
            padding: "10px 20px", fontSize: 13, fontWeight: 700, cursor: generating ? "not-allowed" : "pointer",
            display: "inline-flex", alignItems: "center", gap: 6, opacity: generating ? 0.7 : 1,
          }}>
            <Zap size={14} />
            {generating ? "Generating..." : "Generate AI Analysis"}
          </button>
        )}
        {!isOrganizer && analysisType !== "player_report" && (
          <p style={{ fontSize: 11, color: S.w3 }}>The organiser will generate the AI analysis</p>
        )}
      </div>
    );
  }

  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden" }}>
      {/* Header */}
      <div style={{
        padding: "12px 16px",
        background: `linear-gradient(135deg, ${cfg.color}12 0%, transparent 100%)`,
        borderBottom: `1px solid ${S.bdr}`,
        display: "flex", alignItems: "center", justifyContent: "space-between"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 16 }}>{cfg.icon}</span>
          <div>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", color: cfg.color }}>
              SKÔR AI · {cfg.label}
            </p>
            {analysis.sponsor_name && (
              <p style={{ fontSize: 9, color: S.w3, letterSpacing: "0.06em" }}>
                Presented by {analysis.sponsor_name}
              </p>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, color: S.w3 }}>{timeSince(analysis.generated_at)}</span>
          {isOrganizer && (
            <button onClick={generate} disabled={generating} title="Regenerate" style={{
              background: "none", border: "none", cursor: "pointer", padding: 4,
              color: S.w4, opacity: generating ? 0.5 : 1
            }}>
              <RefreshCw size={13} style={{ animation: generating ? "spin 1s linear infinite" : "none" }} />
            </button>
          )}
        </div>
      </div>

      {/* Prediction badges */}
      {(analysis.confidence_pct || analysis.was_correct !== undefined || analysis.was_correct !== null) && (
        <div style={{ padding: "10px 16px", display: "flex", gap: 6, flexWrap: "wrap", borderBottom: `1px solid ${S.bdr}` }}>
          <ConfidenceBadge pct={analysis.confidence_pct} />
          <AccuracyBadge wasCorrect={analysis.was_correct} />
          {analysis.predicted_winner && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, background: S.surf2, borderRadius: 999, padding: "3px 10px" }}>
              <Star size={10} color={S.gold} />
              <span style={{ fontSize: 11, fontWeight: 700, color: "#fff" }}>{analysis.predicted_winner} to win</span>
            </div>
          )}
        </div>
      )}

      {/* Score prediction */}
      {analysisType === "pre_match" && analysis.prediction_home !== null && (
        <div style={{ padding: "10px 16px", borderBottom: `1px solid ${S.bdr}` }}>
          <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: S.w3, marginBottom: 6, textTransform: "uppercase" }}>
            Predicted Score
          </p>
          <ScorePrediction
            home={analysis.prediction_home}
            away={analysis.prediction_away}
            homeTeam={homeTeam || analysis.home_team_name}
            awayTeam={awayTeam || analysis.away_team_name}
          />
        </div>
      )}

      {/* Content */}
      <div style={{ padding: "14px 16px" }}>
        <AIContent content={analysis.content} expanded={expanded} />
      </div>

      {/* Expand / collapse */}
      {analysis.content.split("\n").filter(l => l.trim()).length > 6 && (
        <button onClick={() => setExpanded(e => !e)} style={{
          width: "100%", background: S.surf2, border: "none", borderTop: `1px solid ${S.bdr}`,
          padding: "10px", cursor: "pointer", display: "flex", alignItems: "center",
          justifyContent: "center", gap: 4, color: S.w4, fontSize: 12, fontWeight: 600
        }}>
          {expanded ? <><ChevronUp size={14} /> Show less</> : <><ChevronDown size={14} /> Read full analysis</>}
        </button>
      )}
    </div>
  );
}
