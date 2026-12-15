import { loadShareTable } from "@/lib/shareStandings";
import { roleLabel } from "@/lib/coach";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, Eye, Loader2, Plus, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import * as Cards from "@/lib/socialCards";
import { AUDIENCES, DEFAULT_AUDIENCES, captionFor, deliverCard, deliveryChannels, downloadBlob, saveCard, shareLinks } from "@/lib/shareCardDelivery";
import { readWorkspaceRows } from "@/lib/competitionWorkspace";
import { getCardUsageStats, trackCard } from "@/lib/cardUsage";
import { competitionUrl, playerUrl, slotClubRecap, slotPlayerRecap, slotTeamOfWeek, slotsForMatch } from "@/lib/cardBuilders";
import CardSettingsPanel from "@/components/cards/CardSettingsPanel";
import CardDesignSettings from "@/components/cards/CardDesignSettings";
import PremiumCardsTab from "@/components/cards/PremiumCardsTab";
import { useAuth } from "@/lib/AuthContext";
import { DEFAULT_TAGLINES, KIND_LABELS, PALETTES, TEMPLATE_FORMATS, designsFor, paletteSwatch } from "@/lib/cardTemplates";
import { bracketSlot, choiceFor, fixturesSlots, fullTimeSlot, goalSlots, groupTablesSlots, halfTimeSlot, leaderSlots, transferSlots, lineupSlot, matchStatsSlot, matchdaySlot, milestoneSlot, playerStatsSlot, potmSlot, resultsSlots, scheduleSlot, squadSlot, tableSlots } from "@/lib/templateSlots";

const TABS = [["results", "Results"], ["halftime", "Live & half time"], ["fixtures", "Fixtures"], ["teams", "Teams"], ["knockout", "Knockout"], ["players", "Players"], ["totw", "Team of the week"], ["tables", "Tables"], ["awards", "Awards"], ["transfers", "Transfers"], ["recap", "Season recap"], ["sent", "Sent & stats"], ["settings", "Settings"]];
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const niceDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const slug = (s) => String(s || "card").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Build the cards for the active tab from the pack (+ extras: competition slug, sponsor, player lines). */
function buildSlots(tab, pack, extras, tpl, more = {}) {
  if (!pack) return [];
  const t = { ...(pack.tournament || {}), competition_slug: extras?.competition_slug }; const comp = t.name || t.competition_name || "Competition"; const logo = t.logo;
  const sponsor = extras?.sponsor || null; const qr = competitionUrl(t);
  const base = { competition: comp, logo, sponsor, qr };
  const designs = tpl?.enabled ? { competition: comp, logo, sponsor, qr } : null;
  if (tab === "halftime") return designs ? (tpl.live || []).flatMap((m) => [halfTimeSlot(m, designs, tpl), ...goalSlots(m, [], more.ex?.squads, designs, tpl, { live: true }).reverse()]) : [];
  if (tab === "transfers") return designs ? transferSlots(more.tr, designs, tpl) : [];
  if (tab === "knockout") { const b = designs && more.ex ? bracketSlot(more.ex.matches || [], designs, tpl) : null; return b ? [b] : []; }
  if (tab === "results") {
    const rs = pack.results || []; const date = pack.results_date; const round = rs[0]?.round || "";
    const fresh = designs ? [...resultsSlots(rs, date, round, designs, tpl), ...rs.flatMap((m) => [fullTimeSlot(m, date, designs, tpl), matchStatsSlot(m, date, designs, tpl), potmSlot(m, date, extras?.match_players?.[m.id], designs, tpl)].filter(Boolean))] : [];
    const slots = [...fresh, ...chunk(rs, 8).map((part, i, all) => ({
      key: `results-${date}-${i}`, kind: "result", title: `Results · ${niceDate(date)}${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`,
      caption: captionFor("result", { date: niceDate(date) }, comp), teamIds: part.flatMap((m) => [m.home_id, m.away_id]),
      render: (format) => Cards.renderResultsCard({ ...base, date, round, results: part, format }),
    }))];
    for (const m of rs) slots.push(...slotsForMatch({ tournament: t, sponsor, match: { ...m, date, players: extras?.match_players?.[m.id] || [] } }));
    return slots;
  }
  if (tab === "fixtures") {
    const fx = pack.fixtures || []; const date = pack.fixtures_date; const round = fx[0]?.round || "";
    const slots = [...(designs ? [...fixturesSlots(fx, date, round, designs, tpl), ...fx.map((m) => matchdaySlot(m, date, designs, tpl))] : []), ...chunk(fx, 8).map((part, i, all) => ({
      key: `fixtures-${date}-${i}`, kind: "fixtures", title: `Fixtures · ${niceDate(date)}${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`,
      caption: captionFor("fixtures", { count: part.length, date: niceDate(date) }, comp), teamIds: part.flatMap((m) => [m.home_id, m.away_id]),
      render: (format) => Cards.renderFixturesCard({ ...base, date, round, fixtures: part, format }),
    }))];
    for (const m of fx) slots.push({ key: `fixture-${m.id}`, kind: "fixture", matchId: m.id, title: `${m.home} vs ${m.away}`,
      caption: captionFor("fixture", { home: m.home, away: m.away, date: niceDate(date), time: m.time ? String(m.time).slice(0, 5) : "" }, comp), teamIds: [m.home_id, m.away_id],
      render: (format) => Cards.renderMatchdayCard({ ...base, home: m.home, away: m.away, home_logo: m.home_logo, away_logo: m.away_logo, date, time: m.time, venue: m.venue, round: m.round, format, qr: `https://skor.africa/matches/${encodeURIComponent(m.id)}` }) });
    return slots;
  }
  if (tab === "players") {
    const slots = [];
    if (designs) {
      const rs = pack.results || [];
      for (const m of rs) {
        const lines = extras?.match_players?.[m.id] || [];
        for (const l of lines) { const ms = milestoneSlot(m, l, more.leaders, designs, tpl); if (ms) slots.push(ms); }
        for (const l of lines.filter((x) => x.goals > 0 || x.assists > 0 || x.motm)) slots.push(playerStatsSlot(m, l, designs, tpl));
        slots.push(...goalSlots(m, lines, more.ex?.squads, designs, tpl));
      }
      slots.push(...leaderSlots(more.leaders, designs, tpl));
    }
    const sc = pack.scorers || [];
    if (sc.length) slots.push({ key: "scorers", kind: "top_scorers", title: "Top scorers", caption: captionFor("top_scorers", { leader: sc[0].name, value: `${sc[0].value} goals` }, comp),
      teamIds: [...new Set(sc.map((r) => r.team_id))], playerIds: sc.map((r) => r.player_id),
      render: (format) => Cards.renderTopScorersCard({ ...base, rows: sc, updated: pack.results_date, format }) });
    for (const x of (pack.motm_list || []).slice(0, 12)) slots.push({ key: `motm-l-${x.match_id}`, kind: "motm", matchId: x.match_id, title: `Player of the match · ${x.name}`,
      caption: captionFor("motm", { name: x.name, team: x.team, match: `${x.home} ${x.home_score}-${x.away_score} ${x.away}` }, comp), teamIds: [x.team_id], playerIds: [x.player_id],
      render: (format) => Cards.renderMotmCard({ ...base, name: x.name, team: x.team, photo: x.photo, date: x.date, match: { home: x.home, away: x.away, home_score: x.home_score, away_score: x.away_score }, format, qr: playerUrl(x) || qr }) });
    return slots;
  }
  if (tab === "tables") {
    const rows = pack.table || []; const groups = [...new Set(rows.map((r) => r.group || ""))];
    const fresh = designs && rows.length ? [...groupTablesSlots(rows, designs, tpl), ...tableSlots(rows, designs, tpl)] : [];
    return [...fresh, ...groups.map((g) => {
      const part = rows.filter((r) => (r.group || "") === g);
      return { key: `table-${g || "league"}`, kind: "table", title: g ? `Table · ${g}` : "League table", caption: captionFor("table", { group: g, leader: part[0]?.team }, comp),
        teamIds: part.map((r) => r.team_id), render: (format) => Cards.renderStandingsCard({ ...base, group: g, rows: part, updated: pack.results_date, format }) };
    })];
  }
  if (tab === "awards") {
    return (pack.awards || []).map((a) => ({ key: `award-${a.id}`, kind: "award", title: `${a.label} · ${a.name}`, caption: captionFor("award", { award: a.label, name: a.name, team: a.team }, comp),
      teamIds: [a.team_id], playerIds: [a.player_id], render: (format) => Cards.renderAwardWinnerCard({ ...base, award: a.label, name: a.name, team: a.team, photo: a.photo, value: a.value, format }) }));
  }
  return [];
}

function CardSlot({ slot, format: wanted, tournamentId, channels, onSent, tpl, palette }) {
  const isTpl = !!slot.tpl;
  const format = !isTpl && wanted === "square" ? "post" : wanted; // classic cards come in portrait and story only
  const [design, setDesign] = useState(() => (isTpl ? choiceFor(slot.tpl.kind, tpl).design : ""));
  const [tagline, setTagline] = useState(() => (isTpl ? choiceFor(slot.tpl.kind, tpl).tagline : ""));
  const [tagDraft, setTagDraft] = useState(tagline);
  useEffect(() => { const t = globalThis.setTimeout(() => setTagline(tagDraft), 500); return () => globalThis.clearTimeout(t); }, [tagDraft]);
  const variant = isTpl ? `${format}|${design}|${palette}|${tagline}` : format;
  const [blob, setBlob] = useState(null), [src, setSrc] = useState(""), [err, setErr] = useState("");
  const [saved, setSaved] = useState({}); // per format
  const [open, setOpen] = useState(false), [busy, setBusy] = useState("");
  const [aud, setAud] = useState(DEFAULT_AUDIENCES[slot.kind] || ["clubs"]);
  const [chans, setChans] = useState(["email", "telegram"]);
  const [caption, setCaption] = useState(slot.caption || "");
  useEffect(() => {
    let alive = true, url = "";
    setBlob(null); setSrc(""); setErr("");
    (isTpl ? slot.render(format, { design, palette, tagline }) : slot.render(format)).then((b) => { if (!alive) return; url = URL.createObjectURL(b); setBlob(b); setSrc(url); }).catch((e) => alive && setErr(e.message || "Could not draw this card"));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [slot, format, isTpl, design, palette, tagline]);
  useEffect(() => { if (channels?.whatsapp) setChans((c) => (c.includes("whatsapp") ? c : [...c, "whatsapp"])); }, [channels]);
  const count = (action) => trackCard({ tournamentId, kind: isTpl ? slot.tpl.kind : slot.kind, design: isTpl ? design : "classic", action, matchId: slot.matchId || null });
  const filename = `skor-${slug(slot.title)}${isTpl ? `-${design}` : ""}${format === "story" ? "-story" : format === "square" ? "-square" : ""}.png`;
  const ensureSaved = async () => {
    if (saved[variant]) return saved[variant];
    const s = await saveCard({ blob, kind: slot.kind, tournamentId, title: slot.title, caption, matchId: slot.matchId || null, teamIds: slot.teamIds, playerIds: slot.playerIds });
    setSaved((x) => ({ ...x, [variant]: s })); return s;
  };
  const send = async () => {
    if (!aud.length) return toast.error("Choose who should receive it.");
    if (!chans.length) return toast.error("Choose at least one channel.");
    setBusy("send");
    try {
      const s = await ensureSaved(); const r = await deliverCard(s.id, aud, chans); count("send");
      const parts = Object.entries(r.by_channel || {}).map(([k, v]) => `${v} by ${k}`);
      if (r.queued) toast.success(`Sending to ${r.queued} recipient${r.queued === 1 ? "" : "s"}${parts.length ? ` (${parts.join(", ")})` : ""}. Delivery starts within 5 minutes.`);
      else toast.message("Saved. Nobody in those groups has an email, Telegram or WhatsApp on file yet.");
      setOpen(false); onSent?.();
    } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const share = async (where) => {
    setBusy(where);
    try {
      const s = await ensureSaved();
      if (where === "copy") { await navigator.clipboard.writeText(`${caption}\n${s.url}`); count("copy"); toast.success("Caption and link copied"); return; }
      if (where === "native") {
        const file = new File([blob], filename, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${caption}\n${s.url}` }); count("share"); return; }
        await downloadBlob(blob, filename); count("download"); toast.success("Image saved. Post it with the copied caption."); await navigator.clipboard.writeText(`${caption}\n${s.url}`).catch(() => {}); return;
      }
      window.open(shareLinks(s.url, caption)[where], "_blank", "noopener"); count(where);
    } catch (e) { if (e?.name !== "AbortError") toast.error(e.message); } finally { setBusy(""); }
  };
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <div className={`relative bg-black/40 ${format === "story" ? "aspect-[9/16]" : format === "square" ? "aspect-square" : "aspect-[4/5]"}`}>
        {src ? <img src={src} alt={slot.title} className="h-full w-full object-contain" /> : <div className="grid h-full place-items-center text-sm text-muted-foreground">{err || <Loader2 className="h-6 w-6 animate-spin" />}</div>}
        {saved[variant] && <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-black">SAVED</span>}
        {isTpl && <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-black text-white">{KIND_LABELS[slot.tpl.kind]}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="line-clamp-2 text-sm font-bold">{slot.title}</p>
        {isTpl && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1">{designsFor(slot.tpl.kind).map(([k, l]) => <button key={k} type="button" onClick={() => setDesign(k)} className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${design === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
            {DEFAULT_TAGLINES[slot.tpl.kind] !== "" && <input value={tagDraft} onChange={(e) => setTagDraft(e.target.value.slice(0, 80))} placeholder={DEFAULT_TAGLINES[slot.tpl.kind]} aria-label="Tagline on the card" className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs" />}
          </div>
        )}
        <div className="mt-auto grid grid-cols-4 gap-1.5">
          <button type="button" disabled={!blob} onClick={async () => { const how = await downloadBlob(blob, filename); if (how !== "cancelled") count("download"); }} className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border" title="Save to phone"><Download className="h-4 w-4" /></button>
          <button type="button" disabled={!blob || !!busy} onClick={() => share("native")} className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border" title="Share">{busy === "native" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}</button>
          <button type="button" disabled={!blob || !!busy} onClick={() => share("copy")} className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border" title="Copy caption and link">{busy === "copy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}</button>
          <button type="button" disabled={!blob} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary font-black text-black" title="Send"><Send className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {[["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["x", "X"], ["facebook", "Facebook"]].map(([k, l]) => <button key={k} type="button" disabled={!blob || !!busy} onClick={() => share(k)} className="rounded-full border border-border px-2.5 py-1 font-bold text-muted-foreground hover:text-foreground">{l}</button>)}
        </div>
        {open && (
          <div className="mt-1 space-y-3 rounded-xl border border-primary/30 bg-primary/[.05] p-3">
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-primary">Send to</p>
              <div className="mt-1.5 space-y-1">{AUDIENCES.map(([k, l, hint]) => <label key={k} className="flex cursor-pointer items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={aud.includes(k)} onChange={(e) => setAud((a) => (e.target.checked ? [...a, k] : a.filter((x) => x !== k)))} /><span><b>{l}</b><span className="block text-muted-foreground">{hint}</span></span></label>)}</div>
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-primary">By</p>
              <div className="mt-1.5 flex flex-wrap gap-3 text-xs">
                {[["email", "Email"], ["telegram", "Telegram"], ["whatsapp", "WhatsApp"]].map(([k, l]) => {
                  const off = channels && channels[k] === false;
                  return <label key={k} className={`flex items-center gap-1.5 ${off ? "opacity-50" : ""}`} title={off ? `${l} delivery is not switched on yet` : ""}><input type="checkbox" disabled={off} checked={!off && chans.includes(k)} onChange={(e) => setChans((c) => (e.target.checked ? [...c, k] : c.filter((x) => x !== k)))} />{l}{off ? " (setup needed)" : ""}</label>;
                })}
              </div>
            </div>
            <label className="block text-[11px] font-black uppercase tracking-widest text-primary">Caption<textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} disabled={!!saved[variant]} className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-xs font-normal normal-case tracking-normal text-foreground" /></label>
            <button type="button" onClick={send} disabled={busy === "send"} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-black text-black">{busy === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send card</button>
          </div>
        )}
      </div>
    </article>
  );
}


/** Palette button swatch: background half and accent half. */
function Swatch({ k, accent }) { const [bg, ac] = paletteSwatch(k, accent); return <span className="h-3.5 w-3.5 overflow-hidden rounded-full border border-black/30" style={{ background: `linear-gradient(135deg, ${bg} 50%, ${ac} 50%)` }} />; }

function SlotGrid({ slots, format, tournamentId, channels, onSent, tpl, palette }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{slots.map((s) => <CardSlot key={`${s.key}-${format}`} slot={s} format={format} tournamentId={tournamentId} channels={channels} onSent={onSent} tpl={tpl} palette={palette} />)}</div>;
}

function AwardNomination({ competition, logo, accent, ...shared }) {
  const { tournamentId } = shared;
  const [subject, setSubject] = useState("player");
  const coaches = subject === "coach";
  const [mode, setMode] = useState("individual");
  const [finalistIds, setFinalistIds] = useState([]);
  const [playerId, setPlayerId] = useState("");
  const [award, setAward] = useState("");
  const [highlight, setHighlight] = useState("");
  const [slot, setSlot] = useState(null);
  const [cutout, setCutout] = useState(null); // { url, name } picked on this device, never uploaded
  useEffect(() => () => { if (cutout?.url) URL.revokeObjectURL(cutout.url); }, [cutout]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["award-nomination-roster", tournamentId, subject],
    staleTime: 60000,
    queryFn: async () => {
      if (coaches) {
        const { data, error } = await supabase.rpc("skor_coach_award_nominees", { p_tournament_id: tournamentId });
        if (error) throw error;
        return { players: data || [], teamNames: new Map((data || []).map((coach) => [coach.team_id, coach.team])) };
      }
      const [players, teams] = await Promise.all([
        readWorkspaceRows(() => supabase.from("tournament_players")
          .select("id,display_name,team_id,position,photo_url,jersey_number,status,registration_status,transferred_out_at,appearances,goals,motm_awards")
          .eq("tournament_id", tournamentId).order("display_name").order("id")),
        readWorkspaceRows(() => supabase.from("teams").select("id,name").eq("tournament_id", tournamentId).order("id")),
      ]);
      const inactive = new Set(["rejected", "removed", "withdrawn", "transferred_out"]);
      return {
        players: players.filter((p) => p.display_name?.trim() && !p.transferred_out_at && !inactive.has(p.status) && !inactive.has(p.registration_status)),
        teamNames: new Map(teams.map((t) => [t.id, t.name])),
      };
    },
  });
  const player = data?.players.find((p) => p.id === playerId);
  const group = mode === "finalists";
  const finalists = finalistIds.map((id) => data?.players.find((p) => p.id === id)).filter(Boolean);
  const selectedCoaches = new Set(finalists.map((p) => p.coach_id));
  const availableFinalists = data?.players.filter((p) => !finalistIds.includes(p.id) && (!coaches || !selectedCoaches.has(p.coach_id)));
  const canGenerate = !!award.trim() && (group ? finalists.length >= 3 && finalists.length <= 6 : !!player);
  const playerLabel = (p) => [p.display_name, data.teamNames.get(p.team_id), coaches ? roleLabel(p.role) : p.jersey_number != null ? `#${p.jersey_number}` : ""].filter(Boolean).join(" · ");
  const makeCard = (e) => {
    e.preventDefault();
    if (!canGenerate) return;
    if (group) {
      const category = award.trim();
      const players = finalists.map((p) => ({ name: p.display_name.trim(), team: data.teamNames.get(p.team_id), photo: p.photo_url }));
      setSlot({
        key: JSON.stringify(["finalists", finalistIds, category, players, competition, logo]),
        kind: "award",
        title: `Finalists · ${category}`,
        caption: `${category} finalists in ${competition}.\n${players.map((p) => [p.name, p.team].filter(Boolean).join(" · ")).join("\n")}\n#SKORAfrica`,
        teamIds: [...new Set(finalists.map((p) => p.team_id).filter(Boolean))],
        playerIds: coaches ? [] : finalists.map((p) => p.id),
        render: (format) => Cards.renderAwardFinalistsCard({ competition, logo, award: category, players, format }),
      });
      return;
    }
    const name = player.display_name.trim();
    const team = data.teamNames.get(player.team_id);
    const category = award.trim();
    const detail = highlight.trim();
    const position = coaches ? roleLabel(player.role) : player.position;
    setSlot({
      key: JSON.stringify([player.id, category, detail, name, team, position, player.photo_url, cutout?.url, competition, logo, accent]),
      kind: "award",
      title: `Nominee · ${category} · ${name}`,
      caption: `${name}${team ? ` of ${team}` : ""} is nominated for ${category} in ${competition}.\n#SKORAfrica`,
      teamIds: player.team_id ? [player.team_id] : [],
      playerIds: coaches ? [] : [player.id],
      render: (format) => Cards.renderAwardNominationCard({
        competition, logo, award: category, name, team, position,
        photo: player.photo_url, cutout: cutout?.url, highlight: detail, accent, format,
        stats: coaches ? null : { appearances: player.appearances, goals: player.goals, motm: player.motm_awards },
      }),
    });
  };
  const field = "rounded-lg border border-border bg-background px-3 py-2";
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <h2 className="text-lg font-black">{group ? "Award finalists card" : "Award nomination card"}</h2>
      <label className="flex flex-wrap items-center gap-2 text-sm">Nominee type
        <select value={subject} onChange={(e) => {
          const next = e.target.value;
          setSubject(next);
          setPlayerId("");
          setFinalistIds([]);
          setAward(next === "coach" ? "Best Coach of the Tournament" : "");
          setHighlight("");
          setSlot(null);
        }} className={field}>
          <option value="player">Player</option>
          <option value="coach">Coach</option>
        </select>
      </label>
      <label className="flex flex-wrap items-center gap-2 text-sm">Card type
        <select value={mode} onChange={(e) => { setMode(e.target.value); setSlot(null); }} className={field}>
          <option value="individual">Individual nominee</option>
          <option value="finalists">Finalists (3–6 {coaches ? "coaches" : "players"})</option>
        </select>
      </label>
      {isLoading ? <p role="status">Loading {coaches ? "coaches" : "registered players"}…</p>
        : error ? <p role="alert">Could not load the competition roster.</p>
        : !data?.players.length ? <p className="text-sm text-muted-foreground">{coaches ? "No approved coach links for this competition." : "No registered players available for this competition."}</p>
        : <form onSubmit={makeCard} className="flex flex-wrap items-end gap-3">
          {group ? <div className="w-full space-y-2">
            <label className="grid max-w-md gap-1 text-sm">Add finalist
              <select value="" disabled={finalistIds.length >= 6} onChange={(e) => {
                const id = e.target.value;
                if (id) setFinalistIds((ids) => ids.includes(id) || ids.length >= 6 ? ids : [...ids, id]);
              }} className={field}>
                <option value="">Select a {subject}</option>
                {availableFinalists.map((p) => <option key={p.id} value={p.id}>{playerLabel(p)}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground" role="status">{finalists.length} selected. Choose 3 to 6 {coaches ? "coaches" : "players"}.</p>
            <ul className="flex flex-wrap gap-2">
              {finalists.map((p) => <li key={p.id}><button type="button" aria-label={`Remove ${p.display_name}`} onClick={() => setFinalistIds((ids) => ids.filter((id) => id !== p.id))} className="rounded-full border border-border px-3 py-1 text-xs">{p.display_name} ×</button></li>)}
            </ul>
          </div> : <label className="grid min-w-0 gap-1 text-sm">{coaches ? "Coach" : "Player"}
            <select required value={playerId} onChange={(e) => { setPlayerId(e.target.value); setCutout(null); }} className={`${field} max-w-full`}>
              <option value="">Select a {subject}</option>
              {data.players.map((p) => <option key={p.id} value={p.id}>{playerLabel(p)}</option>)}
            </select>
          </label>}
          <label className="grid gap-1 text-sm">Award category
            <input required maxLength={72} value={award} onChange={(e) => setAward(e.target.value)} placeholder="Player of the Tournament" className={field} />
          </label>
          {!group && <label className="grid gap-1 text-sm">Highlight (optional)
            <input maxLength={64} value={highlight} onChange={(e) => setHighlight(e.target.value)} placeholder="3 Player of the Match awards" className={field} />
          </label>}
          {!group && <label className="grid gap-1 text-sm">Cut-out photo (optional)
            <input type="file" accept="image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setCutout({ url: URL.createObjectURL(f), name: f.name }); }} className="max-w-[16rem] text-xs file:mr-2 file:rounded-lg file:border file:border-border file:bg-background file:px-3 file:py-2 file:text-sm" />
            {cutout ? <span className="text-xs text-muted-foreground">{cutout.name} · <button type="button" className="font-bold text-primary" onClick={() => setCutout(null)}>Remove</button></span>
              : <span className="max-w-[16rem] text-xs text-muted-foreground">A PNG with the background removed stands out of the gold frame. Phones can do this: hold on the person in the photo, then Share or Save.</span>}
          </label>}
          <button type="submit" disabled={!canGenerate} className="rounded-lg bg-primary px-4 py-2 text-sm font-black text-black disabled:opacity-50">Generate card</button>
        </form>}
      {slot && <SlotGrid slots={[slot]} {...shared} />}
    </section>
  );
}

/** Teams tab (card designs on): pick a team, get its lineups (recent and upcoming matches), squad and schedule cards. */
function TeamsTab({ pack, extras, tpl, ...shared }) {
  const tournamentId = shared.tournamentId;
  const { data: ex, isLoading } = useQuery({ queryKey: ["card-extras", tournamentId], enabled: !!tournamentId, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_extras", { p_tournament_id: tournamentId }); if (error) throw error; return data; } });
  const teams = ex?.teams || [];
  const [teamId, setTeamId] = useState("");
  const team = teams.find((t) => t.id === teamId) || teams[0];
  const slots = useMemo(() => {
    if (!ex || !team) return [];
    const t = { ...(pack?.tournament || {}), competition_slug: extras?.competition_slug }; const ctx = { competition: t.name || "Competition", logo: t.logo, sponsor: extras?.sponsor || null, qr: competitionUrl(t) };
    const byId = Object.fromEntries(teams.map((x) => [x.id, x]));
    const out = [];
    for (const l of (ex.lineups || []).filter((x) => x.team_id === team.id)) {
      const m = (ex.matches || []).find((x) => x.id === l.match_id); if (!m) continue;
      const oppId = m.home_id === team.id ? m.away_id : m.home_id; const opp = byId[oppId] || { id: oppId, name: m.home_id === team.id ? m.away : m.home };
      out.push(lineupSlot(m, team, opp, l.players, ctx, tpl));
    }
    const squad = ex.squads?.[team.id] || [];
    if (squad.length) out.push(squadSlot(team, squad, ctx, tpl));
    const sch = scheduleSlot(team, ex.matches || [], ctx, tpl); if (sch) out.push(sch);
    return out;
  }, [ex, team, teams, pack, extras, tpl]);
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  if (!teams.length) return <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">No teams yet.</div>;
  return (
    <div className="space-y-4">
      <label className="flex flex-wrap items-center gap-2 text-sm">Team<select value={team?.id || ""} onChange={(e) => setTeamId(e.target.value)} className="rounded-lg border border-border bg-card px-2 py-1.5">{teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <span className="text-xs text-muted-foreground">Lineups appear for matches in the last and next two weeks once the team submits them.</span></label>
      {slots.length ? <SlotGrid slots={slots} {...shared} tpl={tpl} /> : <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">No lineup, squad or fixtures for this team yet.</div>}
    </div>
  );
}

function TeamOfWeekTab({ pack, extras, format, tournamentId, channels, onSent }) {
  const dates = pack?.result_dates || [];
  const [end, setEnd] = useState(""); const [days, setDays] = useState(7);
  // Official rounds (the same XI fans see on the Team of the Week page) come first; the rolling window stays as a fallback.
  const [roundNo, setRoundNo] = useState(null);
  const { data: official, isLoading: loadingOfficial } = useQuery({ queryKey: ["totw-official", tournamentId, roundNo], enabled: !!tournamentId,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_totw_public", { p_tournament_id: tournamentId, p_round_no: roundNo, p_session: "card-studio" }); if (error) throw error; return data; } });
  const publishedRounds = (official?.rounds || []).filter((r) => r.status === "published");
  const useOfficial = roundNo !== -1 && publishedRounds.length > 0;
  const officialTotw = useMemo(() => {
    if (!useOfficial || !official?.final?.length) return null;
    return { label: official.round?.label, round_no: official.round?.round_no,
      players: official.final.map((p) => ({ player_id: p.id, name: p.name, team: p.team, team_id: p.team_id, team_logo: p.team_logo, photo: p.photo_url, position: p.slot,
        score: Number(p.detail?.rating ?? p.stats_score ?? 0) })) };
  }, [useOfficial, official]);
  useEffect(() => { if (roundNo == null && official?.round && official.round.status !== "published" && publishedRounds[0]) setRoundNo(publishedRounds[0].round_no); }, [official, roundNo, publishedRounds]);
  const { data: rolling, isLoading: loadingRolling } = useQuery({ queryKey: ["totw", tournamentId, end, days], enabled: !!tournamentId && !useOfficial,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_team_of_week", { p_tournament_id: tournamentId, p_end: end || null, p_days: days }); if (error) throw error; return data; } });
  const totw = useOfficial ? officialTotw : rolling;
  const isLoading = useOfficial ? loadingOfficial : loadingRolling;
  const slot = useMemo(() => slotTeamOfWeek(totw, { ...(pack?.tournament || {}), competition_slug: extras?.competition_slug }, extras?.sponsor || null), [totw, pack, extras]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {publishedRounds.length > 0 && <label className="flex items-center gap-2">Round<select value={useOfficial ? String(official?.round?.round_no ?? "") : "-1"} onChange={(e) => setRoundNo(Number(e.target.value))} className="rounded-lg border border-border bg-card px-2 py-1.5">{publishedRounds.map((r) => <option key={r.round_no} value={r.round_no}>{r.label}</option>)}<option value="-1">Custom date window</option></select></label>}
        {!useOfficial && <label className="flex items-center gap-2">Week ending<select value={end || dates[0] || ""} onChange={(e) => setEnd(e.target.value)} className="rounded-lg border border-border bg-card px-2 py-1.5">{dates.map((d) => <option key={d} value={d}>{niceDate(d)}</option>)}</select></label>}
        {!useOfficial && <label className="flex items-center gap-2">Window<select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-border bg-card px-2 py-1.5"><option value={7}>7 days</option><option value={14}>14 days</option><option value={3}>3 days</option></select></label>}
      </div>
      {isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : !slot ? <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No player records in this window yet.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
          <SlotGrid slots={[slot]} format={format} tournamentId={tournamentId} channels={channels} onSent={onSent} />
          <div className="rounded-2xl border border-border bg-card p-4 text-sm">
            <p className="font-bold">How the XI is picked</p>
            <p className="mt-1 text-muted-foreground">{useOfficial ? "The official Team of the Week for this round, the same XI shown on the competition page." : "Best players by match rating where it is recorded, otherwise by goals, assists, clean sheets and player of the match, placed in a 4-3-3 by registered position. Players with no position fill the gaps."}</p>
            <ol className="mt-3 space-y-1">{(totw?.players || []).map((p, i) => <li key={p.player_id} className="flex justify-between gap-2"><span>{i + 1}. {p.name} <span className="text-muted-foreground">· {p.team} · {p.position}</span></span><b className="text-primary">{p.score}</b></li>)}</ol>
          </div>
        </div>
      )}
    </div>
  );
}

function RecapTab({ extras, format, tournamentId, channels, onSent }) {
  const [slots, setSlots] = useState([]); const [busy, setBusy] = useState("");
  const { data: cand, isLoading } = useQuery({ queryKey: ["recap-candidates", tournamentId], enabled: !!tournamentId,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_season_recap", { p_tournament_id: tournamentId }); if (error) throw error; return data; } });
  const add = async (kind, id) => {
    const key = `${kind}-${id}`; if (slots.some((s) => s._k === key)) return;
    setBusy(key);
    try {
      const { data, error } = await supabase.rpc("skor_season_recap", { p_tournament_id: tournamentId, p_player_id: kind === "p" ? id : null, p_team_id: kind === "c" ? id : null });
      if (error) throw error;
      const slot = kind === "p" ? slotPlayerRecap(data, extras?.sponsor || null) : slotClubRecap(data, extras?.sponsor || null);
      if (slot) setSlots((s) => [{ ...slot, _k: key }, ...s]);
    } catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const addAllClubs = async () => { for (const t of cand?.teams || []) await add("c", t.team_id); };
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-4"><div className="flex items-center justify-between"><p className="font-bold">Clubs</p><button type="button" onClick={addAllClubs} className="text-xs font-bold text-primary">Make all</button></div>
          <div className="mt-2 flex max-h-56 flex-wrap gap-1.5 overflow-auto">{(cand?.teams || []).map((t) => <button key={t.team_id} type="button" onClick={() => add("c", t.team_id)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-bold">{busy === `c-${t.team_id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}{t.name}</button>)}</div></div>
        <div className="rounded-2xl border border-border bg-card p-4"><p className="font-bold">Players</p>
          <div className="mt-2 flex max-h-56 flex-wrap gap-1.5 overflow-auto">{(cand?.players || []).map((p) => <button key={p.player_id} type="button" onClick={() => add("p", p.player_id)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-bold">{busy === `p-${p.player_id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}{p.name}{p.goals ? ` (${p.goals})` : ""}</button>)}</div>
          <p className="mt-2 text-xs text-muted-foreground">Players can also make their own recap from My cards.</p></div>
      </div>
      {slots.length ? <SlotGrid slots={slots} format={format} tournamentId={tournamentId} channels={channels} onSent={onSent} /> : <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">Pick clubs or players above to make their season recap.</p>}
    </div>
  );
}

/**
 * Card Studio panel: every card for one tournament/edition. Used on its own page (/organizer/cards) and embedded in the
 * competition and tournament dashboards. Embedded, it keeps its own sub-tab state so it never touches the dashboard URL.
 */
export function CardStudioPanel({ tournamentId, embedded = false }) {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const isAdmin = ["admin", "super_admin"].includes(user?.role);
  const [localTab, setLocalTab] = useState("results");
  const urlTab = sp.get("tab");
  const tab = embedded ? localTab : TABS.some(([k]) => k === urlTab) || (isAdmin && urlTab === "premium") ? urlTab : "results";
  const [format, setFormat] = useState("post");
  const [rDate, setRDate] = useState(""), [fDate, setFDate] = useState("");
  const qc = useQueryClient();
  useEffect(() => { setRDate(""); setFDate(""); }, [tournamentId]);
  const { data: pack, isLoading } = useQuery({ queryKey: ["share-pack", tournamentId, rDate, fDate], enabled: !!tournamentId, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_share_pack", { p_tournament_id: tournamentId, p_results_date: rDate || null, p_fixtures_date: fDate || null }); if (error) throw error; return data; } });
  const { data: extras } = useQuery({ queryKey: ["share-pack-extras", tournamentId, rDate], enabled: !!tournamentId, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_share_pack_extras", { p_tournament_id: tournamentId, p_results_date: rDate || null }); return error ? {} : data || {}; } });
  const { data: channels } = useQuery({ queryKey: ["delivery-channels"], queryFn: deliveryChannels, staleTime: 600000 });
  const { data: tpl } = useQuery({ queryKey: ["card-templates", tournamentId], enabled: !!tournamentId, staleTime: 60000, refetchInterval: tab === "halftime" ? 30000 : false,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_templates", { p_tournament_id: tournamentId }); return error ? null : data; } });
  const [palette, setPalette] = useState("");
  const pal = palette || tpl?.templates?.palette || "skor";
  const wantEx = !!tpl?.enabled && ["halftime", "knockout", "players"].includes(tab);
  const { data: ex } = useQuery({ queryKey: ["card-extras", tournamentId], enabled: !!tournamentId && wantEx, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_extras", { p_tournament_id: tournamentId }); return error ? null : data; } });
  const { data: leaders } = useQuery({ queryKey: ["card-leaders", tournamentId], enabled: !!tournamentId && !!tpl?.enabled && tab === "players", staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_leaders", { p_tournament_id: tournamentId }); return error ? null : data; } });
  const { data: tr } = useQuery({ queryKey: ["card-transfers", tournamentId], enabled: !!tournamentId && !!tpl?.enabled && tab === "transfers", staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_transfers", { p_tournament_id: tournamentId }); return error ? null : data; } });
  // Group tables live on the current stage; the share pack only has the stage-less league table.
  const { data: shareTable } = useQuery({ queryKey: ["share-table", tournamentId], enabled: !!tournamentId && tab === "tables", staleTime: 60000, retry: 1, queryFn: () => loadShareTable(tournamentId) });
  const packWithTable = useMemo(() => (pack && shareTable?.length ? { ...pack, table: shareTable } : pack), [pack, shareTable]);
  const slots = useMemo(() => buildSlots(tab, packWithTable, extras, tpl, { ex, leaders, tr }), [tab, packWithTable, extras, tpl, ex, leaders, tr]);
  const setTab = (k) => { if (embedded) { setLocalTab(k); return; } const n = new URLSearchParams(sp); n.set("tab", k); setSp(n, { replace: true }); };
  const onSent = () => qc.invalidateQueries({ queryKey: ["share-pack", tournamentId] });
  if (!tournamentId) return <div className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">Create a tournament or season first. Its share cards appear here.</div>;
  const designsOn = !!tpl?.enabled;
  const shared = { format: !designsOn && format === "square" ? "post" : format, tournamentId, channels, onSent, tpl, palette: pal };
  const tabs = [...TABS.filter(([k]) => !["halftime", "teams", "knockout", "transfers"].includes(k) || designsOn), ...(isAdmin ? [["premium", "Premium ★"]] : [])];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[.25em] text-primary">{embedded ? "Share cards" : "Card Studio"}</p>
          {embedded ? <h2 className="font-heading text-3xl">Social cards · {pack?.tournament?.name || ""}</h2> : <h1 className="font-heading text-4xl">{pack?.tournament?.name || "Social cards"}</h1>}
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Ready-made graphics from your official results. Post them, or send them straight to players, club managers and followers by email, Telegram or WhatsApp. Every card links back to your competition on SKOR.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-border bg-card p-1">{(designsOn ? TEMPLATE_FORMATS : Cards.CARD_FORMATS).map(([k, l]) => <button key={k} type="button" onClick={() => setFormat(k)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${format === k ? "bg-primary text-black" : "text-muted-foreground"}`}>{l}</button>)}</div>
          {embedded && <Link to={`/organizer/cards?tournament=${encodeURIComponent(tournamentId)}`} className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-muted-foreground hover:text-foreground">Open full screen</Link>}
        </div>
      </div>
      {channels && !channels.whatsapp && <p className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">WhatsApp delivery is not switched on yet, so cards go by email and Telegram. You can still post to WhatsApp yourself with the WhatsApp button on each card.</p>}
      {(designsOn || (isAdmin && tab === "premium")) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/25 bg-primary/[.04] p-3 text-sm">
          <span className="font-black">Card designs</span><span className="text-xs text-muted-foreground">Pick a design on each card. Colours for all cards:</span>
          <div className="flex flex-wrap gap-1">{PALETTES.map(([k, l]) => <button key={k} type="button" onClick={() => setPalette(k)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${pal === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>
            <Swatch k={k} accent={tpl?.accent} />{l}</button>)}</div>
        </div>
      )}
      <div className="flex gap-2 overflow-x-auto pb-1">{tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${tab === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
      {tab === "results" && (pack?.result_dates || []).length > 0 && <label className="flex items-center gap-2 text-sm">Matchday<select value={rDate || pack?.results_date || ""} onChange={(e) => setRDate(e.target.value)} className="rounded-lg border border-border bg-card px-2 py-1.5">{pack.result_dates.map((d) => <option key={d} value={d}>{niceDate(d)}</option>)}</select></label>}
      {tab === "fixtures" && (pack?.fixture_dates || []).length > 0 && <label className="flex items-center gap-2 text-sm">Matchday<select value={fDate || pack?.fixtures_date || ""} onChange={(e) => setFDate(e.target.value)} className="rounded-lg border border-border bg-card px-2 py-1.5">{pack.fixture_dates.map((d) => <option key={d} value={d}>{niceDate(d)}</option>)}</select></label>}
      {isLoading ? <div className="grid place-items-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        : tab === "sent" ? <div className="space-y-5"><CardUsage tournamentId={tournamentId} /><SentCards cards={pack?.recent_cards || []} /></div>
        : tab === "settings" ? <div className="space-y-6"><CardDesignSettings tournamentId={tournamentId} tpl={tpl} /><CardSettingsPanel tournamentId={tournamentId} channels={channels} /></div>
        : tab === "premium" ? (isAdmin ? <PremiumCardsTab tournamentId={tournamentId} pack={pack} extras={extras} tpl={tpl} palette={pal} /> : null)
        : tab === "teams" ? (designsOn ? <TeamsTab pack={pack} extras={extras} {...shared} /> : null)
        : tab === "totw" ? <TeamOfWeekTab pack={pack} extras={extras} {...shared} />
        : tab === "recap" ? <RecapTab extras={extras} {...shared} />
        : tab === "awards" ? <>
          <AwardNomination key={tournamentId} competition={pack?.tournament?.name || "Competition"} logo={tpl?.logo || pack?.tournament?.logo} accent={tpl?.accent || pack?.tournament?.accent} {...shared} />
          {slots.length > 0 && <SlotGrid slots={slots} {...shared} />}
        </>
        : slots.length === 0 ? <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">{{ knockout: "No knockout fixtures yet. The bracket appears once quarter-finals, semi-finals or a final are created.", halftime: "No match is live right now. Half-time and goal cards appear here while a match is being played.", results: "No results yet. Cards appear here as soon as a match is completed.", fixtures: "No upcoming fixtures.", players: "No goals or player-of-the-match awards recorded yet.", tables: "No table yet.", transfers: tr && !tr.enabled ? "Transfers are not switched on for this competition. Turn them on in the Transfers tab of the competition dashboard." : "No transfer cards yet. Done deals, bids and market values appear here." }[tab]}</div>
        : <SlotGrid slots={slots} {...shared} />}
    </div>
  );
}

/** /organizer/cards?tournament=ID: Card Studio on its own page. */
export default function CardStudio() {
  const [sp] = useSearchParams();
  const tournamentId = sp.get("tournament") || "";
  usePageMeta({ title: "Card Studio | SKOR Africa", description: "Social media cards for your competition.", robots: "noindex, nofollow" });
  if (!tournamentId) return <div className="mx-auto max-w-3xl p-8 text-center"><h1 className="font-heading text-3xl">Card Studio</h1><p className="mt-2 text-muted-foreground">Open Card Studio from your competition dashboard.</p><Link to="/dashboard" className="mt-4 inline-block font-bold text-primary">Go to dashboard</Link></div>;
  return <div className="mx-auto max-w-7xl px-4 py-6"><CardStudioPanel tournamentId={tournamentId} /></div>;
}

function SentCards({ cards }) {
  if (!cards.length) return <div className="rounded-2xl border border-border bg-card p-10 text-center text-muted-foreground">Cards you save or send appear here with their views and shares.</div>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <Link key={c.id} to={`/card/${c.id}`} className="overflow-hidden rounded-2xl border border-border bg-card">
          <img src={c.image_url} alt={c.title} className="aspect-[4/5] w-full object-cover" loading="lazy" />
          <div className="p-3"><p className="line-clamp-1 text-sm font-bold">{c.title}</p><p className="mt-1 flex items-center gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{c.views}</span><span className="inline-flex items-center gap-1"><Share2 className="h-3 w-3" />{c.shares}</span><span className="inline-flex items-center gap-1"><Check className="h-3 w-3" />{c.sent_count} sent</span></p></div>
        </Link>
      ))}
    </div>
  );
}

const ACTION_LABEL = { download: "Saved to phone", share: "Shared", copy: "Link copied", whatsapp: "WhatsApp", telegram: "Telegram", x: "X", facebook: "Facebook", send: "Sent to people" };
const kindLabel = (k) => String(k || "card").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
/** How often this competition's cards are saved and shared (counted from v312). */
function CardUsage({ tournamentId }) {
  const { data, isLoading } = useQuery({ queryKey: ["card-usage", tournamentId], enabled: !!tournamentId, staleTime: 60000, queryFn: () => getCardUsageStats(tournamentId) });
  if (isLoading) return null;
  if (!data?.total) return <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">Card use is counted from now on: every time a card is saved, shared, copied or sent, it shows here.</p>;
  const acts = Object.entries(data.by_action || {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...(data.days || []).map((d) => d.n));
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div><p className="text-3xl font-black">{data.total.toLocaleString()}</p><p className="text-xs text-muted-foreground">times cards were saved or shared</p></div>
        <div><p className="text-xl font-black">{data.week}</p><p className="text-xs text-muted-foreground">in the last 7 days</p></div>
        <div><p className="text-xl font-black">{data.people}</p><p className="text-xs text-muted-foreground">{data.people === 1 ? "person" : "people"}</p></div>
        {data.lineup_button > 0 && <div><p className="text-xl font-black">{data.lineup_button}</p><p className="text-xs text-muted-foreground">from club lineup buttons</p></div>}
      </div>
      {(data.days || []).length > 1 && <div className="mt-4 flex h-14 items-end gap-1" aria-label="Card use over the last 14 days">{data.days.map((d) => <div key={d.day} title={`${d.day}: ${d.n}`} className="flex-1 rounded-t bg-primary/70" style={{ height: `${Math.max(8, (d.n / max) * 100)}%` }} />)}</div>}
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div><p className="mb-1 text-xs font-black uppercase tracking-widest text-primary">How</p>{acts.map(([k, v]) => <p key={k} className="flex justify-between text-sm"><span>{ACTION_LABEL[k] || k}</span><b>{v}</b></p>)}</div>
        <div><p className="mb-1 text-xs font-black uppercase tracking-widest text-primary">Most used cards</p>{(data.by_kind || []).slice(0, 6).map((r) => <p key={r.kind} className="flex justify-between text-sm"><span>{kindLabel(r.kind)}</span><b>{r.n}</b></p>)}</div>
        {(data.by_design || []).length > 0 && <div><p className="mb-1 text-xs font-black uppercase tracking-widest text-primary">Favourite designs</p>{data.by_design.map((r) => <p key={r.design} className="flex justify-between text-sm"><span>{kindLabel(r.design)}</span><b>{r.n}</b></p>)}</div>}
      </div>
    </section>
  );
}
