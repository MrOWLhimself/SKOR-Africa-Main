import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, Clock, Loader2, LogIn, ShieldAlert, ShieldCheck, Trophy } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useAuth } from "@/lib/AuthContext";
import { gateScan, passScan } from "@/lib/matchday";

const TONE = {
  ok: { box: "border-[#BFFE00]/60 bg-[#BFFE00]/10", head: "bg-[#BFFE00] text-black", Icon: BadgeCheck, label: "Allow entry" },
  warn: { box: "border-amber-300/60 bg-amber-300/10", head: "bg-amber-300 text-black", Icon: AlertTriangle, label: "Allow entry · check notes" },
  deny: { box: "border-red-400/60 bg-red-500/10", head: "bg-red-500 text-white", Icon: ShieldAlert, label: "Do not allow entry" },
};
const hexOk = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
const textOn = (hex) => { const n = parseInt(hex.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? "#071008" : "#FFFFFF"; };
const n = (v) => Number(v || 0);
/** The competition colour, lightened when it is too dark to read as text on the dark page. */
const readable = (hex) => { const v = parseInt(hex.slice(1), 16); const r = v >> 16, g = (v >> 8) & 255, b = v & 255; if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.45) return hex; const up = (x) => Math.round(x + (255 - x) * 0.5); return `rgb(${up(r)},${up(g)},${up(b)})`; };

/**
 * What the QR on a player pass / competition card opens (any phone camera can scan it).
 * Gate officials for a match of the player's team today see the eligibility check and can check the player in here.
 * Everyone else sees the player's card and their performance in the competition.
 */
export default function PlayerPassPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["pass-scan", code, user?.id || "anon"], queryFn: () => passScan(code), enabled: !!code, staleTime: 15000 });
  const p = data?.player;
  usePageMeta({ title: p ? `${p.name} · ${p.competition} | SKOR Africa` : "Player pass | SKOR Africa", description: "Verify a SKOR Africa player pass and see the player's competition record." });

  if (isLoading) return <Shell><Loader2 className="mx-auto h-6 w-6 animate-spin text-[#BFFE00]" /></Shell>;
  if (error || !data?.found || !p) return <Shell><div className="text-center"><ShieldAlert className="mx-auto h-12 w-12 text-red-400" /><h1 className="mt-3 text-2xl font-black">Pass not recognised</h1><p className="mt-2 text-sm text-white/60">{error?.message || "This code does not belong to any SKOR player pass. Do not accept it."}</p></div></Shell>;

  const accent = hexOk(p.brand?.color) ? p.brand.color : "#BFFE00";
  const s = data.stats || {};
  const isGk = /gk|goal/i.test(p.position || "");
  const tiles = [["Apps", n(s.apps)], ["Goals", n(s.goals)], ["Assists", n(s.assists)], isGk ? ["Clean sheets", n(s.clean_sheets)] : ["MOTM", n(s.motm)], ["Rating", s.rating != null ? Number(s.rating).toFixed(1) : "–"], ["Yellow · red", `${n(s.yellow)} · ${n(s.red)}`]];
  const refresh = () => qc.invalidateQueries({ queryKey: ["pass-scan", code] });

  return (
    <Shell>
      {/* Player card in the competition's colours */}
      <section className="overflow-hidden rounded-3xl border bg-[#0D1310]" style={{ borderColor: `${accent}80` }}>
        <div className="relative p-5" style={{ background: `radial-gradient(circle at 80% 0%, ${accent}40, transparent 60%), linear-gradient(160deg, #13241A, #0A140E)` }}>
          <div className="flex items-center gap-2.5">
            {p.competition_logo ? <img src={p.competition_logo} alt="" className="h-10 w-10 rounded-xl bg-white object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-xl text-black" style={{ background: accent }}><Trophy className="h-5 w-5" /></span>}
            <div className="min-w-0 text-left"><p className="text-[10px] font-black uppercase tracking-[.18em]" style={{ color: readable(accent) }}>Official player card</p><p className="truncate text-sm font-black">{p.competition}</p></div>
          </div>
          <div className="mt-4 flex items-end gap-4">
            {p.photo_url ? <img src={p.photo_url} alt={`Photo of ${p.name}`} className="h-36 w-28 shrink-0 rounded-2xl object-cover" /> : <div className="grid h-36 w-28 shrink-0 place-items-center rounded-2xl bg-white/10 text-4xl font-black text-white/50">{p.jersey ?? String(p.name || "?")[0]}</div>}
            <div className="min-w-0 pb-1 text-left">
              <span className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-black" style={data.registered ? { background: accent, color: textOn(accent) } : { background: "#FCD34D", color: "#071008" }}>{data.registered ? <><BadgeCheck className="h-3.5 w-3.5" />REGISTERED</> : <><Clock className="h-3.5 w-3.5" />PENDING APPROVAL</>}</span>
              <h1 className="mt-2 text-2xl font-black leading-tight">{p.name}</h1>
              <p className="text-sm text-white/70">{[p.jersey != null && `#${p.jersey}`, p.position].filter(Boolean).join(" · ")}</p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm font-bold">{p.team_logo && <img src={p.team_logo} alt="" className="h-5 w-5 rounded object-cover" />}{p.team}</p>
            </div>
          </div>
          {!p.photo_url && data.official && <p className="mt-2 text-left text-xs text-amber-200">No photo on file. Check another ID.</p>}
        </div>
      </section>

      {/* Gate officials: check in from here */}
      {data.official && <GatePanel data={data} code={code} onDone={refresh} />}

      {/* Everyone: performance in this competition */}
      <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 text-left">
        <h2 className="text-sm font-black">In {p.competition}</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {tiles.map(([l, v]) => <div key={l} className="rounded-2xl bg-white/[.04] p-2.5 text-center"><p className="font-heading text-2xl leading-none">{v}</p><p className="mt-1 text-[9px] font-black uppercase tracking-[.12em] text-white/50">{l}</p></div>)}
        </div>
        {(data.recent || []).length > 0 ? (
          <div className="mt-3 divide-y divide-white/[.06]">
            {data.recent.map((r) => {
              const res = r.gf > r.ga ? ["W", "#22C55E"] : r.gf < r.ga ? ["L", "#EF4444"] : ["D", "#A3A3A3"];
              return (
                <Link key={r.match_id} to={`/matches/${encodeURIComponent(r.match_id)}?view=result`} className="flex items-center gap-2.5 py-2.5 text-sm">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-black text-black" style={{ background: res[1] }}>{res[0]}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold">vs {r.opponent}</span><span className="text-[11px] text-white/45">{r.date} · {r.gf}-{r.ga}</span></span>
                  <span className="shrink-0 text-xs font-black">{n(r.g) ? `${r.g}⚽ ` : ""}{n(r.a) ? `${r.a}🅰️ ` : ""}{r.motm ? "⭐" : ""}{r.rating != null ? <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5">{Number(r.rating).toFixed(1)}</span> : null}</span>
                </Link>
              );
            })}
          </div>
        ) : <p className="mt-3 text-sm text-white/50">No completed matches in this competition yet.</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          {data.profile_slug && <Link to={`/players/${encodeURIComponent(data.profile_slug)}`} className="flex min-h-11 items-center justify-center rounded-xl text-sm font-black" style={{ background: accent, color: textOn(accent) }}>Full player profile</Link>}
          {p.competition_slug && <Link to={`/competition/${p.competition_slug}`} className={`flex min-h-11 items-center justify-center rounded-xl bg-white/[.08] text-sm font-black ${data.profile_slug ? "" : "col-span-2"}`}>Competition</Link>}
        </div>
      </section>

      {!data.official && (
        <p className="text-center text-xs text-white/45">
          {user ? "You are not a gate official for this player's match today." : <><Link to={`/login?redirect=${encodeURIComponent(`/pass/${code}`)}`} className="inline-flex items-center gap-1 font-bold text-white/70 underline"><LogIn className="h-3.5 w-3.5" />Gate official? Sign in</Link> to check this player in.</>}
        </p>
      )}
      <p className="text-center text-[11px] text-white/35">Checked live on SKOR Africa · {new Date(data.checked_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
    </Shell>
  );
}

function GatePanel({ data, code, onDone }) {
  const [busy, setBusy] = useState(null);
  const p = data.player;
  if (!data.gate?.length) return null;
  const go = async (g, override = false) => {
    if (override && !window.confirm(`Allow ${p.name} in anyway? This is recorded as an official override.`)) return;
    setBusy(g.match_id);
    try {
      const r = await gateScan(g.match_id, code, { override });
      if (r.recorded === "entered") toast.success(`${p.name} checked in for ${g.home} vs ${g.away}`);
      else toast.error(`${p.name} denied entry: ${(r.reasons || []).join("; ")}`);
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  return (
    <section className="space-y-2.5">
      <p className="flex items-center gap-1.5 text-left text-[10px] font-black uppercase tracking-[.18em] text-white/55"><ShieldCheck className="h-4 w-4 text-[#BFFE00]" />Gate check-in · you are an official</p>
      {data.gate.map((g) => {
        const t = TONE[g.check?.verdict] || TONE.deny;
        const notes = [...(g.check?.reasons || []).map((x) => ["deny", x]), ...(g.check?.warnings || []).map((x) => ["warn", x])];
        return (
          <div key={g.match_id} className={`overflow-hidden rounded-3xl border-2 ${t.box}`}>
            <div className={`flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-black ${t.head}`}><t.Icon className="h-5 w-5" />{t.label}</div>
            <div className="p-4 text-left">
              <p className="font-black">{g.home} vs {g.away}</p>
              <p className="text-xs text-white/55">{g.date}{g.time ? ` · ${String(g.time).slice(0, 5)}` : ""} · {g.status} · {g.check?.in_lineup ? (g.check.starting ? "Starting lineup" : "On the bench") : "Not on the lineup"}</p>
              {notes.length > 0 && <ul className="mt-2.5 space-y-1.5 text-sm">{notes.map(([k, x]) => <li key={x} className={`rounded-xl px-3 py-2 ${k === "deny" ? "bg-red-500/15 text-red-200" : "bg-amber-300/15 text-amber-100"}`}>{x}</li>)}</ul>}
              {g.already && <p className={`mt-2.5 rounded-xl px-3 py-2 text-sm font-bold ${g.already.status === "entered" ? "bg-[#BFFE00]/15 text-[#D9FF74]" : "bg-red-500/15 text-red-200"}`}>{g.already.status === "entered" ? "Already checked in" : "Already denied"}{g.already.at ? ` · ${new Date(g.already.at).toLocaleTimeString(undefined, { timeStyle: "short" })}` : ""}{g.already.reason ? ` · ${g.already.reason}` : ""}</p>}
              <p className="mt-2.5 text-xs text-white/50">Compare the photo with the person in front of you before you check them in.</p>
              {g.check?.verdict !== "deny" ? (
                <button type="button" disabled={busy === g.match_id || g.already?.status === "entered"} onClick={() => go(g)} className="mt-3 min-h-12 w-full rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{busy === g.match_id ? "Checking in…" : g.already?.status === "entered" ? "Checked in ✓" : "Check in"}</button>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" disabled={busy === g.match_id} onClick={() => go(g)} className="min-h-12 rounded-2xl bg-red-500 text-sm font-black text-white disabled:opacity-50">Record denial</button>
                  <button type="button" disabled={busy === g.match_id} onClick={() => go(g, true)} className="min-h-12 rounded-2xl border border-white/25 text-xs font-bold disabled:opacity-50">Allow anyway (override)</button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Shell({ children }) { return <div className="min-h-screen bg-[#070B08] px-4 py-8 text-white"><div className="mx-auto w-full max-w-md space-y-4">{children}</div></div>; }
