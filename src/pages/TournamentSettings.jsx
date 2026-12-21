import OrganizerNavigation from '@/components/organizer/OrganizerNavigation';
import React, { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Share2, ChevronLeft, ChevronDown, Bell, BadgeCheck, ClipboardCheck, Globe2, Wrench, Users, FileText, Loader2 } from "lucide-react";

import SettingsBasicData from "@/components/settings/SettingsBasicData";
import SettingsPlanStatus from "@/components/settings/SettingsPlanStatus";
import TournamentControlCard from "@/components/organizer/TournamentControlCard";

const MatchFormatCard = React.lazy(() => import("@/components/competition/MatchFormatCard"));
const SettingsTournamentSetup = React.lazy(() => import("@/components/settings/SettingsTournamentSetup"));
const SettingsDisclosure = React.lazy(() => import("@/components/settings/SettingsDisclosure"));
const SettingsPrintReports = React.lazy(() => import("@/components/settings/SettingsPrintReports"));
const SettingsSportSettings = React.lazy(() => import("@/components/settings/SettingsSportSettings"));
const SettingsAdvanced = React.lazy(() => import("@/components/settings/SettingsAdvanced"));
const SettingsPayment = React.lazy(() => import("@/components/settings/SettingsPayment"));
const SettingsRegistrations = React.lazy(() => import("@/components/settings/SettingsRegistrations"));
const SettingsTelegram = React.lazy(() => import("@/components/settings/SettingsTelegram"));

const FORMAT_HASHES = ["format", "structure", "tournament-setup"];
// Old links (#identity, #registration, #structure, #close ...) still land in the right place.
function sectionForHash(hash) {
  if (["competition", "identity", "rules", ...FORMAT_HASHES].includes(hash)) return "competition";
  if (["entry", "registration"].includes(hash)) return "entry";
  if (hash === "public" || hash === "tournament-sponsors") return "public";
  if (hash === "reports") return "reports";
  if (["advanced", "close"].includes(hash)) return "advanced";
  return "competition";
}

function Fold({ id, title, hint, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className="overflow-hidden rounded-2xl border border-border bg-card/70">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
        <span><span className="block font-heading text-xl">{title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span></span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-6 border-t border-border px-1 pb-1 pt-4 sm:px-3">{children}</div>}
    </section>
  );
}

function ClosureSummary({ report }) {
  const ok = report && report.valid !== false && report.can_close !== false && !report.error;
  const issues = [report?.error, ...(Array.isArray(report?.issues) ? report.issues : []), ...(Array.isArray(report?.errors) ? report.errors : []), ...(Array.isArray(report?.warnings) ? report.warnings : [])]
    .filter(Boolean).map(x => typeof x === "string" ? x : x.message || x.detail || x.code || JSON.stringify(x));
  return (
    <div className={`mt-4 rounded-xl border p-4 text-sm ${ok ? "border-primary/30 bg-primary/5" : "border-amber-400/30 bg-amber-400/5"}`}>
      <p className="font-bold">{ok ? "Everything checks out. You can move to Completed." : "Not ready yet"}</p>
      {issues.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{issues.slice(0, 12).map((x, i) => <li key={i}>{x}</li>)}</ul>}
    </div>
  );
}

export default function TournamentSettings() {
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("tournament") || urlParams.get("id");
  const { user, isLoadingAuth } = useAuth();
  const queryClient = useQueryClient();
  const initialHash = (window.location.hash || "").replace("#", "");
  const initialSection = sectionForHash(initialHash);
  const [activeSection, setActiveSection] = useState(initialSection);
  const [closureReport, setClosureReport] = useState(null);
  const [checkingClosure, setCheckingClosure] = useState(false);
  useEffect(() => {
    const hash = (window.location.hash || "").replace("#", "");
    if (activeSection === "competition" && FORMAT_HASHES.includes(hash)) {
      requestAnimationFrame(() => document.getElementById("format")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }, [activeSection]);


  const { data: tournament, isLoading } = useQuery({
    queryKey: ["tournament", id],
    queryFn: () => skor.entities.Tournament.get(id),
    enabled: !!id,
  });
  // Same organiser rule as the database (creator, competition admins, moderators, platform admins).
  const { data: canManage, isLoading: checkingAccess } = useQuery({
    queryKey: ["can-manage-tournament", id, user?.id],
    queryFn: async () => { const { data, error } = await skor.supabase.rpc("skor_can_manage_tournament", { p_tournament_id: id }); if (error) throw error; return data === true; },
    enabled: !!id && !!user?.id,
    staleTime: 60000,
  });

  const { data: linkedSeason } = useQuery({
    queryKey: ["linked-season", tournament?.season_id],
    queryFn: () => skor.entities.Season.get(tournament.season_id),
    enabled: !!tournament?.season_id,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["tournament-teams", id],
    queryFn: () => skor.entities.Team.filter({ tournament_id: id }),
    enabled: !!id,
  });

  const { data: players = [] } = useQuery({
    queryKey: ["tournament-players", id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: id }),
    enabled: !!id,
  });

  const [form, setForm] = useState(null);
  const [savedForm, setSavedForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (tournament && !form) {
      const initial = {
        name: tournament.name || "",
        slug: tournament.slug || "",
        description: tournament.description || "",
        start_date: tournament.start_date || "",
        end_date: tournament.end_date || "",
        location_city: tournament.location_city || "",
        location_state: tournament.location_state || "",
        is_public: tournament.is_public !== false,
        allow_fan_posts: tournament.allow_fan_posts !== false,
        allow_comments: tournament.allow_comments !== false,
        sport: tournament.sport || "",
        tournament_type: tournament.tournament_type || "",
        banner_url: tournament.banner_url || "",
        accent_color: tournament.accent_color || "#BFFE00",
        rules: tournament.rules || "",
        awards: tournament.awards || "",
        contacts_info: tournament.contacts_info || "",
        attachments: Array.isArray(tournament.attachments) ? tournament.attachments : [],
        // ?? keeps a deliberate 0 (e.g. no points for a draw) instead of turning it back into the default.
        victory_points: tournament.victory_points ?? 3,
        draw_points: tournament.draw_points ?? 1,
        defeat_points: tournament.defeat_points ?? 0,
        suspension_yellow: tournament.suspension_yellow || "no",
        suspension_red: tournament.suspension_red || "1",
      };
      setForm(initial);
      setSavedForm(initial);
    }
  }, [tournament]);

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await skor.entities.Tournament.update(id, form);
      // New points for a win, draw or defeat apply to the table straight away, not only after the next result.
      const pointsChanged = ["victory_points", "draw_points", "defeat_points"].some(k => Number(form[k]) !== Number(savedForm?.[k]));
      setSavedForm(form);
      queryClient.invalidateQueries({ queryKey: ["tournament", id] });
      if (pointsChanged) {
        const { error: recalcError } = await skor.supabase.rpc("recalculate_tournament_standings", { p_tournament_id: id, p_reason: "points_settings_changed" });
        if (recalcError) toast.warning("Settings saved, but the table could not be updated yet. Use Repair standings under Advanced.");
        else { queryClient.invalidateQueries(); toast.success("Settings saved and the table updated with the new points."); return; }
      }
      toast.success("Tournament settings saved!");
    } catch (error) {
      toast.error(error?.message || "Failed to save settings.");
    } finally { setSaving(false); }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/tournament?id=${id}`;
    try {
      if (navigator.share) await navigator.share({ title: tournament?.name || "Tournament", url });
      else { await navigator.clipboard.writeText(url); toast.success("Tournament link copied"); }
    } catch (error) { if (error?.name !== "AbortError") toast.error("Could not share the link"); }
  };

  const [notifying, setNotifying] = useState(false);

  const handleNotifyFollowers = async () => {
    const message = window.prompt("Write the Telegram update to send to tournament followers", tournament?.name ? `${tournament.name} update:` : "Tournament update:");
    if (!message?.trim()) return;
    setNotifying(true);
    try {
      const { supabase } = await import("@/lib/supabase");
      const { data, error } = await supabase.functions.invoke("telegram-broadcast", {
        body: { tournament_id: id, text: message.trim(), notification_type: "general" },
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || "Broadcast failed");
      toast.success(`Telegram update sent to ${data?.notified ?? data?.sent ?? 0} follower(s)`);
    } catch (e) {
      toast.error(e?.message || "Failed to notify followers");
    } finally {
      setNotifying(false);
    }
  };

  const handleCreateMissingStandings = async () => {
    try {
      const allTeams = await skor.entities.Team.filter({ tournament_id: id });
      let createdCount = 0;

      if (allTeams.length === 0) {
        toast.info("No teams found in this tournament.");
        return;
      }

      for (const team of allTeams) {
        const existing = await skor.entities.Standing.filter({ tournament_id: id, team_id: team.id });
        if (existing.length === 0) {
          await skor.entities.Standing.create({
            tournament_id: id,
            team_id: team.id,
            team_name: team.name,
            played: 0,
            won: 0,
            drawn: 0,
            lost: 0,
            goals_for: 0,
            goals_against: 0,
            goal_difference: 0,
            points: 0,
          });
          createdCount++;
        }
      }

      if (createdCount === 0) {
        toast.info("All teams already have standing records.");
      } else {
        toast.success(`Created ${createdCount} missing Standing record${createdCount !== 1 ? 's' : ''}.`);
      }
      queryClient.invalidateQueries({ queryKey: ["tournament-standings", id] });
    } catch (error) {
      console.error("Standings error:", error);
      toast.error("Failed to create standings: " + error.message);
    }
  };


  const runClosureValidation = async () => {
    setCheckingClosure(true);
    try {
      const result = await skor.functions.invoke("validateTournamentClosure", { tournament_id: id });
      const data = result?.data || result;
      setClosureReport(data);
      if (data?.valid === false || data?.can_close === false) toast.error("Tournament still has closure issues");
      else toast.success("Closure validation complete");
    } catch (e) {
      setClosureReport({ valid: false, error: e?.message || "Validation unavailable" });
      toast.error(e?.message || "Could not validate tournament closure");
    } finally { setCheckingClosure(false); }
  };

  if (!id) return <Navigate to="/dashboard" replace />;

  const isOrganizer = Boolean(user && tournament && (
    canManage === true ||
    user.id === tournament.created_by ||
    user.id === tournament.created_by_id ||
    (user.email && tournament.created_by && user.email.toLowerCase() === tournament.created_by.toLowerCase()) ||
    ["admin", "super_admin"].includes(String(user.role || "").toLowerCase())
  ));

  // Wait for sign-in and the access check before deciding; redirecting early sent organisers back to the overview.
  if (isLoading || isLoadingAuth || (user?.id && checkingAccess)) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (tournament && !isOrganizer) return <Navigate to="/dashboard" replace />;

  if (!form) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const SECTIONS = [
    { id: "competition", label: "Competition", icon: BadgeCheck, hint: "Name, dates, venue, branding, rules, points and format" },
    { id: "entry", label: "Entry & fees", icon: Users, hint: "Registration link, who can enter, entry fee and payout" },
    { id: "public", label: "Public page", icon: Globe2, hint: "What fans see, name format, Telegram updates" },
    { id: "reports", label: "Documents", icon: FileText, hint: "PDF templates, letterhead and print exports" },
  ];
  const ADVANCED = { id: "advanced", label: "Advanced", icon: Wrench, hint: "Repair standings, closing checks, embeds, delete" };
  const settingsDescription = "Things you set once. Day-to-day work (teams, fixtures, sponsors, award winners) lives in the competition workspace.";
  // Compare with the form as it was loaded (or last saved), so empty database fields do not count as changes.
  const dirty = !!form && !!savedForm && JSON.stringify(form) !== JSON.stringify(savedForm);
  const go = (sectionId) => { setActiveSection(sectionId); window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${sectionId}`); };
  const NavButton = ({ item, mobile }) => {
    const Icon = item.icon; const active = activeSection === item.id;
    return mobile
      ? <button type="button" onClick={() => go(item.id)} aria-current={active ? "page" : undefined} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold transition ${active ? "border-primary bg-primary text-primary-foreground" : "border-white/10 bg-card/70 text-foreground/80"}`}><Icon className="h-4 w-4" />{item.label}</button>
      : <button type="button" onClick={() => go(item.id)} aria-current={active ? "page" : undefined} className={`mb-1 flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${active ? "bg-primary text-primary-foreground" : "hover:bg-secondary/50"}`}><Icon className="mt-0.5 h-4 w-4 shrink-0" /><span><span className="block text-sm font-black">{item.label}</span><span className={`mt-0.5 block text-[11px] ${active ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{item.hint}</span></span></button>;
  };

  return (
    <div className={`mx-auto max-w-6xl px-4 pt-6 ${dirty || saving ? "pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-28" : "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12"}`}>
      <OrganizerNavigation/>
      <button onClick={() => window.history.back()} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-5 w-5"/><span className="text-sm">Back</span></button>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">Settings</p><h1 className="mt-1 truncate font-heading text-3xl sm:text-4xl">{tournament.name}</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">{settingsDescription}</p></div>
        <Button variant="outline" size="sm" className="shrink-0 gap-1.5 rounded-full" onClick={handleShare}><Share2 className="h-4 w-4"/>Share</Button>
      </div>

      <TournamentControlCard tournament={tournament} teams={teams} />
      <div className="mt-4"><SettingsPlanStatus /></div>

      <nav aria-label="Settings sections" className="sticky top-14 z-20 -mx-4 mt-5 flex gap-2 overflow-x-auto bg-background/90 px-4 py-2 backdrop-blur [scrollbar-width:none] lg:hidden">{[...SECTIONS, ADVANCED].map(item => <NavButton key={item.id} item={item} mobile />)}</nav>

      <div className="mt-4 grid gap-6 lg:mt-6 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="hidden h-fit rounded-2xl border border-border bg-card/70 p-2 lg:sticky lg:top-20 lg:block">
          {SECTIONS.map(item => <NavButton key={item.id} item={item} />)}
          <div className="mt-2 border-t border-border pt-2"><NavButton item={ADVANCED} /></div>
        </aside>

        <main className="min-w-0 space-y-6">
          <React.Suspense fallback={<div role="status" className="py-16 text-center text-sm text-muted-foreground">Loading…</div>}>
          {activeSection === "competition" && <>
            <SettingsBasicData form={form} setForm={setForm} tournamentId={id} />
            <Fold title="Match format, points and discipline" hint="Match length, points for a win or draw, card suspensions" defaultOpen={initialHash === "rules"}>
              <MatchFormatCard tournament={tournament}/><SettingsSportSettings form={form} setForm={setForm}/>
            </Fold>
            <Fold id="format" title="Groups, table and squads" hint="Number of groups, tiebreakers, highlighted places, player limit" defaultOpen={FORMAT_HASHES.includes(initialHash)}>
              <SettingsTournamentSetup tournamentId={id} teams={teams} players={players} tournament={tournament}/>
            </Fold>
          </>}
          {activeSection === "entry" && <><SettingsRegistrations tournament={tournament}/><SettingsPayment tournamentId={id} organizer_name={tournament.organizer_name}/></>}
          {activeSection === "public" && <>
            <SettingsDisclosure form={form} setForm={setForm} tournamentId={id} tournamentName={tournament.name} teams={teams}/>
            <SettingsTelegram tournamentId={id} tournament={tournament}/>
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/70 p-5"><div><h2 className="font-heading text-xl">Notify followers</h2><p className="mt-1 text-sm text-muted-foreground">Send a Telegram update to everyone following this tournament.</p></div><Button variant="outline" onClick={handleNotifyFollowers} disabled={notifying}><Bell className="mr-1.5 h-4 w-4"/>{notifying ? "Sending…" : "Write an update"}</Button></section>
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Sponsors and polls are now in the competition workspace under <b>Publicity</b>.</p>
          </>}
          {activeSection === "reports" && <SettingsPrintReports tournament={tournament} teams={teams} players={players}/>}
          {activeSection === "advanced" && <>
            <section className="rounded-2xl border border-border bg-card/70 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-heading text-xl">Repair standings</h2><p className="mt-1 text-sm text-muted-foreground">Adds a table row for any team that is missing one. Existing results are not changed.</p></div><Button variant="outline" onClick={handleCreateMissingStandings}>Repair standings</Button></div></section>
            <section className="rounded-2xl border border-border bg-card/70 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-heading text-xl">Ready to complete?</h2><p className="mt-1 text-sm text-muted-foreground">Checks unfinished fixtures, unconfirmed results and award winners. The same check runs when you press “Move to Completed”.</p></div><Button onClick={runClosureValidation} disabled={checkingClosure} variant="outline"><ClipboardCheck className="mr-2 h-4 w-4"/>{checkingClosure?"Checking…":"Run check"}</Button></div>{closureReport&&<ClosureSummary report={closureReport}/>}</section>
            <SettingsAdvanced tournamentId={id} tournament={tournament}/>
          </>}
          </React.Suspense>
        </main>
      </div>

      {(dirty || saving) && <div role="region" aria-label="Unsaved changes" className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 md:bottom-4 md:left-auto md:right-6 md:w-[420px]"><div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-[#141a08]/95 px-4 py-2.5 shadow-2xl backdrop-blur"><span className="flex items-center gap-2 text-sm text-[#d9ff74]"><span className="h-2 w-2 rounded-full bg-primary" />{saving ? "Saving…" : "You have unsaved changes"}</span><Button size="sm" className="rounded-xl bg-primary px-5 font-black text-primary-foreground" onClick={handleSave} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : "Save"}</Button></div></div>}
    </div>
  );
}
