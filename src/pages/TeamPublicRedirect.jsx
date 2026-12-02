import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router-dom";
import { skor } from "@/api/skorClient";

export default function TeamPublicRedirect() {
  const { id } = useParams();
  const { data: teams = [], isLoading } = useQuery({
    queryKey: ["team-public-redirect", id],
    queryFn: () => skor.entities.Team.filter({ id }, "", 1),
    enabled: !!id,
  });
  const team = teams[0];
  const { data: clubs = [], isLoading: isClubLoading } = useQuery({
    queryKey: ["team-club-redirect", team?.club_id],
    queryFn: () => skor.entities.Club.filter({ id: team.club_id }, "", 1),
    enabled: !!team?.club_id,
  });
  if (isLoading || isClubLoading)
    return (
      <div className="p-12 text-center text-muted-foreground">
        Opening club page...
      </div>
    );
  if (!team) return <Navigate to="/clubs" replace />;
  const club = clubs[0];
  return (
    <Navigate
      to={
        club
          ? `/club/${club.slug || club.id}?team=${encodeURIComponent(team.id)}`
          : "/clubs"
      }
      replace
    />
  );
}
