import { playerContact } from "@/lib/newsletterAudience";
import { withPlayerContacts } from "@/lib/playerContacts";
import { readWorkspaceRows } from "@/lib/competitionWorkspace";
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Download, Eye, LayoutDashboard, Link2, ShieldCheck, UserRound } from "lucide-react";

const clean = (value) => String(value || "").trim().toLowerCase();

function publicPlayerPath(profile) {
  return profile.public_slug ? `/athlete/${encodeURIComponent(profile.public_slug)}` : `/player?id=${encodeURIComponent(profile.id)}`;
}

export default function AdminPlayers() {
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  const { data: profiles = [], isLoading } = useQuery({ queryKey: ["admin-player-profiles"], queryFn: () => readWorkspaceRows(() => skor.supabase.from("player_profiles").select("*").order("id")) });
  const { data: registrations = [] } = useQuery({ queryKey: ["admin-player-registrations"], queryFn: () => readWorkspaceRows(()=>skor.supabase.from("tournament_players").select("*").order("id")).then((rows) => withPlayerContacts("tournament_players", rows)).then((rows) => withPlayerContacts("tournament_players", rows)) });
  const { data: teams = [] } = useQuery({ queryKey: ["admin-teams-player-directory"], queryFn: () => readWorkspaceRows(() => skor.supabase.from("teams").select("*").order("id")) });
  const { data: tournaments = [] } = useQuery({ queryKey: ["admin-tournaments-player-directory"], queryFn: () => readWorkspaceRows(() => skor.supabase.from("tournaments").select("*").order("id")) });

  const { data: accounts = [], error: contactError } = useQuery({ queryKey: ["admin-player-contact-accounts"], queryFn: () => readWorkspaceRows(() => skor.supabase.from("app_users").select("id,email").order("id")) });
  const teamMap = useMemo(() => Object.fromEntries(teams.map((team) => [team.id, team.name])), [teams]);
  const tournamentMap = useMemo(() => Object.fromEntries(tournaments.map((item) => [item.id, item.name])), [tournaments]);
  const registrationsByProfile = useMemo(() => {
    const map = {};
    registrations.forEach((record) => {
      if (record.profile_id) (map[record.profile_id] ||= []).push(record);
    });
    return map;
  }, [registrations]);

  const allPlayerRows = useMemo(() => {
    const profileRows = profiles.map((profile) => ({
      key: `profile-${profile.id}`,
      kind: "profile",
      profile,
      records: registrationsByProfile[profile.id] || [],
      contact: playerContact(profile, registrationsByProfile[profile.id] || [], accounts),
    }));
    const unlinkedRows = registrations
      .filter((record) => !record.profile_id || !profiles.some((profile) => String(profile.id) === String(record.profile_id)))
      .map((record) => ({ key: `registration-${record.id}`, kind: "registration", profile: null, records: [record], record, contact: playerContact({ id: record.profile_id || record.id, user_id: record.claimed_by_user_id || record.user_id }, [{ ...record, profile_id: record.profile_id || record.id }], accounts) }));
    return [...profileRows, ...unlinkedRows];
  }, [profiles, registrations, registrationsByProfile, accounts]);

  const filtered = useMemo(() => {
    const query = clean(search);
    return allPlayerRows.filter((row) => {
      const profile = row.profile;
      const record = row.record;
      if (visibility === "profile" && row.kind !== "profile") return false;
      if (visibility === "unlinked" && row.kind !== "registration") return false;
      if (visibility === "public" && (row.kind !== "profile" || profile.is_public === false)) return false;
      if (visibility === "private" && (row.kind !== "profile" || profile.is_public !== false)) return false;
      if (!query) return true;
      return [profile?.full_name, row.contact?.email, profile?.skor_id, profile?.primary_position, profile?.current_club, record?.display_name, record?.player_email, record?.position, ...row.records.flatMap((item) => [item.display_name, teamMap[item.team_id], tournamentMap[item.tournament_id]])].map(clean).join(" ").includes(query);
    });
  }, [allPlayerRows, search, teamMap, tournamentMap, visibility]);

  const exportCSV = () => {
    const rows = [["Player", "SKOR ID", "Email", "Position", "Club or team", "Profile status", "Tournament records"], ...filtered.map((row) => {
      const profile = row.profile;
      const record = row.record;
      return [profile?.full_name || record?.display_name || "", profile?.skor_id || profile?.unique_code || "", row.contact?.email || record?.player_email || "", profile?.primary_position || record?.position || "", profile?.current_club || teamMap[row.contact?.team_id || record?.team_id] || "", row.kind === "profile" ? (profile.is_public === false ? "Private profile" : "Public profile") : "No permanent profile", row.records.length];
    })];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "skor-player-profiles.csv"; anchor.click(); URL.revokeObjectURL(url);
  };

  return <div className="space-y-5">
    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5"><div className="flex items-start gap-3"><div className="rounded-xl bg-primary p-2 text-black"><ShieldCheck className="h-5 w-5" /></div><div><h2 className="font-heading text-2xl">Complete Player Register</h2><p className="mt-1 max-w-3xl text-sm text-muted-foreground">Every player on a tournament list appears here, whether the player already has a permanent public profile or still needs one.</p></div></div></div>
    <div className="flex flex-wrap gap-3"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, SKOR ID, club, team or competition" className="bg-secondary pl-9" /></div><select value={visibility} onChange={(event) => setVisibility(event.target.value)} className="rounded-md border border-border bg-secondary px-3 text-sm"><option value="all">All players</option><option value="profile">Has profile</option><option value="unlinked">No profile</option><option value="public">Public profile</option><option value="private">Private profile</option></select><Button size="sm" variant="outline" onClick={exportCSV} className="gap-2"><Download className="h-4 w-4" /> Export</Button></div>
    <div className="grid gap-3 sm:grid-cols-4"><div className="rounded-xl border border-border/60 bg-card p-4"><p className="text-xs uppercase tracking-widest text-muted-foreground">All listed players</p><p className="mt-1 font-heading text-3xl">{allPlayerRows.length}</p></div><div className="rounded-xl border border-border/60 bg-card p-4"><p className="text-xs uppercase tracking-widest text-muted-foreground">Permanent profiles</p><p className="mt-1 font-heading text-3xl text-primary">{profiles.length}</p></div><div className="rounded-xl border border-orange-400/20 bg-card p-4"><p className="text-xs uppercase tracking-widest text-muted-foreground">Need profiles</p><p className="mt-1 font-heading text-3xl text-orange-300">{allPlayerRows.filter((row) => row.kind === "registration").length}</p></div><div className="rounded-xl border border-border/60 bg-card p-4"><p className="text-xs uppercase tracking-widest text-muted-foreground">Tournament records</p><p className="mt-1 font-heading text-3xl">{registrations.length}</p></div></div>
    <div className="overflow-hidden rounded-xl border border-border/50"><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-secondary/60"><tr><th className="px-4 py-3 text-left font-medium text-muted-foreground">Permanent player</th><th className="px-4 py-3 text-left font-medium text-muted-foreground">Football identity</th><th className="px-4 py-3 text-left font-medium text-muted-foreground">Connected records</th><th className="px-4 py-3 text-left font-medium text-muted-foreground">Status</th><th className="px-4 py-3 text-right font-medium text-muted-foreground">Direct access</th></tr></thead><tbody className="divide-y divide-border/30">
      {isLoading ? <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">Loading all players...</td></tr> : filtered.length === 0 ? <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">No player matches this search.</td></tr> : filtered.map((row) => {
        const profile = row.profile;
        const record = row.record;
        const tournamentNames = [...new Set(row.records.map((item) => tournamentMap[item.tournament_id]).filter(Boolean))];
        const playerName = profile?.full_name || profile?.display_name || record?.display_name || "Unnamed player";
        const playerPhoto = profile?.photo_url || record?.photo_url;
        return <tr key={row.key} className="transition-colors hover:bg-secondary/20"><td className="px-4 py-4"><div className="flex items-center gap-3">{playerPhoto ? <img src={playerPhoto} alt="" className="h-10 w-10 rounded-full object-cover" /> : <div className="grid h-10 w-10 place-items-center rounded-full bg-white/5"><UserRound className="h-5 w-5 text-muted-foreground" /></div>}<div><p className="font-semibold">{playerName}</p><p className="text-xs text-muted-foreground">{row.contact?.email || record?.player_email || (contactError ? "Email lookup unavailable" : "Email not available")}</p></div></div></td><td className="px-4 py-4"><p>{profile?.primary_position || record?.position || "Position not set"}</p><p className="text-xs text-muted-foreground">{profile?.current_club || teamMap[row.contact?.team_id || record?.team_id] || "No current club"}{profile?.skor_id ? ` · ${profile.skor_id}` : ""}</p></td><td className="px-4 py-4"><p className="font-medium">{row.records.length} tournament record{row.records.length === 1 ? "" : "s"}</p><p className="max-w-[280px] truncate text-xs text-muted-foreground">{tournamentNames.join(", ") || "Competition not identified"}</p></td><td className="px-4 py-4">{row.kind === "profile" ? <Badge variant="outline" className={profile.is_public === false ? "border-orange-400/30 text-orange-300" : "border-primary/30 text-primary"}>{profile.is_public === false ? "Private profile" : "Public profile"}</Badge> : <Badge variant="outline" className="border-orange-400/30 text-orange-300">No permanent profile</Badge>}</td><td className="px-4 py-4"><div className="flex justify-end gap-2">{profile ? <><Button asChild size="sm" className="gap-2 bg-primary text-black hover:bg-primary/90"><Link to={`/player?id=${encodeURIComponent(profile.id)}&admin=1`}><LayoutDashboard className="h-4 w-4" /> Admin profile</Link></Button><Button asChild size="sm" variant="outline" className="gap-2"><a href={publicPlayerPath(profile)} target="_blank" rel="noreferrer"><Eye className="h-4 w-4" /> Public profile</a></Button></> : <><Button asChild size="sm" className="gap-2 bg-orange-400 text-black hover:bg-orange-300"><Link to="/admin/player-repair"><Link2 className="h-4 w-4" /> Create or link profile</Link></Button><Button asChild size="sm" variant="outline" className="gap-2"><a href={`/tournament?id=${encodeURIComponent(record.tournament_id)}`} target="_blank" rel="noreferrer"><Eye className="h-4 w-4" /> Competition record</a></Button></>}</div></td></tr>;
      })}
    </tbody></table></div></div>
    <p className="text-xs text-muted-foreground">Showing {filtered.length} of {allPlayerRows.length} listed players. Players without profiles remain visible until their tournament record is linked to a permanent identity.</p>
  </div>;
}
