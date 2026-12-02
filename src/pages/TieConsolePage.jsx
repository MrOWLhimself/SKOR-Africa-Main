import React from "react";
import { useParams } from "react-router-dom";
import TieConsole from "@/components/ties/TieConsole";

/** /match-desk/tie/:matchId */
export default function TieConsolePage() {
  const { matchId } = useParams();
  return <TieConsole matchId={matchId} />;
}
