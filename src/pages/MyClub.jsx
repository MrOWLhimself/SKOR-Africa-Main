import CoachRequestsTask from "@/components/organizer/CoachRequestsTask";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight, CalendarDays, Check, ChevronRight, ClipboardList, Home, Loader2, Phone, Plus, Search, Settings2,
  Shield, Trophy, UserMinus, UserPlus, Users, X,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import WorkspaceSwitcher from "@/components/workspace/WorkspaceSwitcher";
import {
  addClubPlayer, clubTodos, entryState, fetchClubHub, fetchMyClubs, formRecord, isActivePlayer, lineupHref, lineupState,
  registerHref, resultLetter, updateClubPlayer,
} from "@/lib/clubHub";

const TABS = [
  ["home", "Home", Home],
  ["squad", "Squad", Users],
  ["competitions", "Competitions", Trophy],
  ["matches", "Matches", CalendarDays],
  ["staff", "Staff", Shield],
];
const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward"];
const TONE = {
  good: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  warn: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  bad: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  info: "border-sky-400/30 bg-sky-400/10 text-sky-300",
};
const fmtDate = (d) => {
  if (!d) return "Date TBC";
  const x = new Date(`${d}T00:00:00`);
  return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};
const initials = (s) => String(s || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function MyClub() {
  const { user, isLoadingAuth } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "home";
  const setTab = (k) => { const n = new URLSearchParams(params); n.set("tab", k); setParams(n, { replace: true }); window.scrollTo({ top: 0 }); };

  const clubsQ = useQuery({ queryKey: ["my-clubs", user?.id], queryFn: fetchMyClubs, enabled: !!user?.id });
  const clubs = clubsQ.data || [];
  const clubId = clubs.some((c) => c.id === params.get("club")) ? params.get("club") : clubs[0]?.id;
  const hubQ = useQuery({ queryKey: ["club-hub", clubId], queryFn: () => fetchClubHub(clubId), enabled: !!clubId });
  const hub = hubQ.data;

  if (isLoadingAuth || (user && clubsQ.isLoading)) return <Shell><Skeleton /></Shell>;
  if (!user) return <Shell><Empty icon={Shield} title="Sign in to manage your club" body="Your squad, competitions and lineups live here." action={<Link to="/login?redirect=/my-club" className="btn-lime">Sign in</Link>} /></Shell>;
  if (clubsQ.error) return <Shell><Empty icon={X} title="Could not load your clubs" body={clubsQ.error.message} action={<button type="button" className="btn-lime" onClick={() => clubsQ.refetch()}>Try again</button>} /></Shell>;
  if (!clubs.length) return <Shell><WorkspaceSwitcher /><NoClub /></Shell>;

  const club = hub?.club || clubs.find((c) => c.id === clubId);
  const role = clubs.find((c) => c.id === clubId)?.role;
  return (
    <Shell>
      <WorkspaceSwitcher />
      <Hero club={club} role={role} clubs={clubs} clubId={clubId} onSwitch={(id) => { const n = new URLSearchParams(params); n.set("club", id); setParams(n, { replace: true }); }} hub={hub} />
      <nav className="sticky top-16 z-30 -mx-4 mb-5 border-b border-white/5 bg-background/90 px-4 backdrop-blur-xl sm:mx-0 sm:rounded-2xl sm:border sm:px-2" aria-label="Club sections">
        <div className="flex gap-1 overflow-x-auto py-2 [scrollbar-width:none]">
          {TABS.map(([k, label, Icon]) => (
            <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold transition ${tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}>
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
      </nav>
      {hubQ.isLoading ? <Skeleton /> : hubQ.error ? <Empty icon={X} title="Could not load this club" body={hubQ.error.message} action={<button type="button" className="btn-lime" onClick={() => hubQ.refetch()}>Try again</button>} /> : (
        <>
          {tab === "home" && <HomeTab hub={hub} setTab={setTab} />}
          {tab === "squad" && <SquadTab hub={hub} clubId={clubId} />}
          {tab === "competitions" && <CompetitionsTab hub={hub} />}
          {tab === "matches" && <MatchesTab hub={hub} />}
          {tab === "staff" && <StaffTab hub={hub} clubId={clubId} />}
        </>
      )}
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-background pb-28 pt-4 sm:pt-6">
      <style>{`.btn-lime{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:2.75rem;border-radius:.85rem;padding:0 1.1rem;font-weight:800;font-size:.875rem;background:hsl(var(--primary));color:hsl(var(--primary-foreground))}.btn-lime:disabled{opacity:.5}.btn-ghost{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:2.75rem;border-radius:.85rem;padding:0 1rem;font-weight:700;font-size:.875rem;border:1px solid hsl(var(--border))}.btn-ghost:hover{background:rgba(255,255,255,.04)}`}</style>
      <div className="mx-auto max-w-5xl px-4">{children}</div>
    </div>
  );
}

function Hero({ club, role, clubs, clubId, onSwitch, hub }) {
  const rec = formRecord(hub?.results || []);
  const squad = (hub?.squad || []).filter(isActivePlayer).length;
  const live = (hub?.competitions || []).filter((c) => !["ended", "completed", "archived", "cancelled"].includes(String(c.tournament_status || "").toLowerCase())).length;
  return (
    <header className="relative mb-4 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#122015] via-card to-card p-5 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-black/30 text-xl font-black text-primary sm:h-20 sm:w-20">
          {club?.logo_url ? <img src={club.logo_url} alt="" className="h-full w-full object-cover" /> : initials(club?.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black uppercase tracking-[.2em] text-primary">My club{role ? ` · ${role}` : ""}</p>
          <h1 className="font-heading text-2xl leading-tight tracking-wide sm:text-4xl">{club?.name || "Club"}</h1>
          {clubs.length > 1 && (
            <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><span className="shrink-0">Switch club</span>
              <select value={clubId} onChange={(e) => onSwitch(e.target.value)} className="min-h-9 min-w-0 max-w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground">
                {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {club?.slug && <span className="hidden sm:block"><Link to={`/clubs/${club.slug}`} className="btn-ghost">Public page <ArrowRight className="h-4 w-4" /></Link></span>}
      </div>
      <div className="relative mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Players" value={squad} />
        <Stat label="Live competitions" value={live} />
        <Stat label="Last 10" value={`${rec.W}W ${rec.D}D ${rec.L}L`} small />
      </div>
    </header>
  );
}

const Stat = ({ label, value, small }) => (
  <div className="rounded-2xl border border-white/5 bg-black/20 p-3 sm:p-4">
    <div className={`font-black tabular-nums ${small ? "whitespace-nowrap text-base sm:text-2xl" : "text-2xl sm:text-3xl"}`}>{value}</div>
    <div className="mt-0.5 text-[11px] text-muted-foreground sm:text-xs">{label}</div>
  </div>
);
const Chip = ({ tone = "info", children }) => <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${TONE[tone]}`}>{children}</span>;
const Card = ({ className = "", children }) => <section className={`rounded-3xl border border-border bg-card p-4 sm:p-5 ${className}`}>{children}</section>;
const H2 = ({ children, right }) => <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-base font-black sm:text-lg">{children}</h2>{right}</div>;

function HomeTab({ hub, setTab }) {
  const next = hub.upcoming?.[0];
  const todos = clubTodos(hub);
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        {next ? <NextMatch match={next} /> : (
          <Card><H2>Next match</H2><p className="text-sm text-muted-foreground">No upcoming fixtures. When an organiser schedules your match it shows here, with a button to send your lineup.</p></Card>
        )}
        <Card>
          <H2 right={<button type="button" onClick={() => setTab("matches")} className="text-xs font-bold text-primary">All matches</button>}>Recent results</H2>
          {(hub.results || []).length ? (
            <ul className="divide-y divide-white/5">{hub.results.slice(0, 5).map((r) => <ResultRow key={r.id} r={r} />)}</ul>
          ) : <p className="text-sm text-muted-foreground">No results yet.</p>}
        </Card>
      </div>
      <div className="space-y-4 lg:col-span-2">
        <Card>
          <H2>To do</H2>
          {todos.length ? (
            <ul className="space-y-2">{todos.map((t) => (
              <li key={t.key}>
                {t.href ? (
                  <Link to={t.href} className="flex min-h-12 items-center gap-3 rounded-2xl border border-white/5 bg-white/[.02] px-3 hover:bg-white/[.05]"><Dot tone={t.tone} /><span className="flex-1 text-sm font-semibold">{t.title}</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>
                ) : (
                  <button type="button" onClick={() => setTab(t.tab)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-white/5 bg-white/[.02] px-3 text-left hover:bg-white/[.05]"><Dot tone={t.tone} /><span className="flex-1 text-sm font-semibold">{t.title}</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></button>
                )}
              </li>))}
            </ul>
          ) : <p className="flex items-center gap-2 text-sm text-emerald-300"><Check className="h-4 w-4" />All set. Nothing needs your attention.</p>}
        </Card>
        <Card>
          <H2>Quick actions</H2>
          <div className="grid grid-cols-2 gap-2">
            <QuickAction icon={UserPlus} label="Add player" onClick={() => setTab("squad")} />
            <QuickAction icon={Trophy} label="Join competition" onClick={() => setTab("competitions")} />
            <QuickAction icon={ClipboardList} label="Send lineup" onClick={() => setTab("matches")} />
            <QuickAction icon={Settings2} label="Advanced tools" to="/club-manager-dashboard" />
          </div>
        </Card>
      </div>
    </div>
  );
}
const Dot = ({ tone }) => <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone === "bad" ? "bg-rose-400" : tone === "warn" ? "bg-amber-400" : tone === "good" ? "bg-emerald-400" : "bg-sky-400"}`} />;
function QuickAction({ icon: Icon, label, onClick, to }) {
  const cls = "flex min-h-20 flex-col items-start justify-between rounded-2xl border border-white/5 bg-white/[.02] p-3 text-left text-sm font-bold hover:border-primary/40 hover:bg-primary/5";
  const inner = <><Icon className="h-5 w-5 text-primary" />{label}</>;
  return to ? <Link to={to} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

function NextMatch({ match }) {
  const ls = lineupState(match.lineup_status);
  return (
    <section className="overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/[.12] to-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-black uppercase tracking-[.2em] text-primary">Next match</p>
        <Chip tone={ls.tone}>{ls.label}</Chip>
      </div>
      <h2 className="mt-2 text-2xl font-black leading-tight sm:text-3xl">{match.side === "home" ? "vs" : "@"} {match.opponent || "Opponent TBC"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{[fmtDate(match.match_date), match.match_time?.slice(0, 5), match.venue].filter(Boolean).join(" · ")}</p>
      {match.tournament_name && <p className="mt-0.5 text-xs text-muted-foreground">{match.tournament_name}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={lineupHref(match)} className="btn-lime"><ClipboardList className="h-4 w-4" />{ls.done ? "View lineup" : "Prepare lineup"}</Link>
        <Link to={`/matches/${match.id}`} className="btn-ghost">Match page</Link>
      </div>
    </section>
  );
}

function ResultRow({ r }) {
  const l = resultLetter(r);
  return (
    <li className="flex min-h-12 items-center gap-3 py-2">
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-black ${l === "W" ? "bg-emerald-400/15 text-emerald-300" : l === "L" ? "bg-rose-400/15 text-rose-300" : "bg-white/10 text-foreground"}`}>{l}</span>
      <Link to={`/matches/${r.id}`} className="min-w-0 flex-1 hover:underline">
        <span className="block truncate text-sm font-semibold">{r.side === "home" ? "vs" : "@"} {r.opponent}</span>
        <span className="block truncate text-xs text-muted-foreground">{fmtDate(r.match_date)}{r.tournament_name ? ` · ${r.tournament_name}` : ""}</span>
      </Link>
      <span className="font-mono text-base font-black tabular-nums">{r.goals_for ?? "-"}–{r.goals_against ?? "-"}</span>
    </li>
  );
}

function SquadTab({ hub, clubId }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [showReleased, setShowReleased] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const all = hub.squad || [];
  const active = all.filter(isActivePlayer);
  const released = all.filter((p) => !isActivePlayer(p));
  const list = (showReleased ? released : active).filter((p) => !q || String(p.display_name).toLowerCase().includes(q.toLowerCase()) || String(p.jersey_number ?? "") === q);
  const groups = useMemo(() => {
    const g = new Map(POSITIONS.map((p) => [p, []]));
    g.set("Unassigned", []);
    for (const p of list) { const k = POSITIONS.find((x) => String(p.position || "").toLowerCase().startsWith(x.slice(0, 3).toLowerCase())) || "Unassigned"; g.get(k).push(p); }
    return [...g.entries()].filter(([, v]) => v.length);
  }, [list]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["club-hub", clubId] });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" aria-label="Search squad" className="min-h-11 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus:border-primary/50" />
        </div>
        {hub.can_edit && <button type="button" onClick={() => setAdding(true)} className="btn-lime"><UserPlus className="h-4 w-4" />Add player</button>}
      </div>
      <div className="flex gap-2 text-xs">
        <button type="button" onClick={() => setShowReleased(false)} className={`rounded-full border px-3 py-1.5 font-bold ${!showReleased ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>Active ({active.length})</button>
        <button type="button" onClick={() => setShowReleased(true)} className={`rounded-full border px-3 py-1.5 font-bold ${showReleased ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>Released ({released.length})</button>
      </div>
      {!list.length ? (
        <Empty icon={Users} title={q ? "No player matches that search" : showReleased ? "No released players" : "Your squad is empty"} body={q || showReleased ? "" : "Add players with their WhatsApp number so they get match alerts."} action={!q && !showReleased && hub.can_edit ? <button type="button" className="btn-lime" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add first player</button> : null} />
      ) : groups.map(([pos, players]) => (
        <Card key={pos} className="p-2 sm:p-3">
          <p className="px-2 pb-1 pt-1 text-[11px] font-black uppercase tracking-[.18em] text-muted-foreground">{pos === "Unassigned" ? "No position" : `${pos}s`} · {players.length}</p>
          <ul>{players.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={!hub.can_edit} onClick={() => setEditing(p)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-white/[.04] disabled:cursor-default">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 font-mono text-base font-black text-primary">{p.jersey_number ?? "–"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{p.display_name}</span>
                  <span className="block text-xs text-muted-foreground">{p.appearances || 0} apps · {p.goals || 0} goals</span>
                </span>
                {!p.has_phone && <Chip tone="warn"><Phone className="h-3 w-3" />No WhatsApp</Chip>}
                {hub.can_edit && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              </button>
            </li>))}
          </ul>
        </Card>
      ))}
      <p className="text-center text-xs text-muted-foreground">Uploading a full team sheet or moving players between competitions? Use <Link to="/club-manager-dashboard" className="font-bold text-primary">advanced tools</Link>.</p>
      {adding && <AddPlayerSheet clubId={clubId} onClose={() => setAdding(false)} onDone={refresh} taken={new Set(active.map((p) => p.jersey_number).filter((n) => n != null))} />}
      {editing && <EditPlayerSheet clubId={clubId} player={editing} onClose={() => setEditing(null)} onDone={refresh} />}
    </div>
  );
}

function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-black">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-xl border border-border"><X className="h-4 w-4" /></button></div>
        {children}
      </div>
    </div>
  );
}
const Field = ({ label, hint, children }) => <label className="block"><span className="text-xs font-bold text-muted-foreground">{label}</span><div className="mt-1">{children}</div>{hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}</label>;
const inputCls = "min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus:border-primary/60";

function PositionPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">{POSITIONS.map((p) => (
      <button key={p} type="button" onClick={() => onChange(value === p ? "" : p)} aria-pressed={value === p} className={`min-h-11 rounded-xl border text-xs font-bold ${value === p ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>{p === "Goalkeeper" ? "GK" : p === "Defender" ? "DEF" : p === "Midfielder" ? "MID" : "FWD"}</button>
    ))}</div>
  );
}

function AddPlayerSheet({ clubId, onClose, onDone, taken }) {
  const [form, setForm] = useState({ name: "", phone: "", position: "", jersey: "" });
  const [busy, setBusy] = useState(false);
  const [keepOpen, setKeepOpen] = useState(true);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const clash = form.jersey !== "" && taken.has(Number(form.jersey));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await addClubPlayer(clubId, form);
      toast.success(`${form.name.trim()} added to your squad`);
      onDone();
      if (keepOpen) { setForm({ name: "", phone: "", position: form.position, jersey: "" }); document.getElementById("add-player-name")?.focus(); }
      else onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Add player" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name"><input id="add-player-name" autoFocus value={form.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder="e.g. Tunde Bakare" autoComplete="off" /></Field>
        <Field label="WhatsApp number" hint="Used for match alerts and squad confirmation."><input value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} inputMode="tel" placeholder="0803 123 4567" /></Field>
        <Field label="Position"><PositionPicker value={form.position} onChange={(v) => set("position", v)} /></Field>
        <Field label="Shirt number" hint={clash ? "Another active player already wears this number." : "Optional"}><input value={form.jersey} onChange={(e) => set("jersey", e.target.value.replace(/\D/g, "").slice(0, 2))} className={`${inputCls} ${clash ? "border-amber-400/60" : ""}`} inputMode="numeric" placeholder="10" /></Field>
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={keepOpen} onChange={(e) => setKeepOpen(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />Add another after this one</label>
        <button type="submit" disabled={busy} className="btn-lime w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add to squad</button>
      </form>
    </Sheet>
  );
}

function EditPlayerSheet({ clubId, player, onClose, onDone }) {
  const [jersey, setJersey] = useState(player.jersey_number ?? "");
  const [position, setPosition] = useState(POSITIONS.find((p) => String(player.position || "").toLowerCase().startsWith(p.slice(0, 3).toLowerCase())) || "");
  const [busy, setBusy] = useState(false);
  const active = isActivePlayer(player);
  const save = async (status) => {
    setBusy(true);
    try {
      await updateClubPlayer(clubId, player.id, { jersey, position, status });
      toast.success(status === "released" ? `${player.display_name} released` : status === "active" ? `${player.display_name} restored` : "Saved");
      onDone(); onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={player.display_name} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Shirt number"><input value={jersey} onChange={(e) => setJersey(e.target.value.replace(/\D/g, "").slice(0, 2))} className={inputCls} inputMode="numeric" /></Field>
        <Field label="Position"><PositionPicker value={position} onChange={setPosition} /></Field>
        {!player.has_phone && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">No WhatsApp number on file. Add it from advanced tools so the player gets alerts.</p>}
        <button type="button" disabled={busy} onClick={() => save(null)} className="btn-lime w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Save</button>
        {active ? (
          <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Release ${player.display_name} from the club squad? Competition records stay.`)) save("released"); }} className="btn-ghost w-full text-rose-300"><UserMinus className="h-4 w-4" />Release player</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => save("active")} className="btn-ghost w-full"><UserPlus className="h-4 w-4" />Restore to squad</button>
        )}
        {player.profile_id && <Link to={`/players/${player.profile_id}`} className="block text-center text-xs font-bold text-primary">View public profile</Link>}
      </div>
    </Sheet>
  );
}

function CompetitionsTab({ hub }) {
  const mine = hub.competitions || [];
  const open = hub.open_competitions || [];
  return (
    <div className="space-y-6">
      <div>
        <H2>Your competitions</H2>
        {mine.length ? (
          <div className="grid gap-3 sm:grid-cols-2">{mine.map((c) => {
            const st = entryState(c);
            const ended = ["ended", "completed", "archived"].includes(String(c.tournament_status || "").toLowerCase());
            return (
              <Card key={c.team_id} className="flex flex-col">
                <div className="flex items-start gap-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/5 text-sm font-black text-primary">{c.logo_url ? <img src={c.logo_url} alt="" className="h-full w-full object-cover" /> : <Trophy className="h-5 w-5" />}</div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-black">{c.tournament_name || "Competition"}</h3>
                    <p className="truncate text-xs text-muted-foreground">Entered as {c.team_name}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">{ended ? <Chip tone="info">Finished</Chip> : <Chip tone={st.tone}>{st.label}</Chip>}<Chip tone={Number(c.squad_count) ? "good" : "warn"}>{c.squad_count || 0} registered</Chip></div>
                  </div>
                </div>
                {c.standing && (
                  <div className="mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-black/20 p-2 text-center text-xs">
                    <div><b className="block text-lg">{c.standing.rank ?? "-"}</b>Pos</div>
                    <div><b className="block text-lg">{c.standing.played ?? 0}</b>P</div>
                    <div><b className="block text-lg">{c.standing.won ?? 0}-{c.standing.drawn ?? 0}-{c.standing.lost ?? 0}</b>W-D-L</div>
                    <div><b className="block text-lg text-primary">{c.standing.points ?? 0}</b>Pts</div>
                  </div>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  {c.tournament_slug && <Link to={`/competition/${c.tournament_slug}`} className="btn-ghost flex-1">Open</Link>}
                  {c.tournament_id && Number(c.squad_count) > 0 && <Link to={`/passes?tournament=${encodeURIComponent(c.tournament_id)}&team=${encodeURIComponent(c.team_id)}`} className="btn-ghost flex-1">Passes &amp; cards</Link>}
                  {!ended && <Link to={`/club-manager-dashboard?club=${encodeURIComponent(hub.club?.id || "")}`} className="btn-lime flex-1">Register players</Link>}
                </div>
              </Card>
            );
          })}</div>
        ) : <Card><p className="text-sm text-muted-foreground">You have not entered a competition yet. Pick one below.</p></Card>}
      </div>
      <div>
        <H2>Open for entry</H2>
        {open.length ? (
          <div className="grid gap-3 sm:grid-cols-2">{open.map((t) => (
            <Card key={t.id} className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/5 text-primary">{t.logo_url ? <img src={t.logo_url} alt="" className="h-full w-full object-cover" /> : <Trophy className="h-5 w-5" />}</div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-black">{t.name}</h3>
                <p className="truncate text-xs text-muted-foreground">{[t.start_date ? `Starts ${fmtDate(t.start_date)}` : null, t.city || t.state, Number(t.fee) ? `₦${Number(t.fee).toLocaleString()}` : "Free entry"].filter(Boolean).join(" · ")}</p>
              </div>
              <Link to={registerHref(t)} className="btn-lime shrink-0">Join</Link>
            </Card>
          ))}</div>
        ) : <Card><p className="text-sm text-muted-foreground">No public competitions are taking entries right now.</p></Card>}
      </div>
    </div>
  );
}

function MatchesTab({ hub }) {
  const up = hub.upcoming || [], res = hub.results || [];
  return (
    <div className="space-y-6">
      <div>
        <H2>Upcoming</H2>
        {up.length ? <div className="space-y-2">{up.map((m) => {
          const ls = lineupState(m.lineup_status);
          return (
            <Card key={m.id} className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
              <div className="w-16 shrink-0 text-center"><div className="text-xs font-bold uppercase text-muted-foreground">{fmtDate(m.match_date).split(" ")[0]}</div><div className="text-sm font-black">{fmtDate(m.match_date).split(" ").slice(1).join(" ")}</div><div className="text-xs text-muted-foreground">{m.match_time?.slice(0, 5)}</div></div>
              <div className="min-w-0 flex-1"><p className="truncate font-black">{m.side === "home" ? "vs" : "@"} {m.opponent || "TBC"}</p><p className="truncate text-xs text-muted-foreground">{[m.tournament_name, m.venue].filter(Boolean).join(" · ")}</p></div>
              <Chip tone={ls.tone}>{ls.label}</Chip>
              <Link to={lineupHref(m)} className={ls.done ? "btn-ghost" : "btn-lime"}><ClipboardList className="h-4 w-4" />{ls.done ? "Lineup" : "Prepare"}</Link>
            </Card>
          );
        })}</div> : <Card><p className="text-sm text-muted-foreground">No upcoming fixtures.</p></Card>}
      </div>
      <div>
        <H2>Results</H2>
        {res.length ? <Card className="p-2 sm:p-3"><ul className="divide-y divide-white/5 px-2">{res.map((r) => <ResultRow key={r.id} r={r} />)}</ul></Card> : <Card><p className="text-sm text-muted-foreground">No results yet.</p></Card>}
      </div>
    </div>
  );
}

function StaffTab({ hub, clubId }) {
  const staff = hub.staff || [];
  return (
    <div className="space-y-4">
      <CoachRequestsTask teamIds={(hub.competitions || []).map((c) => c.team_id).filter(Boolean)} showEmpty />
      <Card>
        <H2 right={hub.can_edit ? <Link to={`/club-os?club=${encodeURIComponent(clubId)}`} className="btn-lime"><UserPlus className="h-4 w-4" />Invite</Link> : null}>Staff</H2>
        {hub.club?.manager_name && <div className="mb-2 flex min-h-12 items-center gap-3 rounded-2xl bg-white/[.03] px-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-xs font-black text-primary">{initials(hub.club.manager_name)}</span><span className="flex-1 text-sm font-bold">{hub.club.manager_name}</span><Chip tone="good">Manager</Chip></div>}
        {staff.length ? <ul className="space-y-1">{staff.map((s) => (
          <li key={s.id} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 hover:bg-white/[.03]">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-xs font-black">{initials(s.name || s.email)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{s.name || s.email || "Invited member"}</span>{s.name && s.email && <span className="block truncate text-xs text-muted-foreground">{s.email}</span>}</span>
            <Chip tone={String(s.status).toLowerCase() === "pending" ? "warn" : "info"}>{String(s.status).toLowerCase() === "pending" ? "Invited" : s.role}</Chip>
          </li>))}</ul> : <p className="text-sm text-muted-foreground">No staff added yet. Invite a coach or assistant so they can prepare lineups too.</p>}
      </Card>
      <Card>
        <H2>More club tools</H2>
        <div className="grid gap-2 sm:grid-cols-2">
          {[["Club OS: documents, website, records", "/club-os"], ["Growth and academy", "/club-os/growth"], ["Governance", "/club-os/governance"], ["Commercial and sponsors", "/club-os/commercial"]].map(([l, to]) => (
            <Link key={to} to={to} className="flex min-h-12 items-center justify-between rounded-2xl border border-white/5 px-3 text-sm font-semibold hover:bg-white/[.04]">{l}<ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

function NoClub() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-lg pt-6 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10"><Shield className="h-8 w-8 text-primary" /></div>
      <h1 className="mt-4 font-heading text-3xl">Run your club on SKOR</h1>
      <p className="mt-2 text-sm text-muted-foreground">Manage your squad, enter competitions and send lineups from one place.</p>
      <div className="mt-6 grid gap-3 text-left">
        <button type="button" onClick={() => navigate("/clubs")} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 hover:border-primary/40"><Search className="h-5 w-5 text-primary" /><span className="flex-1"><b className="block text-sm">My club is already on SKOR</b><span className="text-xs text-muted-foreground">Find it and claim it</span></span><ChevronRight className="h-4 w-4" /></button>
        <button type="button" onClick={() => navigate("/register")} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 hover:border-primary/40"><Plus className="h-5 w-5 text-primary" /><span className="flex-1"><b className="block text-sm">Create a new club</b><span className="text-xs text-muted-foreground">Takes about two minutes</span></span><ChevronRight className="h-4 w-4" /></button>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Invited as a coach? Ask your manager to add you with this account’s email.</p>
    </div>
  );
}

function Empty({ icon: Icon, title, body, action }) {
  return (
    <div className="rounded-3xl border border-dashed border-border p-8 text-center">
      <Icon className="mx-auto h-8 w-8 text-muted-foreground" />
      <h2 className="mt-3 font-black">{title}</h2>
      {body && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
function Skeleton() {
  return <div className="space-y-4" aria-busy="true" aria-label="Loading">{[160, 56, 220].map((h, i) => <div key={i} className="animate-pulse rounded-3xl bg-card" style={{ height: h }} />)}</div>;
}
