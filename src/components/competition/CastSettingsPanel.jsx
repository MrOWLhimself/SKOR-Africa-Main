import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Lock, Radio, Save, Tv } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const LIME = "#BFFE00";
const POSITIONS = [["top-left", "Top left"], ["top-center", "Top centre"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-center", "Bottom centre"], ["bottom-right", "Bottom right"]];
const DEFAULTS = { scorebug_position: "top-left", accent_color: LIME, show_watermark: true, sponsor_rotation_seconds: 20, logo_url: "" };

async function entitled(tournamentId, key) {
  const { data, error } = await supabase.rpc("has_commercial_entitlement", { p_owner_type: "competition", p_owner_id: String(tournamentId), p_feature_key: key });
  return !error && data === true;
}

function PositionPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Scorebug position">
      {POSITIONS.map(([id, label]) => {
        const [v, h] = id.split("-");
        const on = value === id;
        return (
          <button key={id} type="button" role="radio" aria-checked={on} onClick={() => onChange(id)}
            className={`grid min-h-[64px] gap-1 rounded-xl border p-2 text-[11px] font-bold ${on ? "border-transparent ring-2 ring-[#9fd400]" : "border-border"}`}>
            <span className="relative block h-8 rounded bg-neutral-800">
              <i className="absolute h-2 w-6 rounded-sm" style={{ background: LIME, [v]: 4, ...(h === "center" ? { left: "50%", transform: "translateX(-50%)" } : { [h]: 4 }) }} />
            </span>
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Organiser settings for the Skor Cast overlay: layout, colour, logo, watermark,
// sponsor rotation, and the watch link for each upcoming or live match.
export default function CastSettingsPanel({ tournamentId, onOpenSponsors }) {
  const [form, setForm] = useState(null);
  const [plan, setPlan] = useState({ branding: false, sponsors: false });
  const [sponsorCount, setSponsorCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [matches, setMatches] = useState([]);
  const [streams, setStreams] = useState({});
  const [drafts, setDrafts] = useState({});
  const [busyMatch, setBusyMatch] = useState("");

  useEffect(() => {
    if (!tournamentId) return undefined;
    let off = false;
    (async () => {
      const since = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const [settings, branding, sponsorPlan, sponsors, list] = await Promise.all([
        supabase.from("overlay_settings").select("*").eq("tournament_id", tournamentId).maybeSingle(),
        entitled(tournamentId, "competition.custom_branding"),
        entitled(tournamentId, "competition.sponsor_placement"),
        supabase.from("tournament_sponsors").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId).not("logo_url", "is", null),
        supabase.from("matches").select("id,home_team_name,away_team_name,match_date,match_time,status")
          .eq("tournament_id", tournamentId).in("status", ["Scheduled", "Live", "Half Time", "In Progress"]).gte("match_date", since)
          .order("match_date").order("match_time", { nullsFirst: false }).limit(25),
      ]);
      if (off) return;
      setForm({ ...DEFAULTS, ...(settings.data || {}), logo_url: settings.data?.logo_url || "", accent_color: settings.data?.accent_color || LIME });
      setPlan({ branding, sponsors: sponsorPlan });
      setSponsorCount(sponsors.count || 0);
      const rows = list.data || [];
      setMatches(rows);
      if (rows.length) {
        const { data } = await supabase.from("match_streams").select("match_id,watch_url,is_live").in("match_id", rows.map((r) => r.id));
        if (off) return;
        const map = Object.fromEntries((data || []).map((r) => [r.match_id, r]));
        setStreams(map);
        setDrafts(Object.fromEntries(rows.map((r) => [r.id, map[r.id]?.watch_url || ""])));
      }
    })().catch(() => { if (!off) setForm({ ...DEFAULTS }); });
    return () => { off = true; };
  }, [tournamentId]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const accentOk = /^#[0-9a-f]{6}$/i.test(form?.accent_color || "");
  const logoOk = !form?.logo_url || /^https:\/\//i.test(form.logo_url);

  const save = async () => {
    if (!accentOk) { toast.error("Colour must look like #BFFE00."); return; }
    if (!logoOk) { toast.error("The logo link must start with https://"); return; }
    setSaving(true);
    const row = {
      tournament_id: tournamentId,
      scorebug_position: form.scorebug_position,
      accent_color: form.accent_color.toUpperCase(),
      sponsor_rotation_seconds: Math.min(120, Math.max(5, Number(form.sponsor_rotation_seconds) || 20)),
      // Without the branding plan the overlay keeps the watermark whatever is saved here.
      show_watermark: plan.branding ? !!form.show_watermark : true,
      logo_url: plan.branding ? form.logo_url.trim() || null : null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("overlay_settings").upsert(row, { onConflict: "tournament_id" });
    setSaving(false);
    if (error) toast.error(error.message); else toast.success("Overlay settings saved. Open overlays update on their next refresh.");
  };

  const saveStream = async (matchId, live) => {
    setBusyMatch(matchId);
    const { data, error } = await supabase.rpc("cast_set_stream", { p_match_id: matchId, p_watch_url: drafts[matchId] || "", p_is_live: live });
    setBusyMatch("");
    if (error) { toast.error(error.message); return; }
    setStreams((s) => ({ ...s, [matchId]: { match_id: matchId, watch_url: data?.watch_url, is_live: data?.is_live } }));
    toast.success(live ? "Match page now shows LIVE with this stream." : "Watch link saved.");
  };

  const sponsorNote = useMemo(() => {
    if (plan.sponsors) return `All ${sponsorCount} sponsor logo${sponsorCount === 1 ? "" : "s"} rotate on the overlay.`;
    return sponsorCount > 2 ? `The free plan shows 2 of your ${sponsorCount} sponsor logos. Sponsor placement shows them all.` : "The free plan shows up to 2 sponsor logos.";
  }, [plan.sponsors, sponsorCount]);

  if (!tournamentId) return <p className="text-sm text-muted-foreground">Pick a tournament or season first.</p>;
  if (!form) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading Skor Cast settings…</p>;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Tv className="h-5 w-5" /><h2 className="text-lg font-black">Skor Cast overlay</h2>
          <Link to="/help/skor-cast" target="_blank" className="ml-auto text-xs font-semibold underline">How it works</Link>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">A live scorebug for your streams in OBS. Each match gets its own private overlay link on the match desk, under Cast. The design follows the sport: football or basketball.</p>

        <h3 className="mt-4 text-xs font-black uppercase tracking-wider text-muted-foreground">Scorebug position</h3>
        <div className="mt-2"><PositionPicker value={form.scorebug_position} onChange={(v) => set("scorebug_position", v)} /></div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Accent colour
            <span className="flex items-center gap-2">
              <input type="color" value={accentOk ? form.accent_color : LIME} onChange={(e) => set("accent_color", e.target.value)} className="h-11 w-14 rounded-lg border border-border bg-background" aria-label="Pick accent colour" />
              <input value={form.accent_color} onChange={(e) => set("accent_color", e.target.value)} maxLength={7} className={`min-h-11 flex-1 rounded-lg border bg-background px-3 font-mono text-sm ${accentOk ? "border-border" : "border-red-500"}`} />
            </span>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Sponsor logo changes every
            <span className="flex items-center gap-2"><input type="number" min={5} max={120} value={form.sponsor_rotation_seconds} onChange={(e) => set("sponsor_rotation_seconds", e.target.value)} className="min-h-11 w-24 rounded-lg border border-border bg-background px-3 text-sm" />seconds</span>
          </label>
        </div>

        <div className={`mt-4 rounded-xl border p-3 ${plan.branding ? "border-border" : "border-dashed border-border bg-muted/40"}`}>
          <div className="flex items-center gap-2 text-sm font-bold">{!plan.branding && <Lock className="h-4 w-4" />}Your branding</div>
          {!plan.branding && <p className="mt-1 text-xs text-muted-foreground">Adding your own logo and removing the “Powered by SKOR” mark comes with the custom branding plan. Everything else here is free.</p>}
          <label className="mt-2 grid gap-1 text-sm font-semibold">Your logo (https link to a PNG with a transparent background)
            <input type="url" inputMode="url" disabled={!plan.branding} value={form.logo_url} onChange={(e) => set("logo_url", e.target.value)} placeholder="https://…/logo.png" className={`min-h-11 rounded-lg border bg-background px-3 text-sm disabled:opacity-50 ${logoOk ? "border-border" : "border-red-500"}`} />
          </label>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" disabled={!plan.branding} checked={plan.branding ? !!form.show_watermark : true} onChange={(e) => set("show_watermark", e.target.checked)} className="h-5 w-5" />
            Show “Powered by SKOR”
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{sponsorNote}</span>
          {onOpenSponsors && <button type="button" onClick={onOpenSponsors} className="font-semibold underline">Manage sponsors</button>}
        </div>

        <button type="button" onClick={save} disabled={saving} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-black text-black disabled:opacity-50" style={{ background: LIME }}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save overlay settings
        </button>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-lg font-black"><Radio className="h-5 w-5" />Watch links</h2>
        <p className="mt-1 text-sm text-muted-foreground">Add the YouTube, Facebook or other stream link for a match. With LIVE on, the match page shows a Watch live button and the Telegram channel adds it to kick-off and goal posts.</p>
        {!matches.length && <p className="mt-3 text-sm text-muted-foreground">No upcoming or live matches in this tournament.</p>}
        <ul className="mt-3 divide-y divide-border">
          {matches.map((m) => {
            const st = streams[m.id];
            return (
              <li key={m.id} className="grid gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b className="min-w-0 truncate">{m.home_team_name} v {m.away_team_name}</b>
                  {st?.is_live && <span className="rounded bg-red-600 px-1.5 text-[10px] font-black text-white">LIVE</span>}
                  <span className="ml-auto text-xs text-muted-foreground">{[m.match_date, m.match_time?.slice(0, 5)].filter(Boolean).join(" · ")}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input type="url" inputMode="url" value={drafts[m.id] || ""} onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))} placeholder="https://youtube.com/live/…" aria-label={`Watch link for ${m.home_team_name} v ${m.away_team_name}`} className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
                  <button type="button" disabled={busyMatch === m.id} onClick={() => saveStream(m.id, !!st?.is_live)} className="min-h-11 rounded-lg border border-border px-3 text-sm font-bold disabled:opacity-50">Save</button>
                  <button type="button" disabled={busyMatch === m.id || (!st?.is_live && !(drafts[m.id] || "").trim())} onClick={() => saveStream(m.id, !st?.is_live)} className={`min-h-11 rounded-lg px-3 text-sm font-black disabled:opacity-50 ${st?.is_live ? "border border-red-500 text-red-600" : "bg-red-600 text-white"}`}>{st?.is_live ? "Stop LIVE" : "Go LIVE"}</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
