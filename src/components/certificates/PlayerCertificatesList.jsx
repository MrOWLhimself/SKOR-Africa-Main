import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Award, BadgeCheck } from "lucide-react";
import { KIND_LABEL, playerCertificates } from "@/lib/certificates";

/** Verified certificates on a player's public page. Renders nothing when there are none. */
export default function PlayerCertificatesList({ playerRef }) {
  const { data: rows = [] } = useQuery({ queryKey: ["player-certs", playerRef], queryFn: () => playerCertificates(playerRef), enabled: !!playerRef, staleTime: 300000 });
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0D1310] p-4">
      <h2 className="flex items-center gap-2 text-sm font-black"><Award className="h-4 w-4 text-[#BFFE00]" />Certificates</h2>
      <div className="mt-2 divide-y divide-white/5">{rows.map((c) => (
        <Link key={c.code} to={`/certificate/${c.code}`} className="flex items-center gap-3 py-2 text-sm hover:text-[#BFFE00]">
          <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="min-w-0 flex-1"><span className="block truncate font-bold">{String(c.honour || KIND_LABEL[c.kind]).split(" — ")[0]}</span><span className="block truncate text-xs text-white/50">{c.competition}{c.season ? ` · ${c.season}` : ""}{c.team ? ` · ${c.team}` : ""}</span></span>
          <span className="font-mono text-[10px] text-white/40">{c.code}</span>
        </Link>))}</div>
    </section>
  );
}
