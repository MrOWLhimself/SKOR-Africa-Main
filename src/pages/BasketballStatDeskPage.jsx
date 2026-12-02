import React from "react";
import { useParams } from "react-router-dom";
import BasketballStatDesk from "@/components/basketball/BasketballStatDesk";

/** Organiser / match official entry to the advanced basketball console: /match-desk/basketball/:matchId */
export default function BasketballStatDeskPage() {
  const { matchId } = useParams();
  return <BasketballStatDesk matchId={matchId} backTo={`/basketball/game?id=${encodeURIComponent(matchId)}`} />;
}
