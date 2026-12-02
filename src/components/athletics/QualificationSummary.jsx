import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { CheckCircle2, XCircle } from "lucide-react";

export default function QualificationSummary({ rounds, eventId }) {
  const completedHeats = rounds.filter(r => !r.is_final && r.status === "completed");

  // Hook must be called unconditionally — we guard with `enabled`
  const { data: allEntries = [] } = useQuery({
    queryKey: ["qual-entries", eventId],
    queryFn: async () => {
      const all = await Promise.all(completedHeats.map(r =>
        skor.entities.AthleticsEntry.filter({ round_id: r.id }, "position", 30)
      ));
      return all.flat();
    },
    enabled: completedHeats.length > 0,
  });

  if (completedHeats.length === 0 || allEntries.length === 0) return null;

  const qualified = allEntries.filter(e => e.qualified_for_next).sort((a, b) => {
    const av = parseFloat(a.result_display) || 0;
    const bv = parseFloat(b.result_display) || 0;
    return av - bv;
  });

  const dns = allEntries.filter(e => ["DNS", "DNF", "DQ"].includes(e.special_code));

  return (
    <div className="mt-6 bg-card border border-border/50 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-border/30">
        <h3 className="font-heading text-lg">Qualification Summary</h3>
      </div>
      <div className="p-4 space-y-1">
        {qualified.length > 0 && (
          <>
            <p className="text-xs font-bold text-green-400 uppercase mb-2">✅ Qualified for next round</p>
            {qualified.map((e, idx) => (
              <div key={e.id} className="flex items-center justify-between p-2 hover:bg-secondary/30 rounded-lg">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground w-5">{idx + 1}.</span>
                  <CheckCircle2 className="w-3 h-3 text-green-400" />
                  <span>{e.athlete_name || `Bib ${e.bib_number}`}</span>
                </div>
                <span className="font-mono text-sm">{e.result_display}</span>
              </div>
            ))}
          </>
        )}
        {dns.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold text-muted-foreground uppercase mb-2">⚠️ Did not finish / disqualified</p>
            {dns.map(e => (
              <div key={e.id} className="flex items-center justify-between p-2 text-muted-foreground">
                <div className="flex items-center gap-2 text-sm">
                  <XCircle className="w-3 h-3 text-red-400" />
                  <span>{e.athlete_name || `Bib ${e.bib_number}`}</span>
                </div>
                <span className="text-xs font-mono">{e.special_code}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}