import OrganizerNavigation from '@/components/organizer/OrganizerNavigation';
import MatchFormatCard from "@/components/competition/MatchFormatCard";
import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Share2, Save, ChevronLeft, Trash2, Bell, BadgeCheck, ClipboardCheck, Globe2, SlidersHorizontal, Trophy, Users, FileText, ShieldCheck } from "lucide-react";

import SettingsBasicData from "@/components/settings/SettingsBasicData";
import SettingsPlanStatus from "@/components/settings/SettingsPlanStatus";
import SettingsTournamentSetup from "@/components/settings/SettingsTournamentSetup";
import SettingsDisclosure from "@/components/settings/SettingsDisclosure";
import SettingsPrintReports from "@/components/settings/SettingsPrintReports";
import SettingsSportSettings from "@/components/settings/SettingsSportSettings";
import SettingsAdvanced from "@/components/settings/SettingsAdvanced";
import SettingsPayment from "@/components/settings/SettingsPayment";
import SettingsRegistrations from "@/components/settings/SettingsRegistrations";
import SettingsPollsVoting from "@/components/settings/SettingsPollsVoting";
import SettingsSponsors from "@/components/sponsors/SettingsSponsors";
import SettingsTelegram from "@/components/settings/SettingsTelegram";
import OfficialAwardsEditor from "@/components/competition/OfficialAwardsEditor";
import { COMPETITION_LIFECYCLE, nextCompetitionStatus, normalizeCompetitionStatus } from "@/lib/competitionLifecycle";

export default function TournamentSettings() {
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("tournament") || urlParams.get("id");
  const { user, isLoadingAuth } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const initialSection = (() => { const h = (window.location.hash || "").replace("#", ""); if (h === "tournament-setup") return "structure"; return ["identity","registration","structure","rules","public","reports","close"].includes(h) ? h : "identity"; })();
  const [activeSection, setActiveSection] = useState(initialSection);
  const [closureReport, setClosureReport] = useState(null);
  const [checkingClosure, setCheckingClosure] = useState(false);
  useEffect(() => {
    const hash = (window.location.hash || "").replace("#", "");
    if (activeSection === "structure" && hash === "tournament-setup") {
      requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (tournament && !form) {
      setForm({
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
        victory_points: tournament.victory_points || 3,
        draw_points: tournament.draw_points || 1,
        defeat_points: tournament.defeat_points || 0,
        suspension_yellow: tournament.suspension_yellow || "no",
        suspension_red: tournament.suspension_red || "1",
        game_count_mode: tournament.game_count_mode || "all",
      });
    }
  }, [tournament]);

  const saveMutation = useMutation({
    mutationFn: (data) => skor.entities.Tournament.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Tournament settings saved!");
      setSaving(false);
    },
    onError: () => {
      toast.error("Failed to save settings.");
      setSaving(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => skor.functions.invoke("deleteTournamentCascade", { tournament_id: id }),
    onSuccess: () => {
      toast.success("Tournament deleted!");
      navigate("/dashboard");
    },
    onError: (err) => {
      toast.error(err?.message || "Failed to delete tournament.");
    },
  });

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await skor.entities.Tournament.update(id, form);
      queryClient.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success("Tournament settings saved!");
    } catch (error) {
      toast.error(error?.message || "Failed to save settings.");
    } finally { setSaving(false); }
  };

  const handleShare = () => {
    const url = `${window.location.origin}/tournament?id=${id}`;
    navigator.clipboard.writeText(url);
    toast.success("Tournament link copied!");
  };

  const handleDelete = () => {
    deleteMutation.mutate();
    setShowDeleteConfirm(false);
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

  const advanceLifecycle = async () => {
    const current = normalizeCompetitionStatus(tournament.status);
    const next = nextCompetitionStatus(current);
    if (!next) return;
    if (next === "Completed" && closureReport?.valid === false) return toast.error("Resolve the closure issues before completing this tournament.");
    if (next === "Completed" && !window.confirm("Complete this tournament and lock its public season as a permanent record?")) return;
    try {
      await skor.entities.Tournament.update(id, { status: next, registration_open: next === "Open" });
      if (tournament?.season_id) {
        await skor.entities.Season.update(tournament.season_id, { status: next });
        queryClient.invalidateQueries({ queryKey: ["linked-season", tournament.season_id] });
      }
      queryClient.invalidateQueries({ queryKey: ["tournament", id] });
      toast.success(`Tournament moved to ${next}.`);
      if (next === "Completed") navigate(`/tournament-reports?tournament=${id}`);
    } catch (error) { toast.error(error?.message || "Could not update tournament stage."); }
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
    { id: "identity", label: "Identity", icon: BadgeCheck, hint: "Name, dates, location and branding" },
    { id: "registration", label: "Registration", icon: Users, hint: "Entry, payments and approvals" },
    { id: "structure", label: "Structure", icon: SlidersHorizontal, hint: "Teams, groups, fixtures and officials" },
    { id: "rules", label: "Rules", icon: Trophy, hint: "Sport rules, points and discipline" },
    { id: "public", label: "Public", icon: Globe2, hint: "Visibility, sponsors and notifications" },
    { id: "reports", label: "Documents & PDFs", icon: FileText, hint: "Official PDFs, print exports and document templates" },
    { id: "close", label: "Close & Archive", icon: ShieldCheck, hint: "Validate, lock and preserve history" },
  ];
  const settingsLabel = "Tournament Settings";
  const settingsDescription = tournament?.season_id
    ? "Operational setup for this season. Season keeps the edition identity, while this tournament controls registration, format, stages, fixtures and match rules."
    : "One authoritative setting for every tournament operation.";
  const dirty = !!tournament && !!form && ["name","slug","description","start_date","end_date","location_city","location_state","is_public","sport","tournament_type","victory_points","draw_points","defeat_points","suspension_yellow","suspension_red","rules","awards"].some(k => JSON.stringify(form[k] ?? null) !== JSON.stringify(tournament[k] ?? null));

  return (
    <div className="mx-auto max-w-6xl px-4 pb-[calc(14rem+env(safe-area-inset-bottom))] pt-6 md:pb-32">
      <OrganizerNavigation/>
      <button onClick={() => window.history.back()} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-5 w-5"/><span className="text-sm">Back</span></button>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">{settingsLabel}</p><h1 className="mt-1 font-heading text-4xl">{tournament.name}</h1><p className="mt-1 text-sm text-muted-foreground">{settingsDescription}</p></div>
        <div className={`rounded-full border px-3 py-1 text-xs font-bold ${dirty ? "border-amber-400/40 bg-amber-400/10 text-amber-300" : "border-primary/30 bg-primary/10 text-primary"}`}>{saving ? "Saving…" : dirty ? "Unsaved changes" : "Saved"}</div>
      </div>

      <SettingsPlanStatus />

      <div className="mt-6 grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="h-fit rounded-2xl border border-border bg-card/70 p-2 lg:sticky lg:top-20">{SECTIONS.map(({id:sectionId,label,icon:Icon,hint})=><button key={sectionId} onClick={()=>{setActiveSection(sectionId); window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}#${sectionId}`)}} className={`mb-1 flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${activeSection===sectionId?"bg-primary text-primary-foreground":"hover:bg-secondary/50"}`}><Icon className="mt-0.5 h-4 w-4 shrink-0"/><span><span className="block text-sm font-black">{label}</span><span className={`mt-0.5 block text-[10px] ${activeSection===sectionId?"text-primary-foreground/65":"text-muted-foreground"}`}>{hint}</span></span></button>)}</aside>

        <main className="min-w-0 space-y-8">
          {activeSection === "identity" && <SettingsBasicData form={form} setForm={setForm} tournamentId={id} />}
          {activeSection === "registration" && <><SettingsRegistrations tournament={tournament}/><SettingsPayment tournamentId={id} organizer_name={tournament.organizer_name}/></>}
          {activeSection === "structure" && <div id="tournament-setup"><SettingsTournamentSetup tournamentId={id} teams={teams} players={players} tournament={tournament}/></div>}
          {activeSection === "rules" && <><MatchFormatCard tournament={tournament}/><SettingsSportSettings form={form} setForm={setForm}/></>}
          {activeSection === "public" && <><SettingsDisclosure form={form} setForm={setForm} tournamentId={id} tournamentName={tournament.name} teams={teams}/><div id="tournament-sponsors"><SettingsSponsors tournamentId={id} tournament={tournament} teams={teams} players={players}/></div><SettingsPollsVoting tournamentId={id} players={players}/><SettingsTelegram tournamentId={id} tournament={tournament}/></>}
          {activeSection === "reports" && <SettingsPrintReports tournament={tournament} teams={teams} players={players}/>}
          {activeSection === "close" && <><section className="rounded-2xl border border-primary/20 bg-card/70 p-5"><p className="text-xs font-black uppercase tracking-widest text-primary">Competition lifecycle</p><div className="mt-4 grid grid-cols-4 gap-2">{COMPETITION_LIFECYCLE.map((stage,index)=>{const currentIndex=COMPETITION_LIFECYCLE.indexOf(normalizeCompetitionStatus(tournament.status));const active=index===currentIndex,done=index<currentIndex;return <div key={stage} className={`rounded-xl border p-3 ${active?'border-primary bg-primary/10':done?'border-white/15 bg-white/[.03]':'border-border opacity-45'}`}><span className="text-[10px] font-black text-muted-foreground">{String(index+1).padStart(2,'0')}</span><p className={active?'font-black text-primary':'font-black'}>{stage}</p></div>})}</div>{nextCompetitionStatus(tournament.status)&&<Button onClick={advanceLifecycle} className="mt-4 w-full bg-primary font-black text-black">Move to {nextCompetitionStatus(tournament.status)}</Button>}{normalizeCompetitionStatus(tournament.status)==='Completed'&&<Button variant="outline" onClick={()=>navigate(`/tournament-reports?tournament=${id}`)} className="mt-4 w-full">Open premium final report</Button>}</section><OfficialAwardsEditor tournamentId={id} /><section className="rounded-2xl border border-border bg-card/70 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Pre-closure validation</p><h2 className="mt-1 font-heading text-2xl">Can this season be archived safely?</h2><p className="mt-1 text-sm text-muted-foreground">Checks incomplete fixtures, unresolved results, awards and historical consistency before records are locked.</p></div><Button onClick={runClosureValidation} disabled={checkingClosure} className="bg-primary text-primary-foreground"><ClipboardCheck className="mr-2 h-4 w-4"/>{checkingClosure?"Checking…":"Run validation"}</Button></div>{closureReport&&<pre className="mt-4 max-h-72 overflow-auto rounded-xl bg-secondary/40 p-4 text-xs whitespace-pre-wrap">{JSON.stringify(closureReport,null,2)}</pre>}</section><SettingsAdvanced tournamentId={id} tournament={tournament}/></>}
        </main>
      </div>

      {showDeleteConfirm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"><div className="max-w-sm rounded-xl border border-border bg-card p-6"><p className="font-semibold">Delete tournament?</p><p className="mb-6 mt-2 text-sm text-muted-foreground">This action cannot be undone.</p><div className="flex gap-3"><Button variant="outline" className="flex-1" onClick={()=>setShowDeleteConfirm(false)}>Cancel</Button><Button variant="destructive" className="flex-1" onClick={handleDelete}>Delete</Button></div></div></div>}

      <div className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 border-t md:bottom-0 border-border bg-background/95 px-4 py-3 backdrop-blur"><div className="mx-auto flex max-w-6xl flex-wrap gap-2"><Button size="sm" variant="outline" onClick={handleCreateMissingStandings}>Fix Standings</Button><Button size="sm" variant="outline" onClick={handleNotifyFollowers} disabled={notifying}><Bell className="mr-1 h-3.5 w-3.5"/>{notifying?"Sending…":"Notify Followers"}</Button><Button variant="outline" className="ml-auto gap-2" onClick={handleShare}><Share2 className="h-4 w-4"/>Share</Button><Button className="gap-2 bg-primary text-primary-foreground font-black" onClick={handleSave} disabled={saving || !dirty}><Save className="h-4 w-4"/>{saving?"Saving…":dirty?"Save Changes":"Saved"}</Button><Button variant="destructive" size="icon" onClick={()=>setShowDeleteConfirm(true)}><Trash2 className="h-4 w-4"/></Button></div></div>
    </div>
  );
}
