import React, { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { origin } from "@/lib/matchday";
import { fanCheckinUrl } from "@/lib/matchdayRules";
import { supabase } from "@/lib/supabase";
import { QrImage } from "@/components/matchday/QrBits";

/** A4 poster with the fan check-in QR, for the venue entrance. */
export default function CheckinPosterPage() {
  const { matchId } = useParams();
  const [params] = useSearchParams();
  const key = params.get("k");
  const [m, setM] = useState(null);
  useEffect(() => { supabase.from("matches").select("home_team_name,away_team_name,match_date,match_time,venue,tournament_id").eq("id", matchId).maybeSingle().then(({ data }) => setM(data)); }, [matchId]);
  const url = fanCheckinUrl(origin(), matchId, key || "");
  return (
    <div className="min-h-screen bg-white px-6 py-8 text-black print:p-0">
      <style>{"@page{size:A4;margin:14mm}@media print{.no-print{display:none!important}}"}</style>
      <div className="no-print mx-auto mb-6 flex max-w-xl justify-end"><button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black px-5 text-sm font-black text-white"><Printer className="h-4 w-4" />Print</button></div>
      <div className="mx-auto flex max-w-xl flex-col items-center text-center">
        <p className="text-sm font-black tracking-[.3em] text-[#0B7A47]">SKOR AFRICA</p>
        <h1 className="mt-4 text-5xl font-black leading-tight">Check in<br />at this match</h1>
        {m && <p className="mt-4 text-2xl font-bold">{m.home_team_name} vs {m.away_team_name}</p>}
        {m && <p className="mt-1 text-base text-black/60">{[m.venue, m.match_date, m.match_time].filter(Boolean).join(" · ")}</p>}
        <div className="my-8 rounded-3xl border-8 border-black p-4"><QrImage value={url} size={340} className="!bg-white !p-0" alt="Fan check-in QR" /></div>
        <ol className="space-y-1 text-lg font-bold"><li>1. Open your phone camera</li><li>2. Scan the code</li><li>3. Vote Fan Man of the Match and join the banter</li></ol>
        <p className="mt-6 break-all text-xs text-black/50">{url}</p>
      </div>
    </div>
  );
}
