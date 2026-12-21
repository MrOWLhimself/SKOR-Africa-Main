import React, { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ChevronLeft, Download, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import RequestVerification from "@/components/player/RequestVerification";
import { getPlayerAwards } from "@/lib/playerAwards";
import "./PlayerCV.css";

// Player CV: one printable page built from SKOR match records, for trials, academies and scouts.
// Never shows phone or email; under-18s show age only, and their photo only with a parent's consent (server-side).
const n = (v) => Number(v || 0);
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const short = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

export const cvUrl = (slug) => `${window.location.origin}/player/cv/${encodeURIComponent(slug)}`;

function Check({ ok, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${ok ? "border-emerald-600/30 bg-emerald-50 text-emerald-800" : "border-zinc-300 bg-zinc-50 text-zinc-500"}`}>
      <span aria-hidden>{ok ? "✓" : "–"}</span>{children}
    </span>
  );
}

function Stat({ label, value }) {
  return <div className="rounded-lg border border-zinc-200 px-2 py-2 text-center"><p className="text-xl font-black leading-none text-zinc-900">{value}</p><p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</p></div>;
}

function Section({ title, children }) {
  return <section className="mt-6 break-inside-avoid"><h2 className="border-b-2 border-zinc-900 pb-1 text-xs font-black uppercase tracking-[.18em] text-zinc-900">{title}</h2><div className="mt-2">{children}</div></section>;
}

export default function PlayerCV() {
  const [params] = useSearchParams();
  const { slug } = useParams();
  const ref = slug || params.get("id") || "";
  const [qr, setQr] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["player-cv", ref], enabled: !!ref, retry: false,
    queryFn: async () => { const { data: d, error: e } = await supabase.rpc("skor_player_cv", { p_ref: ref }); if (e) throw new Error(e.message); return d; },
  });
  const p = data?.profile || {}, t = data?.totals || {}, cv = data?.cv || {}, career = cv.career || {};
  const { data: awardList = [], isPending: awardsPending, isError: awardsError, refetch: retryAwards } = useQuery({
    queryKey: ["player-competition-awards", p.id], enabled: !!p.id, queryFn: () => getPlayerAwards(p.id),
  });
  // Players can turn their CV off (Manage → Player page & privacy). They and editors still see it.
  const { data: cvOff = false } = useQuery({
    queryKey: ["player-cv-enabled", p.id], enabled: !!p.id, staleTime: 300000,
    queryFn: async () => { const { data: r } = await supabase.from("player_profiles").select("cv_enabled").eq("id", p.id).maybeSingle(); return r?.cv_enabled === false; },
  });
  const awards = awardList.filter((x) => !x.id.startsWith("match-")); // Man of the Match is already counted above
  const pageUrl = p.slug ? `${window.location.origin}/player?id=${encodeURIComponent(p.slug)}` : "";

  useEffect(() => {
    if (!pageUrl) return;
    import("qrcode").then((m) => m.default.toDataURL(pageUrl, { width: 240, margin: 1, errorCorrectionLevel: "M" })).then(setQr).catch(() => setQr(""));
  }, [pageUrl]);

  usePageMeta(data ? {
    title: `${p.name} — Player CV | SKOR Africa`,
    description: `${p.name}${p.position ? `, ${p.position}` : ""}: ${n(career.matches)} matches, ${n(t.g)} goals, ${n(t.a)} assists in ${n(career.competitions)} competitions. Player CV with competition history and recorded performances.`,
    url: p.slug ? `https://skor.africa/player/cv/${encodeURIComponent(p.slug)}` : undefined, type: "profile",
  } : { title: "Player CV | SKOR Africa" });

  const share = async () => {
    const url = cvUrl(p.slug);
    try {
      if (navigator.share) await navigator.share({ title: `${p.name} — Player CV`, text: `${p.name}'s player CV on SKOR Africa`, url });
      else { await navigator.clipboard.writeText(url); toast.success("CV link copied"); }
    } catch { /* share cancelled */ }
  };

  if (!ref) return <Centered>Open a CV from a player's page.</Centered>;
  if (isLoading) return <Centered><Loader2 className="h-6 w-6 animate-spin" /></Centered>;
  if (error || !data) return <Centered>{error?.message === "This profile is private" ? "This player's profile is private." : "Player not found."}</Centered>;

  if (cvOff && !p.is_owner) return <Centered>This player has turned their CV off.</Centered>;

  const keeper = /gk|goal/i.test(p.position || "") || n(t.saves) > 0;
  const rows = career.rows || [];
  const a = cv.analysis?.stats || {};
  const actions = [["Passes completed", a.passes_completed], ["Chances created", a.chances_created], ["Shots on target", a.shots_on_target], ["Dribbles", a.dribbles],
    ["Progressive carries", a.progressive_carries], ["Tackles won", a.tackles_won], ["Interceptions", a.interceptions], ["Recoveries", a.recoveries],
    ["Blocks", a.blocks], ["Clearances", a.clearances], ["Duels won", a.duels_won]].filter(([, v]) => n(v) > 0);
  const details = [p.position2 && `Also ${p.position2}`, p.foot && `${p.foot} foot`, p.height && `${p.height} cm`, p.weight && `${p.weight} kg`, p.nationality].filter(Boolean);
  // Honours from the CV feed that the awards list above does not already show.
  const extraHonours = (data.honours || []).filter((h) => !awards.some((x) => x.title.toLowerCase() === String(h.label).toLowerCase() && (!h.tournament || x.competition === h.tournament)));
  const initials = String(p.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <main className="player-cv-page min-h-screen bg-zinc-200 px-3 py-4 text-zinc-900 print:bg-white print:p-0">
      <div className="mx-auto mb-3 flex max-w-[820px] flex-wrap items-center gap-2 print:hidden">
        <Link to={`/player?id=${encodeURIComponent(p.slug)}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold shadow-sm"><ChevronLeft className="h-4 w-4" />Profile</Link>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold shadow-sm"><Share2 className="h-4 w-4" />Share</button>
          <button type="button" disabled={awardsPending || awardsError || !qr} onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white shadow-sm"><Download className="h-4 w-4" />Print / Save PDF</button>
        </div>
      </div>

      {p.is_owner && !p.verified && <div id="verify"><RequestVerification profileId={p.id} defaultName={p.name} /></div>}

      <article id="skor-cv" className="mx-auto max-w-[820px] rounded-xl bg-white p-5 shadow-lg sm:p-8">
        <div className="cv-masthead"><span>SKOR AFRICA</span><span>Football curriculum vitae</span></div>
        <header className="cv-header flex gap-4">
          <div className="h-28 w-24 shrink-0 overflow-hidden rounded-lg bg-zinc-100 sm:h-32 sm:w-28">
            {p.photo ? <img src={p.photo} alt={p.name} className="h-full w-full object-cover object-top" />
              : <div className="grid h-full w-full place-items-center text-center"><div><p className="text-3xl font-black text-zinc-400">{initials}</p>{cv.photo_hidden && <p className="mt-1 px-1 text-[9px] font-bold leading-tight text-zinc-500">Photo hidden (under 18)</p>}</div></div>}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-zinc-500">Player dossier</p>
            <h1 className="mt-0.5 break-words text-2xl font-black leading-tight sm:text-3xl">{p.name}{p.verified && <BadgeCheck className="ml-1.5 inline h-6 w-6 text-emerald-600" aria-label="Verified" />}</h1>
            {p.nickname && <p className="text-sm text-zinc-500">"{p.nickname}"</p>}
            <p className="mt-1 text-sm font-bold">{[p.position || "Player", p.number && `#${p.number}`, cv.age != null && `Age ${cv.age}`].filter(Boolean).join(" · ")}</p>
            {details.length > 0 && <p className="text-sm text-zinc-600">{details.join(" · ")}</p>}
            {(p.team || p.competition) && <p className="mt-1 text-sm text-zinc-600">Current: <b className="text-zinc-900">{[p.team, p.competition].filter(Boolean).join(" · ")}</b></p>}
            {(p.open_to_trials || p.availability) && <p className="mt-1 text-xs font-bold text-emerald-700">{p.open_to_trials ? "Open to trials" : p.availability}</p>}
          </div>
          {qr && <div className="hidden shrink-0 text-center sm:block"><img src={qr} alt="QR code to the player's SKOR page" className="h-24 w-24" /><p className="mt-1 w-24 text-[9px] leading-tight text-zinc-500">Scan to check this record on SKOR Africa</p></div>}
        </header>

        <div className="cv-status mt-4 flex flex-wrap gap-1.5">
          <Check ok={cv.checks?.claimed}>{cv.checks?.claimed ? "Player account linked" : "Profile not claimed"}</Check>
          <Check ok={cv.checks?.verified}>{cv.checks?.verified ? "Profile verified" : "Profile not verified"}</Check>
          <Check ok={cv.checks?.age_on_record}>{cv.checks?.age_on_record ? "Birth date recorded" : "Birth date not supplied"}</Check>
          {cv.minor && <Check ok={cv.checks?.parent_consent}>Parent consent</Check>}
          <Check ok={n(career.matches) > 0 && n(career.verified_matches) === n(career.matches)}>{n(career.verified_matches)} of {n(career.matches)} matches officially verified</Check>
        </div>

        <Section title="Recorded career performance">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <Stat label="Matches" value={n(career.matches)} />
            <Stat label="Minutes" value={n(career.minutes).toLocaleString()} />
            {keeper ? <Stat label="Clean sheets" value={n(t.cs)} /> : <Stat label="Goals" value={n(t.g)} />}
            {keeper ? <Stat label="Saves" value={n(t.saves)} /> : <Stat label="Assists" value={n(t.a)} />}
            <Stat label="Man of Match" value={n(t.motm)} />
            <Stat label="Avg rating" value={t.rating != null ? Number(t.rating).toFixed(1) : "—"} />
          </div>
          <p className="mt-2 text-xs text-zinc-600">
            {n(career.competitions)} competition{n(career.competitions) === 1 ? "" : "s"} with {n(career.teams)} team{n(career.teams) === 1 ? "" : "s"}
            {career.first ? `, ${fmt(career.first)} to ${fmt(career.last)}` : ""}. Record: {n(t.w)} won, {n(t.d)} drawn, {n(t.l)} lost
            {n(t.y) + n(t.rc) > 0 ? `; ${n(t.y)} yellow and ${n(t.rc)} red card${n(t.rc) === 1 ? "" : "s"}` : "; no cards"}.
          </p>
        </Section>

        {p.bio && <Section title="Profile"><p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">{p.bio}</p></Section>}

        {rows.length > 0 && <Section title="Competition history">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5 pr-2">Year</th><th className="pr-2">Competition</th><th className="pr-2">Team</th><th className="px-1 text-right">Apps</th><th className="px-1 text-right">Mins</th><th className="px-1 text-right">{keeper ? "CS" : "G"}</th><th className="px-1 text-right">A</th><th className="px-1 text-right">Cards</th><th className="pl-1 text-right">Rating</th></tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={i} className="border-t border-zinc-200 align-top">
                  <td className="py-1.5 pr-2 font-bold">{r.year}</td><td className="pr-2">{r.tournament}</td><td className="pr-2">{r.team}</td>
                  <td className="px-1 text-right">{n(r.apps)}</td><td className="px-1 text-right">{n(r.mins)}</td><td className="px-1 text-right font-bold">{keeper ? n(r.cs) : n(r.g)}</td>
                  <td className="px-1 text-right">{n(r.a)}</td><td className="px-1 text-right">{n(r.y) || n(r.r) ? `${n(r.y)}Y ${n(r.r)}R` : "—"}</td><td className="pl-1 text-right">{r.rating ?? "—"}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Section>}

        <Section title="Individual awards">
          {awardsPending ? <p className="text-sm text-zinc-500">Loading official awards...</p>
            : awardsError ? <p className="text-sm text-red-700">Awards could not be loaded. <button type="button" onClick={() => retryAwards()} className="underline print:hidden">Retry</button></p>
              : awards.length ? <div className="cv-awards">{awards.map((x) => <div key={x.id} className="cv-award"><h3>{x.title}</h3><p>{x.competition}{x.season ? ` · ${x.season}` : ""}</p>{x.detail && <span>{x.detail}</span>}</div>)}</div>
                : <p className="text-sm text-zinc-500">No individual awards recorded.</p>}
        </Section>

        {extraHonours.length > 0 && <Section title="Additional honours">
          <ul className="space-y-1 text-sm">{extraHonours.map((h, i) => <li key={i}><b>{h.label}</b>{n(h.count) > 1 && h.type !== "top_scorer" ? ` ×${h.count}` : ""}{h.type === "top_scorer" ? ` (${h.count} goals)` : ""}{h.tournament ? <span className="text-zinc-500"> · {h.tournament}</span> : ""}</li>)}</ul>
        </Section>}

        {actions.length > 0 && <Section title="Detailed performance">
          <p className="mb-2 text-xs text-zinc-600">Tagged by match analysts in {n(cv.analysis.matches)} match{n(cv.analysis.matches) === 1 ? "" : "es"}.</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">{actions.map(([l, v]) => <p key={l} className="flex justify-between border-b border-dotted border-zinc-300 py-0.5"><span>{l}</span><b>{n(v)}</b></p>)}</div>
        </Section>}

        {(data.recent || []).length > 0 && <Section title="Recent matches">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5 pr-2">Date</th><th className="pr-2">Competition</th><th className="pr-2">Opponent</th><th className="px-1">Result</th><th className="px-1 text-right">G</th><th className="px-1 text-right">A</th><th className="pl-1 text-right">Rating</th></tr></thead>
              <tbody>{data.recent.map((r, i) => (
                <tr key={i} className="border-t border-zinc-200">
                  <td className="py-1.5 pr-2">{short(r.date)}</td><td className="pr-2">{r.tournament}</td><td className="pr-2">{r.opponent}</td>
                  <td className="px-1 font-bold">{r.res} {r.gf}-{r.ga}{r.motm ? " ★" : ""}</td><td className="px-1 text-right">{n(r.g) || ""}</td><td className="px-1 text-right">{n(r.a) || ""}</td><td className="pl-1 text-right">{r.rating ?? "—"}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <p className="mt-1 text-[10px] text-zinc-500">★ Man of the Match</p>
        </Section>}

        {(cv.transfers || []).length > 0 && <Section title="Transfers">
          <ul className="text-sm">{cv.transfers.map((x, i) => <li key={i}>{fmt(x.date)}: {x.from || "—"} → <b>{x.to || "—"}</b>{x.tournament ? <span className="text-zinc-500"> · {x.tournament}</span> : ""}</li>)}</ul>
        </Section>}

        <footer className="mt-8 border-t border-zinc-200 pt-3 text-[10px] leading-relaxed text-zinc-500">
          <p>Record generated on {fmt(cv.generated_at)}. {data.coverage?.note}</p>
          <p className="mt-1">Statistics cover matches recorded on SKOR Africa and may not represent the player's entire career. Identity verification and match verification are separate.</p>
          <p className="mt-1">To contact this player{cv.minor ? " (under 18: through a parent or guardian)" : ""}, use SKOR Africa: <span className="font-bold text-zinc-700">{pageUrl.replace(/^https?:\/\//, "")}</span>. Contact details are never printed on this CV.</p>
        </footer>
      </article>
    </main>
  );
}

function Centered({ children }) {
  return <main className="grid min-h-[60vh] place-items-center px-4 text-center text-sm font-bold">{children}</main>;
}
