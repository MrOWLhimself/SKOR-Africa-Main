import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Crown, Loader2, Plus, Search, Shirt, Trophy, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getFantasy, getFantasyLeaderboard, saveFantasyTeam } from "@/lib/fanEngagement";
import { myLeagues } from "@/lib/predictions";
import { SLOTS, SLOT_LABEL, canAdd, formationOf, rulesFrom, rulesText, squadCounts, squadProblems } from "@/lib/fanEngagementRules";
import AlertsNudge from "@/components/notifications/AlertsNudge";
import { SponsorStrip } from "@/components/engagement/EngagementBits";

const roundLabel = (n) => (n < 100000 ? `Round ${n}` : `Week of ${new Date(Date.UTC(2000, 0, 3) + (n - 100000) * 7 * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`);

const short = (n) => { const parts = String(n || "").trim().split(/\s+/); return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : parts[0]; };
function countdown(iso) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Closed";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}

function PitchPlayer({ p, captain, vice, onClick }) {
  return (
    <button type="button" onClick={onClick} className="relative flex w-[4.6rem] flex-col items-center gap-1 sm:w-24">
      <span className="relative grid h-11 w-11 place-items-center rounded-full border-2 border-white/80 bg-[#BFFE00] text-sm font-black text-black shadow-lg sm:h-12 sm:w-12">
        {p.jersey ?? <Shirt className="h-5 w-5" />}
        {(captain || vice) && <span className={`absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full text-[10px] font-black ${captain ? "bg-black text-[#BFFE00]" : "bg-white text-black"}`}>{captain ? "C" : "V"}</span>}
      </span>
      <span className="w-full truncate rounded bg-black/70 px-1 py-0.5 text-center text-[10px] font-bold text-white">{short(p.name)}</span>
      <span className="text-[9px] font-bold text-white/70">{p.points} pts</span>
    </button>
  );
}
function EmptySlot({ slot, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="flex w-[4.6rem] flex-col items-center gap-1 sm:w-24">
      <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-dashed border-white/40 bg-white/10 sm:h-12 sm:w-12"><Plus className="h-5 w-5 text-white/70" /></span>
      <span className="text-[10px] font-bold text-white/60">{slot}</span>
    </button>
  );
}

function Picker({ pool, picked, slot, onSlot, onAdd, onClose, rules }) {
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const teams = useMemo(() => [...new Map(pool.map((p) => [p.team_id, p.team])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), [pool]);
  const list = pool.filter((p) => (!slot || p.slot === slot) && (!team || p.team_id === team) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 120);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label="Choose a player" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border border-white/10 bg-[#0D1310] text-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/10 p-4"><p className="font-black">Add a player</p><button type="button" aria-label="Close" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-white/[.06]"><X className="h-4 w-4" /></button></div>
        <div className="space-y-2 border-b border-white/10 p-3">
          <div className="flex gap-1 overflow-x-auto">{[["", "All"], ...SLOTS.map((s) => [s, s])].map(([k, l]) => <button key={l} type="button" onClick={() => onSlot(k)} className={`min-h-9 shrink-0 rounded-lg px-3 text-xs font-black ${slot === k ? "bg-[#BFFE00] text-black" : "bg-white/[.05] text-white/60"}`}>{l}</button>)}</div>
          <div className="flex gap-2">
            <label className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" /><span className="sr-only">Search players</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="min-h-10 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-sm outline-none focus:border-[#BFFE00]" /></label>
            <select aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)} className="min-h-10 max-w-[45%] rounded-xl border border-white/10 bg-black/30 px-2 text-sm"><option value="">All teams</option>{teams.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          </div>
        </div>
        <ul className="flex-1 divide-y divide-white/5 overflow-y-auto">
          {list.length === 0 && <li className="p-6 text-center text-sm text-white/50">No players match.</li>}
          {list.map((p) => { const why = canAdd(picked, p, rules); return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="grid h-8 w-10 shrink-0 place-items-center rounded-lg bg-white/[.06] text-[10px] font-black text-white/70">{p.slot}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p.jersey ? `#${p.jersey} ` : ""}{p.name}</span><span className="block truncate text-[11px] text-white/45">{p.team} · {p.apps} app{p.apps === 1 ? "" : "s"} · {p.owned_pct}% picked</span>{why && <span className="block text-[10px] text-amber-300/80">{why}</span>}</span>
              <span className="w-10 text-right text-sm font-black tabular-nums">{p.points}</span>
              <button type="button" aria-label={`Add ${p.name}`} disabled={!!why} onClick={() => onAdd(p)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#BFFE00] text-black disabled:bg-white/10 disabled:text-white/30"><Plus className="h-4 w-4" /></button>
            </li>); })}
        </ul>
      </div>
    </div>
  );
}

function Table({ tournamentId, userId }) {
  const [league, setLeague] = useState("");
  const { data: leagues = [] } = useQuery({ queryKey: ["predict-leagues", userId], queryFn: myLeagues, enabled: !!userId, retry: false });
  const { data, isLoading, error } = useQuery({ queryKey: ["fantasy-table", tournamentId, league], queryFn: () => getFantasyLeaderboard({ tournamentId, leagueId: league || null }) });
  return (
    <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-black"><Crown className="h-5 w-5 text-[#BFFE00]" />Table</h2>
        {leagues.length > 0 && <select aria-label="League" value={league} onChange={(e) => setLeague(e.target.value)} className="min-h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm"><option value="">Everyone</option>{leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
      </div>
      {data?.me && <p className="mb-3 rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.07] px-4 py-2.5 text-sm"><b>{data.me.team}</b> · #{data.me.rank} · {data.me.points} pts</p>}
      {isLoading ? <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-[#BFFE00]" /> : error ? <p className="py-6 text-center text-sm text-white/55">{error.message}</p>
        : !data?.rows?.length ? <p className="py-6 text-center text-sm text-white/55">No teams yet. Be the first.</p> : (
          <ol className="divide-y divide-white/5">{data.rows.map((r) => (
            <li key={`${r.rank}-${r.team}`} className={`grid grid-cols-[2rem_1fr_auto] items-center gap-3 py-2.5 ${r.me ? "text-[#BFFE00]" : ""}`}>
              <span className="text-center text-sm font-black text-white/60">{r.rank}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-bold">{r.team}</span><span className="block truncate text-[11px] text-white/45">{r.manager}{r.last_round != null ? ` · last round ${r.last_round}` : ""}</span></span>
              <span className="text-lg font-black tabular-nums">{r.points}</span>
            </li>))}
          </ol>
        )}
      {!leagues.length && userId && <p className="mt-3 text-[11px] text-white/45">Play with friends: create a league on <Link to="/predict?tab=leagues" className="text-[#BFFE00]">SKOR Predict</Link>. The same league code works here.</p>}
    </section>
  );
}

export default function FantasyPage() {
  const { tournamentId } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["fantasy", tournamentId, user?.id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getFantasy(tournamentId), enabled: !!tournamentId });
  const [tab, setTab] = useState("team");
  const [ids, setIds] = useState([]);
  const [captain, setCaptain] = useState(null);
  const [vice, setVice] = useState(null);
  const [name, setName] = useState("");
  const [picker, setPicker] = useState(null); // slot filter or "" when open
  const [focus, setFocus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [, tick] = useState(0);
  usePageMeta(data?.tournament ? { title: `Fantasy · ${data.tournament.name} | SKOR Africa`, description: `Build your fantasy team for ${data.tournament.name} on SKOR Africa.` } : {});
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(i); }, []);
  useEffect(() => {
    if (!data?.team) return;
    setIds(data.team.picks.map((p) => p.player_id));
    setCaptain(data.team.picks.find((p) => p.captain)?.player_id || null);
    setVice(data.team.picks.find((p) => p.vice)?.player_id || null);
    setName(data.team.name);
  }, [data?.team]);

  const pool = data?.players || [];
  const byId = useMemo(() => new Map(pool.map((p) => [p.id, p])), [pool]);
  const picked = ids.map((id) => byId.get(id)).filter(Boolean);
  const open = data?.open_round;
  const editable = !!open && data?.enabled && !!user;
  const rules = rulesFrom(data?.rules);
  const problems = squadProblems(picked, captain, vice, name, rules);
  const savedIds = (data?.team?.picks || []).map((p) => p.player_id).sort().join();
  const dirty = savedIds !== [...ids].sort().join() || captain !== (data?.team?.picks.find((p) => p.captain)?.player_id || null) || vice !== (data?.team?.picks.find((p) => p.vice)?.player_id || null) || name !== (data?.team?.name || "");

  const add = (p) => { setIds((x) => [...x, p.id]); if (squadCounts([...picked, p]).total >= rules.squad) setPicker(null); };
  const remove = (id) => { setIds((x) => x.filter((y) => y !== id)); if (captain === id) setCaptain(null); if (vice === id) setVice(null); setFocus(null); };
  const save = async () => {
    if (problems.length) { toast.error(problems[0]); return; }
    setSaving(true);
    try { await saveFantasyTeam(tournamentId, name.trim(), ids.map((id) => ({ id, captain: id === captain, vice: id === vice }))); toast.success(`Team saved for ${open.label}`); qc.invalidateQueries({ queryKey: key }); }
    catch (e) { toast.error(e.message); } finally { setSaving(false); }
  };

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></div>;
  if (error || !data) return <div className="min-h-screen bg-[#070B08] px-4 py-16 text-center text-white"><p className="text-xl font-black">Fantasy is not available</p><p className="mt-2 text-sm text-white/55">{error?.message || "This competition could not be found."}</p></div>;
  const counts = squadCounts(picked).slots;
  const t = data.tournament;
  return (
    <div className="min-h-screen bg-[#070B08] pb-44 text-white md:pb-28">
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
        <Link to={t.slug ? `/competition/${t.slug}` : "/"} className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />{t.name}</Link>
        <section className="mb-5 rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#0B2C1D,#087A55)] p-5 sm:p-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-1 text-xs font-black text-[#D9FF74]"><Shirt className="h-4 w-4" />SKOR Fantasy</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{data.team?.name || "Build your XI"}</h1>
          <SponsorStrip tournamentId={t.id} feature="fantasy" className="mt-3" />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-black/25 p-2.5"><p className="text-xl font-black tabular-nums">{data.team?.total ?? 0}</p><p className="text-[10px] text-white/60">Points</p></div>
            <div className="rounded-2xl bg-black/25 p-2.5"><p className="text-xl font-black tabular-nums">{data.team?.rank ? `#${data.team.rank}` : "—"}</p><p className="text-[10px] text-white/60">of {data.managers} teams</p></div>
            <div className="rounded-2xl bg-black/25 p-2.5"><p className="flex items-center justify-center gap-1 text-xl font-black tabular-nums"><Clock className="h-4 w-4" />{open ? countdown(open.deadline) : "—"}</p><p className="truncate text-[10px] text-white/60">{open ? `${open.label} deadline` : "No round open"}</p></div>
          </div>
        </section>

        <div className="mb-5 flex gap-1 rounded-2xl border border-white/10 bg-[#0D1310] p-1.5">{[["team", "My team", Shirt], ["points", "Points", Trophy], ["table", "Table", Users]].map(([k, l, Icon]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-black ${tab === k ? "bg-[#BFFE00] text-black" : "text-white/55"}`}><Icon className="h-4 w-4" />{l}</button>)}</div>

        {tab === "team" && (
          <>
            {!user && <p className="mb-4 rounded-2xl border border-white/10 bg-[#0D1310] p-4 text-center text-sm text-white/65"><Link to={`/login?redirect=${encodeURIComponent(`/fantasy/${tournamentId}`)}`} className="font-black text-[#BFFE00]">Sign in</Link> to build and save your team.</p>}
            {!data.enabled && <p className="mb-4 rounded-2xl border border-white/10 p-4 text-center text-sm text-white/60">The organiser has paused fantasy for this competition.</p>}
            {data.enabled && !open && <p className="mb-4 rounded-2xl border border-white/10 p-4 text-center text-sm text-white/60">Changes are closed until the next round is scheduled.</p>}
            {data.team && <AlertsNudge className="mb-3" reason="Get a reminder 2 hours before each fantasy deadline." />}
            {editable && <label className="mb-3 block text-xs font-bold text-white/55">Team name<input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="e.g. Faculty Galacticos" className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-[#0D1310] px-3 text-base text-white outline-none focus:border-[#BFFE00]" /></label>}

            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[repeating-linear-gradient(180deg,#0d5a35_0,#0d5a35_48px,#0f6a3e_48px,#0f6a3e_96px)] px-2 py-5">
              <div aria-hidden="true" className="pointer-events-none absolute inset-3 rounded-2xl border-2 border-white/20"><div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/20" /><div className="absolute inset-x-0 top-1/2 border-t-2 border-white/20" /></div>
              <p className="relative mb-3 text-center text-[11px] font-black text-white/70">{picked.length}/{rules.squad} · {formationOf(picked)}</p>
              {["FWD", "MID", "DEF", "GK"].map((s) => {
                const mine = picked.filter((p) => p.slot === s);
                const empties = editable ? Math.max(0, rules[s][0] - mine.length) + (mine.length < rules[s][1] && picked.length < rules.squad && mine.length >= rules[s][0] ? 1 : 0) : 0;
                return (
                  <div key={s} className="relative mb-4 flex flex-wrap justify-center gap-1.5 sm:gap-3">
                    {mine.map((p) => <PitchPlayer key={p.id} p={p} captain={captain === p.id} vice={vice === p.id} onClick={() => setFocus(p)} />)}
                    {Array.from({ length: Math.min(empties, rules.squad - picked.length) }).map((_, i) => <EmptySlot key={`${s}-${i}`} slot={s} disabled={!editable} onClick={() => setPicker(s)} />)}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-center text-[11px] text-white/45">{rulesText(rules)} · captain scores double. {counts.GK + counts.DEF + counts.MID + counts.FWD < rules.squad && editable ? "Tap + to add." : ""}</p>

            {editable && (
              <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 border-t border-white/10 bg-[#070B08]/95 p-3 backdrop-blur md:bottom-0">
                <div className="mx-auto flex max-w-3xl items-center gap-3">
                  <p className="min-w-0 flex-1 truncate text-xs text-white/60">{problems.length ? problems[0] : dirty ? `Ready to save for ${open.label}` : `Saved for ${open.label}`}</p>
                  <button type="button" onClick={() => setPicker("")} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold">Players</button>
                  <button type="button" onClick={save} disabled={saving || problems.length > 0 || !dirty} className="min-h-11 rounded-xl bg-[#BFFE00] px-5 text-sm font-black text-black disabled:opacity-40">{saving ? "Saving…" : "Save team"}</button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "points" && (
          <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 sm:p-5">
            <h2 className="mb-3 text-lg font-black">Points by round</h2>
            {!data.team?.history?.length ? <p className="py-6 text-center text-sm text-white/55">Points appear after your first round is played.</p> : (
              <ul className="space-y-2">{data.team.history.map((h) => { const max = Math.max(1, ...data.team.history.map((x) => x.points)); return (
                <li key={h.round_no} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3 text-sm"><span className="truncate text-white/60">{roundLabel(h.round_no)}</span><span className="h-2.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-[#BFFE00]" style={{ width: `${Math.max(3, (100 * Math.max(0, h.points)) / max)}%` }} /></span><b className="text-right tabular-nums">{h.points}</b></li>); })}</ul>
            )}
            <details className="mt-5 text-sm text-white/65"><summary className="cursor-pointer font-black text-white">How players score</summary>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2"><li>Played: 1 · 60+ minutes: 2</li><li>Goal: GK/DEF 6 · MID 5 · FWD 4</li><li>Assist: 3</li><li>Clean sheet (60+ min): GK/DEF 4 · MID 1</li><li>Every 2 goals conceded (GK/DEF): −1</li><li>Every 3 saves: 1 · Penalty save: 5</li><li>Penalty miss −2 · Yellow −1 · Red −3 · Own goal −2</li><li>Man of the Match: 3 · Captain: double</li></ul>
            </details>
          </section>
        )}

        {tab === "table" && <Table tournamentId={tournamentId} userId={user?.id} />}
      </div>

      {picker !== null && editable && <Picker pool={pool} picked={picked} slot={picker} onSlot={setPicker} onAdd={add} onClose={() => setPicker(null)} rules={rules} />}
      {focus && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label={focus.name} onClick={() => setFocus(null)}>
          <div className="w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#0D1310] p-5 text-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-lg font-black">{focus.name}</p>
            <p className="text-sm text-white/55">{SLOT_LABEL[focus.slot].replace(/s$/, "")} · {focus.team} · {focus.points} pts · {focus.owned_pct}% picked</p>
            {editable ? (
              <div className="mt-4 grid gap-2">
                <button type="button" onClick={() => { setCaptain(focus.id); if (vice === focus.id) setVice(null); setFocus(null); }} className="min-h-11 rounded-xl bg-[#BFFE00] text-sm font-black text-black">Make captain (double points)</button>
                <button type="button" onClick={() => { setVice(focus.id); if (captain === focus.id) setCaptain(null); setFocus(null); }} className="min-h-11 rounded-xl border border-white/15 text-sm font-bold">Make vice-captain</button>
                <button type="button" onClick={() => remove(focus.id)} className="min-h-11 rounded-xl border border-red-400/30 text-sm font-bold text-red-300">Remove from team</button>
              </div>
            ) : <button type="button" onClick={() => setFocus(null)} className="mt-4 min-h-11 w-full rounded-xl border border-white/15 text-sm font-bold">Close</button>}
          </div>
        </div>
      )}
    </div>
  );
}
