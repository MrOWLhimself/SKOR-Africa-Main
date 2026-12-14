import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ImagePlus, Loader2, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { loadShareTable } from "@/lib/shareStandings";
import { downloadBlob } from "@/lib/shareCardDelivery";
import { trackCard } from "@/lib/cardUsage";
import { PHOTO_DESIGNS, PREMIUM_DESIGNS, fmtDay, renderPremiumCard } from "@/lib/premiumCards";

// Premium share cards, admin only. Photos picked here stay on this device (object URLs) and are never uploaded or saved.

const TYPES = [["lineup", "Lineup"], ["fixtures", "Fixtures"], ["match", "Match poster"], ["results", "Full time"], ["qualified", "Qualified"]];
const done = (m) => String(m.status || "").toLowerCase() === "completed";
const today = () => new Date().toISOString().slice(0, 10);
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const norm = (s) => String(s || "").trim().toLowerCase();
const pid = (p) => `${norm(p.name)}|${p.number ?? ""}`;
const input = "w-full rounded-lg border border-border bg-card px-2 py-1.5 text-sm";

/** A local photo: object URL for this device only; revoked when replaced or on unmount. */
function useLocalUrls() {
  const [urls, setUrls] = useState({});
  const ref = useRef(urls); ref.current = urls;
  useEffect(() => () => Object.values(ref.current).forEach((u) => URL.revokeObjectURL(u)), []);
  const set = (key, file) => setUrls((x) => { if (x[key]) URL.revokeObjectURL(x[key]); const n = { ...x }; if (file) n[key] = URL.createObjectURL(file); else delete n[key]; return n; });
  return [urls, set];
}

function PhotoPick({ label, url, onPick }) {
  const ref = useRef(null);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button type="button" onClick={() => ref.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 font-bold hover:border-primary"><ImagePlus className="h-4 w-4" />{url ? `Change ${label.toLowerCase()}` : label}</button>
      {url && <button type="button" onClick={() => onPick(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" />Remove</button>}
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
    </div>
  );
}

function Field({ label, children }) { return <label className="block space-y-1 text-xs font-bold text-muted-foreground">{label}{children}</label>; }

export default function PremiumCardsTab({ tournamentId, pack, extras, tpl, palette }) {
  const { data: ex, isLoading } = useQuery({ queryKey: ["card-extras", tournamentId], enabled: !!tournamentId, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_extras", { p_tournament_id: tournamentId }); if (error) throw error; return data; } });
  const { data: table } = useQuery({ queryKey: ["share-table", tournamentId], enabled: !!tournamentId, staleTime: 60000, retry: 1, queryFn: () => loadShareTable(tournamentId) });
  const [type, setType] = useState("lineup");
  const [designs, setDesigns] = useState({});
  const design = designs[type] || PREMIUM_DESIGNS[type][0][0];
  const [hero, setHero] = useLocalUrls();
  const [playerPhotos, setPlayerPhoto] = useLocalUrls();
  const t = pack?.tournament || {};
  const [season, setSeason] = useState(""), [short, setShort] = useState("");
  const teams = useMemo(() => ex?.teams || [], [ex]);
  const matches = useMemo(() => ex?.matches || [], [ex]);
  const logoOf = useMemo(() => Object.fromEntries(teams.map((x) => [x.id, x.logo])), [teams]);

  // ---- lineup state ----
  const [teamId, setTeamId] = useState("");
  const team = teams.find((x) => x.id === teamId) || teams[0];
  const teamLineups = useMemo(() => (ex?.lineups || []).filter((l) => l.team_id === team?.id), [ex, team]);
  const [source, setSource] = useState("");
  const src = source && (source === "squad" || teamLineups.some((l) => l.match_id === source)) ? source : teamLineups[0]?.match_id || "squad";
  const squad = useMemo(() => (team ? ex?.squads?.[team.id] || [] : []), [ex, team]);
  const [roles, setRoles] = useState({}); // squad pick: id -> start | bench | off
  const [captainId, setCaptainId] = useState("");
  const [oppId, setOppId] = useState("");
  const [coach, setCoach] = useState("");
  const [adj, setAdj] = useState({});
  const [selected, setSelected] = useState("");
  useEffect(() => { setRoles({}); setOppId(""); setCaptainId(""); setSelected(""); }, [team?.id]);
  const lineupMatch = matches.find((m) => m.id === src);
  const nextMatch = useMemo(() => (team ? matches.find((m) => !done(m) && (m.home_id === team.id || m.away_id === team.id) && (!m.date || m.date >= today())) : null), [matches, team]);
  const players = useMemo(() => {
    const photoBy = new Map(squad.map((p) => [norm(p.name), p.photo]));
    const withPhoto = (p) => { const id = pid(p); return { ...p, id, photo: playerPhotos[id] || p.photo || photoBy.get(norm(p.name)) || null, captain: captainId ? captainId === id : !!p.captain }; };
    if (src !== "squad") { const l = teamLineups.find((x) => x.match_id === src); const ps = (l?.players || []).map(withPhoto); return { starters: ps.filter((p) => p.starting), bench: ps.filter((p) => !p.starting) }; }
    const ps = squad.map(withPhoto); const role = (p, i) => roles[p.id] || (i < 11 ? "start" : i < 18 ? "bench" : "off");
    return { starters: ps.filter((p, i) => role(p, i) === "start"), bench: ps.filter((p, i) => role(p, i) === "bench"), all: ps.map((p, i) => ({ ...p, role: role(p, i) })) };
  }, [src, teamLineups, squad, roles, playerPhotos, captainId]);

  // ---- fixtures / match / results / qualified state ----
  const upcoming = useMemo(() => matches.filter((m) => !done(m)), [matches]);
  const fixtureDates = useMemo(() => [...new Set(upcoming.map((m) => m.date).filter(Boolean))], [upcoming]);
  const [fxDate, setFxDate] = useState("");
  const fDate = fxDate || fixtureDates.find((d) => d >= today()) || fixtureDates[fixtureDates.length - 1] || "";
  const [fxOff, setFxOff] = useState({});
  const fxList = upcoming.filter((m) => m.date === fDate);
  const fxChosen = fxList.filter((m) => !fxOff[m.id]).slice(0, 8);
  const [stage, setStage] = useState(""), [band, setBand] = useState("");
  const [matchId, setMatchId] = useState("");
  const mm = matches.find((m) => m.id === matchId) || upcoming.find((m) => !m.date || m.date >= today()) || upcoming[0] || matches[matches.length - 1];
  const [mLabel, setMLabel] = useState("Next match");
  const resultDates = useMemo(() => [...new Set(matches.filter(done).map((m) => m.date).filter(Boolean))].reverse(), [matches]);
  const [rsDate, setRsDate] = useState("");
  const rDate = rsDate || resultDates[0] || "";
  const [qualIds, setQualIds] = useState([]);
  const [qualTitle, setQualTitle] = useState(""), [road1, setRoad1] = useState("ROAD TO"), [road2, setRoad2] = useState("THE FINAL");

  const posOf = useMemo(() => { const m = new Map(); (table || []).forEach((r, i, all) => { const sameGroup = all.filter((x) => x.group === r.group); m.set(r.team_id, r.rank || sameGroup.indexOf(r) + 1); }); return m; }, [table]);

  const data = useMemo(() => {
    const base = { competition: t.name || "Competition", competitionShort: short || t.name || "", season, logo: tpl?.logo || t.logo, sponsor: extras?.sponsor?.name || "", heroUrl: hero.main, bgUrl: hero.main };
    if (type === "lineup") {
      if (!team) return null;
      const m = src === "squad" ? (oppId ? { ...(nextMatch || {}), opp: teams.find((x) => x.id === oppId) } : nextMatch) : lineupMatch;
      const oppIdx = m ? (m.opp ? m.opp.id : m.home_id === team.id ? m.away_id : m.home_id) : null;
      const opp = m?.opp || teams.find((x) => x.id === oppIdx) || { name: m ? (m.home_id === team.id ? m.away : m.home) : "" };
      return { ...base, teamName: team.name, teamShort: team.name.replace(/\s+(fc|f\.c\.|sc)$/i, ""), opponent: opp?.name || "", homeLogo: team.logo, oppLogo: opp?.logo, round: m?.round || "", date: m?.date, time: m?.time, coach, adj, starters: players.starters, bench: players.bench };
    }
    if (type === "fixtures") {
      const fx = fxChosen.map((m) => ({ home: m.home, away: m.away, home_logo: m.home_logo || logoOf[m.home_id], away_logo: m.away_logo || logoOf[m.away_id], date: m.date, time: m.time, venue: m.venue }));
      const ds = [...new Set(fx.map((f) => f.date).filter(Boolean))];
      return fx.length ? { ...base, fixtures: fx, stage: stage || fxChosen[0]?.round || "Fixtures", bandTitle: band || "Fixtures", dateRange: ds.length > 1 ? `${fmtDay(ds[0])} – ${fmtDay(ds[ds.length - 1])}` : fmtDay(ds[0]) } : null;
    }
    if (type === "match") return mm ? { ...base, m: { home: mm.home, away: mm.away, home_logo: mm.home_logo || logoOf[mm.home_id], away_logo: mm.away_logo || logoOf[mm.away_id], stage: stage || mm.round || "", label: mLabel || "Next match", date: mm.date, time: mm.time, venue: mm.venue } } : null;
    if (type === "results") {
      const rs = matches.filter((m) => done(m) && m.date === rDate);
      const pos = (id) => (posOf.get(id) ? `${ordinal(posOf.get(id))} in the table` : "");
      return rs.length ? { ...base, matchday: stage || rs[0]?.round || "Results", dateLabel: fmtDay(rDate), results: rs.map((m) => ({ home: m.home, away: m.away, hs: m.home_score ?? 0, as: m.away_score ?? 0, hp: pos(m.home_id), ap: pos(m.away_id) })) } : null;
    }
    const chosen = (qualIds.length ? qualIds.map((id) => teams.find((x) => x.id === id)).filter(Boolean) : []).slice(0, 8);
    return chosen.length ? { ...base, teams: chosen.map((x) => ({ name: x.name, logo: x.logo })), qualTitle: qualTitle || `${short || t.name || ""} knockouts`, roadTo: [road1, road2] } : null;
  }, [type, t, short, season, tpl, extras, hero, team, src, oppId, nextMatch, lineupMatch, teams, coach, adj, players, fxChosen, stage, band, logoOf, mm, mLabel, matches, rDate, posOf, qualIds, qualTitle, road1, road2]);

  const [blob, setBlob] = useState(null), [preview, setPreview] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const previewRef = useRef("");
  useEffect(() => {
    if (!data) { setBlob(null); setPreview(""); if (previewRef.current) URL.revokeObjectURL(previewRef.current); previewRef.current = ""; return undefined; }
    let alive = true; setBusy(true); setErr("");
    const timer = setTimeout(() => {
      renderPremiumCard(design, data, { palette, accent: tpl?.accent || t.accent }).then((b) => {
        if (!alive) return; const url = URL.createObjectURL(b); const old = previewRef.current; previewRef.current = url; setBlob(b); setPreview(url);
        if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); // keep the old preview until the new one shows
      }).catch((e) => alive && setErr(e.message || "Could not draw this card")).finally(() => alive && setBusy(false));
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [data, design, palette, tpl, t.accent]);
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  const filename = `skor-premium-${type}-${design}.png`;
  const download = async () => { if (!blob) return; await downloadBlob(blob, filename); trackCard({ tournamentId, kind: `premium_${type}`, design, action: "download" }); };
  const share = async () => {
    if (!blob) return; const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); trackCard({ tournamentId, kind: `premium_${type}`, design, action: "share" }); } catch { /* cancelled */ } }
    else { toast.message("Sharing files is not supported on this browser. Download the card instead."); }
  };

  if (isLoading) return <div className="grid place-items-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  const sel = (players.all || [...players.starters, ...players.bench]).find((p) => p.id === selected);
  const a = adj[selected] || {};
  const setA = (k, v) => setAdj((x) => ({ ...x, [selected]: { z: 1.2, x: 0.5, y: 0.12, ...x[selected], [k]: v } }));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/25 bg-primary/[.04] p-3 text-xs text-muted-foreground"><span className="font-black text-foreground">Premium cards · admin only.</span> Photos you add here stay on this device. They are not uploaded or saved anywhere.</div>
      <div className="flex gap-2 overflow-x-auto pb-1">{TYPES.map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-bold ${type === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground hover:text-foreground"}`}>{l}</button>)}</div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap gap-1.5">{PREMIUM_DESIGNS[type].map(([k, l]) => <button key={k} type="button" onClick={() => setDesigns((d) => ({ ...d, [type]: k }))} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${design === k ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Short name (on some designs)"><input className={input} value={short} maxLength={30} placeholder={t.name || ""} onChange={(e) => setShort(e.target.value)} /></Field>
            <Field label="Season line under the name"><input className={input} value={season} maxLength={40} placeholder="e.g. 2026 Season" onChange={(e) => setSeason(e.target.value)} /></Field>
          </div>
          {PHOTO_DESIGNS[design] && <PhotoPick label={PHOTO_DESIGNS[design]} url={hero.main} onPick={(f) => setHero("main", f)} />}

          {type === "lineup" && (team ? <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Team"><select className={input} value={team.id} onChange={(e) => setTeamId(e.target.value)}>{teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <Field label="Players from"><select className={input} value={src} onChange={(e) => setSource(e.target.value)}>
                {teamLineups.map((l) => { const m = matches.find((x) => x.id === l.match_id); return <option key={l.match_id} value={l.match_id}>Submitted lineup · {m ? `${m.home} v ${m.away} · ${fmtDay(m.date)}` : "match"}</option>; })}
                <option value="squad">Squad · pick the players</option></select></Field>
              {src === "squad" && <Field label="Opponent"><select className={input} value={oppId} onChange={(e) => setOppId(e.target.value)}><option value="">{nextMatch ? "Next fixture" : "None"}</option>{teams.filter((x) => x.id !== team.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
              <Field label="Coach (optional)"><input className={input} value={coach} maxLength={40} onChange={(e) => setCoach(e.target.value)} /></Field>
            </div>
            <div className="max-h-80 space-y-1 overflow-y-auto rounded-xl border border-border p-2">
              {(players.all || [...players.starters.map((p) => ({ ...p, role: "start" })), ...players.bench.map((p) => ({ ...p, role: "bench" }))]).map((p) => (
                <div key={p.id} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${selected === p.id ? "bg-primary/10" : ""}`}>
                  <button type="button" onClick={() => setSelected(selected === p.id ? "" : p.id)} className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-muted">{p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" /> : null}</button>
                  <button type="button" onClick={() => setSelected(selected === p.id ? "" : p.id)} className="min-w-0 flex-1 truncate text-left">{p.number != null ? `${p.number} · ` : ""}{p.name}</button>
                  <button type="button" title="Captain" onClick={() => setCaptainId(p.id)} className={`rounded px-1.5 text-xs font-black ${p.captain ? "bg-primary text-black" : "text-muted-foreground"}`}>C</button>
                  {players.all ? <select className="rounded border border-border bg-card px-1 py-0.5 text-xs" value={p.role} onChange={(e) => setRoles((r) => ({ ...r, [p.id]: e.target.value }))}><option value="start">Starts</option><option value="bench">Bench</option><option value="off">Not in</option></select>
                    : <span className="text-xs text-muted-foreground">{p.role === "start" ? "Starts" : "Bench"}</span>}
                </div>))}
              {!squad.length && src === "squad" && <p className="p-3 text-center text-xs text-muted-foreground">No registered players for this team yet.</p>}
            </div>
            <p className="text-xs text-muted-foreground">{players.starters.length} starting · {players.bench.length} on the bench. Tap a player to change or adjust their photo.</p>
            {sel && <div className="space-y-2 rounded-xl border border-primary/30 p-3">
              <p className="text-sm font-black">{sel.name}</p>
              <PhotoPick label="Photo from this device" url={playerPhotos[sel.id]} onPick={(f) => setPlayerPhoto(sel.id, f)} />
              {sel.photo && <div className="grid gap-2 sm:grid-cols-3">
                <Field label="Zoom"><input type="range" min="1" max="2.5" step="0.05" value={a.z ?? 1.2} onChange={(e) => setA("z", Number(e.target.value))} className="w-full accent-primary" /></Field>
                <Field label="Left / right"><input type="range" min="0" max="1" step="0.02" value={a.x ?? 0.5} onChange={(e) => setA("x", Number(e.target.value))} className="w-full accent-primary" /></Field>
                <Field label="Up / down"><input type="range" min="0" max="1" step="0.02" value={a.y ?? 0.12} onChange={(e) => setA("y", Number(e.target.value))} className="w-full accent-primary" /></Field>
              </div>}
              {adj[sel.id] && <button type="button" onClick={() => setAdj((x) => { const n = { ...x }; delete n[sel.id]; return n; })} className="text-xs text-muted-foreground underline">Reset photo position</button>}
            </div>}
          </div> : <p className="text-sm text-muted-foreground">No teams yet.</p>)}

          {type === "fixtures" && <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Match day"><select className={input} value={fDate} onChange={(e) => { setFxDate(e.target.value); setFxOff({}); }}>{fixtureDates.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}</select></Field>
              <Field label="Stage or round title"><input className={input} value={stage} maxLength={40} placeholder={fxList[0]?.round || "Fixtures"} onChange={(e) => setStage(e.target.value)} /></Field>
              {design === "fx_band" && <Field label="Side band title"><input className={input} value={band} maxLength={20} placeholder="Fixtures" onChange={(e) => setBand(e.target.value)} /></Field>}
            </div>
            <div className="space-y-1">{fxList.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!fxOff[m.id]} onChange={(e) => setFxOff((x) => ({ ...x, [m.id]: !e.target.checked }))} />{m.home} v {m.away}<span className="text-xs text-muted-foreground">{m.time ? String(m.time).slice(0, 5) : "TBC"}</span></label>)}</div>
            {!fixtureDates.length && <p className="text-sm text-muted-foreground">No upcoming fixtures.</p>}
          </div>}

          {type === "match" && <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Match"><select className={input} value={mm?.id || ""} onChange={(e) => setMatchId(e.target.value)}>{matches.map((m) => <option key={m.id} value={m.id}>{m.home} v {m.away} · {fmtDay(m.date) || "date TBC"}</option>)}</select></Field>
            <Field label="Stage tag"><input className={input} value={stage} maxLength={30} placeholder={mm?.round || "e.g. Final"} onChange={(e) => setStage(e.target.value)} /></Field>
            {design === "next_match" && <Field label="Title"><input className={input} value={mLabel} maxLength={20} onChange={(e) => setMLabel(e.target.value)} /></Field>}
          </div>}

          {type === "results" && <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Match day"><select className={input} value={rDate} onChange={(e) => setRsDate(e.target.value)}>{resultDates.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}</select></Field>
            <Field label="Title"><input className={input} value={stage} maxLength={30} placeholder="e.g. Matchday 5" onChange={(e) => setStage(e.target.value)} /></Field>
            {!resultDates.length && <p className="text-sm text-muted-foreground">No results yet.</p>}
          </div>}

          {type === "qualified" && <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Heading"><input className={input} value={qualTitle} maxLength={40} placeholder="e.g. Quarter-finals" onChange={(e) => setQualTitle(e.target.value)} /></Field>
              <Field label="Photo line 1"><input className={input} value={road1} maxLength={16} onChange={(e) => setRoad1(e.target.value)} /></Field>
              <Field label="Photo line 2"><input className={input} value={road2} maxLength={16} onChange={(e) => setRoad2(e.target.value)} /></Field>
            </div>
            <p className="text-xs text-muted-foreground">Pick up to 8 teams ({qualIds.length} picked).</p>
            <div className="grid gap-1 sm:grid-cols-2">{teams.map((x) => <label key={x.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={qualIds.includes(x.id)} disabled={!qualIds.includes(x.id) && qualIds.length >= 8} onChange={(e) => setQualIds((q) => (e.target.checked ? [...q, x.id] : q.filter((id) => id !== x.id)))} />{x.name}</label>)}</div>
          </div>}
        </div>

        <div className="space-y-3">
          <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-border bg-black/40">
            {preview ? <img src={preview} alt="Card preview" className="h-full w-full object-contain" /> : <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{data ? "Drawing…" : "Pick what goes on the card."}</div>}
            {busy && <Loader2 className="absolute right-3 top-3 h-5 w-5 animate-spin text-primary" />}
          </div>
          {err && <p className="text-sm text-red-400">{err}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={!blob} onClick={download} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-black text-black disabled:opacity-50"><Download className="h-4 w-4" />Download</button>
            <button type="button" disabled={!blob} onClick={share} className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold disabled:opacity-50"><Share2 className="h-4 w-4" />Share</button>
          </div>
          <p className="text-xs text-muted-foreground">Portrait 1080 × 1350. Colours follow the palette chosen above.</p>
        </div>
      </div>
    </div>
  );
}
