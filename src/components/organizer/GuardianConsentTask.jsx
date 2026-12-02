import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import GuardianConsentFields from "@/components/team/GuardianConsentFields";
import { EMPTY_GUARDIAN, consentOverview, saveAgeConsent, validateAgeConsent } from "@/lib/guardianConsent";

/** Organiser "Today" card: under-18 players with no parent/guardian consent, and a form to record one (paper form or phone call). */
export default function GuardianConsentTask({ tournamentId }) {
  const qc = useQueryClient();
  const [openId, setOpenId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { data } = useQuery({
    queryKey: ["org-consent", tournamentId],
    enabled: !!tournamentId,
    retry: false,
    refetchInterval: 300000,
    queryFn: () => consentOverview(supabase, tournamentId),
  });
  const missing = data?.missing || [];
  if (!data || (!missing.length && !data.no_date_of_birth)) return null;
  const shown = showAll ? missing : missing.slice(0, 6);
  const done = () => { setOpenId(null); qc.invalidateQueries({ queryKey: ["org-consent", tournamentId] }); };

  return (
    <section className="rounded-2xl border border-amber-500/30 bg-card p-4 md:col-span-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-amber-400" />
        <h3 className="font-bold">Under-18s without parent consent</h3>
        <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-xs font-black">{missing.length}</span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {data.under_18} of {data.players} registered players are under 18.
        {data.no_date_of_birth > 0 && ` ${data.no_date_of_birth} have no date of birth yet, so their age is unknown.`}
        {" "}Record consent from a signed form or after calling the parent. Until a parent agrees to a public profile, the player's photo stays hidden from the public player list.
      </p>
      <div className="mt-3 divide-y divide-border/60 text-sm">
        {shown.map((p) => (
          <div key={p.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <b className="min-w-0 flex-1">{p.name}</b>
              <span className="text-xs text-muted-foreground">{p.team} · age {p.age}</span>
              <button type="button" onClick={() => setOpenId(openId === p.id ? null : p.id)}
                className="inline-flex min-h-9 items-center rounded-xl border border-border px-3 text-xs font-bold text-primary hover:border-primary">
                {openId === p.id ? "Close" : "Record consent"}
              </button>
            </div>
            {openId === p.id && <RecordConsent playerId={p.id} onDone={done} />}
          </div>
        ))}
      </div>
      {missing.length > 6 && <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-bold text-primary">{showAll ? "Show fewer" : `Show all ${missing.length}`}</button>}
    </section>
  );
}

function RecordConsent({ playerId, onDone }) {
  const [value, setValue] = useState(null);
  const [method, setMethod] = useState("paper");
  const [saving, setSaving] = useState(false);
  const { data: current, isLoading, error } = useQuery({
    queryKey: ["player-age-consent", playerId],
    queryFn: async () => {
      const { data, error: e } = await supabase.rpc("skor_player_age_consent", { p_tournament_player_id: playerId });
      if (e) throw e;
      return data || {};
    },
  });
  useEffect(() => { if (current && !value) setValue({ ...EMPTY_GUARDIAN, date_of_birth: current.date_of_birth || "" }); }, [current, value]);
  if (error) return <p className="mt-2 text-xs text-red-300">Could not load this player: {error.message}</p>;
  if (isLoading || !value) return <Loader2 className="my-3 h-4 w-4 animate-spin text-primary" />;
  const save = async (e) => {
    e.preventDefault();
    try { validateAgeConsent(value); } catch (err) { toast.error(err.message); return; }
    setSaving(true);
    try { await saveAgeConsent(supabase, playerId, value, method); toast.success("Consent recorded"); onDone(); }
    catch (err) { toast.error(err.message || "Could not save"); }
    finally { setSaving(false); }
  };
  return (
    <form onSubmit={save} className="mt-3 space-y-3 rounded-xl border border-border bg-background/40 p-3">
      <GuardianConsentFields value={value} onChange={setValue} managerMode />
      <label className="block text-sm">How the parent gave consent
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3">
          <option value="paper">Signed paper form (keep it on file)</option>
          <option value="verbal_confirmed">Phone call with the parent</option>
          <option value="online">Parent filled this in themselves</option>
        </select>
      </label>
      <button type="submit" disabled={saving} className="min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{saving ? "Saving…" : "Save consent"}</button>
    </form>
  );
}
