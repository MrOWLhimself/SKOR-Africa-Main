import React from "react";
import { useParams } from "react-router-dom";
import SetSportStatDesk from "@/components/setsport/SetSportStatDesk";

/** Organiser / match official entry to the set and racket sport console: /match-desk/sport/:matchId */
export default function SetSportStatDeskPage() {
  const { matchId } = useParams();
  return <SetSportStatDesk matchId={matchId} backTo={`/matches/${encodeURIComponent(matchId)}`} />;
}
