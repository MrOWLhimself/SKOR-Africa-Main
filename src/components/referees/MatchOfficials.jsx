import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { publicCrew, roleLabel } from "@/lib/refereeService";

/** Match officials on the public match page: the confirmed crew, or the referee name when no crew is recorded. */
export default function MatchOfficials({ matchId, refereeName }) {
  const { data: crew = [] } = useQuery({ queryKey: ["public-crew", matchId], enabled: !!matchId, staleTime: 120000, queryFn: () => publicCrew(matchId).catch(() => []) });
  const list = crew.length ? crew : refereeName ? [{ role: "referee", name: refereeName }] : [];
  if (!list.length) return null;
  return (
    <div className="rounded-2xl px-4 py-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
      <p className="mb-2 text-xs font-bold tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>MATCH OFFICIALS</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.map((c, i) => (
          <li key={`${c.role}-${i}`} className="flex items-center gap-3">
            <span className="text-lg" aria-hidden>{["referee", "centre_referee"].includes(c.role) ? "🟡" : c.role?.startsWith("assistant") ? "🚩" : "🧑‍⚖️"}</span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase" style={{ color: "rgba(255,255,255,0.4)" }}>{roleLabel(c.role)}</p>
              {c.referee_profile_id ? <Link to={`/referee/${c.referee_profile_id}`} className="block truncate text-sm font-semibold text-white hover:text-[#BFFE00]">{c.name}</Link> : <p className="truncate text-sm font-semibold text-white">{c.name}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
