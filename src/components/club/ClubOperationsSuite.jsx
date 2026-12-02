import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { AlertTriangle, Bell, CheckCircle2, Image, KeyRound, Plus, ShieldCheck, UserMinus, Youtube } from "lucide-react";
import { clubAccessService } from "@/lib/clubAccessService";

const safe = (promise, fallback = []) => promise.catch(() => fallback);
const input = "w-full rounded-xl border border-border/60 bg-background px-3 py-2 text-sm outline-none focus:border-primary/60";

function Empty({ children }) {
  return <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{children}</div>;
}

const ACCESS_ROLES = [
  ["manager", "Club Manager", "Full club operations except ownership"],
  ["team_manager", "Team Manager", "Squads, registrations and matchday lineups"],
  ["coach", "Coach", "Squad, lineups, trials and performance"],
  ["assistant_coach", "Assistant Coach", "Squad, lineups and performance"],
  ["media_officer", "Media Officer", "Media, news and audience analytics"],
  ["medical_officer", "Medical Officer", "Player availability and medical records"],
  ["scout", "Scout", "Players, trials and scouting records"],
  ["read_only", "Read Only", "View club operations without editing"],
];

export function ClubStaffPanel({ club, canManageAccess = false }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ full_name: "", role: "Head Coach", email: "", phone: "", public_visible: true });
  const [accessForm, setAccessForm] = useState({ fullName: "", email: "", role: "team_manager" });
  const { data: staff = [], isLoading } = useQuery({
    queryKey: ["club-staff", club?.id],
    queryFn: () => safe(skor.entities.ClubStaffMember.filter({ club_id: club.id }, "role", 100), []),
    enabled: !!club?.id,
  });
  const { data: accessRoles = [] } = useQuery({ queryKey: ["club-access-roles", club?.id], queryFn: () => safe(skor.entities.ClubRole.filter({ club_id: club.id }, "-assigned_at", 100), []), enabled: !!club?.id && canManageAccess });
  const invite = useMutation({ mutationFn: () => clubAccessService.invite({ clubId: club.id, ...accessForm }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["club-access-roles", club.id] }); setAccessForm({ fullName: "", email: "", role: "team_manager" }); toast.success("Dashboard invitation created"); }, onError: e => toast.error(e?.message || "Could not create invitation") });
  const revoke = useMutation({ mutationFn: id => clubAccessService.revoke(club.id, id), onSuccess: () => { qc.invalidateQueries({ queryKey: ["club-access-roles", club.id] }); toast.success("Dashboard access revoked"); }, onError: e => toast.error(e?.message || "Could not revoke access") });
  const create = useMutation({
    mutationFn: () => skor.entities.ClubStaffMember.create({ ...form, club_id: club.id, status: "active" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["club-staff", club.id] }); setOpen(false); setForm({ full_name: "", role: "Head Coach", email: "", phone: "", public_visible: true }); toast.success("Club official added"); },
    onError: error => toast.error(error?.message || "Could not add club official"),
  });
  return <section className="space-y-7">
    {canManageAccess && <div className="space-y-4 rounded-3xl border border-primary/20 bg-primary/[.04] p-5 sm:p-6">
      <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-2 text-primary"><KeyRound className="h-5 w-5" /></div><div><p className="text-xs font-black uppercase tracking-widest text-primary">Dashboard access</p><h2 className="font-heading text-2xl">Invite club staff</h2><p className="text-sm text-muted-foreground">Access activates only after the invited person signs in with the same email and accepts it.</p></div></div>
      <div className="grid gap-3 md:grid-cols-2"><input className={input} placeholder="Full name" value={accessForm.fullName} onChange={e => setAccessForm({ ...accessForm, fullName: e.target.value })} /><input className={input} type="email" placeholder="person@email.com" value={accessForm.email} onChange={e => setAccessForm({ ...accessForm, email: e.target.value })} /><select className={`${input} md:col-span-2`} value={accessForm.role} onChange={e => setAccessForm({ ...accessForm, role: e.target.value })}>{ACCESS_ROLES.map(([value,label,description]) => <option key={value} value={value}>{label} · {description}</option>)}</select><Button className="md:col-span-2" disabled={!accessForm.email.trim() || invite.isPending} onClick={() => invite.mutate()}>{invite.isPending ? "Creating invitation..." : "Invite to club dashboard"}</Button></div>
      <div className="grid gap-3 md:grid-cols-2">{accessRoles.filter(r => r.status !== "revoked").map(role => <article key={role.id} className="rounded-2xl border border-border/50 bg-background/70 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-bold">{role.invited_name || role.user_email}</p><p className="text-xs capitalize text-primary">{String(role.role).replaceAll('_',' ')}</p><p className="mt-1 truncate text-xs text-muted-foreground">{role.user_email}</p></div><Badge variant="outline" className={role.status === "active" ? "border-green-500/30 text-green-400" : "border-amber-500/30 text-amber-400"}>{role.status === "active" ? "Active" : "Invited"}</Badge></div>{role.role !== "owner" && <Button variant="ghost" size="sm" className="mt-3 h-8 gap-1 text-red-400 hover:text-red-300" disabled={revoke.isPending} onClick={() => revoke.mutate(role.id)}><UserMinus className="h-3.5 w-3.5" /> Revoke access</Button>}</article>)}</div>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-primary">People & permissions</p><h2 className="font-heading text-3xl">Staff and officials</h2><p className="text-sm text-muted-foreground">Publish the people responsible for the club and keep their contacts controlled.</p></div><Button onClick={() => setOpen(v => !v)} className="gap-2"><Plus className="h-4 w-4" />Add official</Button></div>
    {open && <div className="grid gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-5 md:grid-cols-2">
      <input className={input} placeholder="Full name" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} />
      <select className={input} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option>Head Coach</option><option>Assistant Coach</option><option>Club Director</option><option>Secretary</option><option>Medical Officer</option><option>Media Officer</option><option>Scout</option><option>Team Manager</option></select>
      <input className={input} type="email" placeholder="Official email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
      <input className={input} placeholder="Phone or WhatsApp" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.public_visible} onChange={e => setForm({ ...form, public_visible: e.target.checked })} /> Show this official on the public club page</label>
      <Button disabled={!form.full_name.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Saving..." : "Save official"}</Button>
    </div>}
    {isLoading ? <Empty>Loading staff...</Empty> : staff.length === 0 ? <Empty>No officials have been added yet.</Empty> : <div className="grid gap-3 md:grid-cols-2">{staff.map(person => <article key={person.id} className="rounded-2xl border border-border/50 bg-card p-4"><div className="flex items-start gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 font-heading text-primary">{person.full_name?.[0]}</div><div className="min-w-0 flex-1"><p className="font-bold">{person.full_name}</p><p className="text-xs text-primary">{person.role}</p><p className="mt-1 truncate text-xs text-muted-foreground">{person.email || person.phone || "Contact kept private"}</p></div><Badge variant="outline">{person.public_visible ? "Public" : "Private"}</Badge></div></article>)}</div>}
  </section>;
}

export function ClubMediaPanel({ club }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ title: "", media_type: "youtube", url: "", thumbnail_url: "", caption: "", public_visible: true });
  const { data: items = [] } = useQuery({ queryKey: ["club-media", club?.id], queryFn: () => safe(skor.entities.ClubMediaItem.filter({ club_id: club.id }, "-created_date", 100), []), enabled: !!club?.id });
  const create = useMutation({ mutationFn: () => skor.entities.ClubMediaItem.create({ ...form, club_id: club.id, status: "published" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["club-media", club.id] }); setForm({ title: "", media_type: "youtube", url: "", thumbnail_url: "", caption: "", public_visible: true }); toast.success("Media published"); }, onError: e => toast.error(e?.message || "Could not publish media") });
  return <section className="space-y-5"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Club storytelling</p><h2 className="font-heading text-3xl">Media centre</h2><p className="text-sm text-muted-foreground">Publish YouTube coverage, photo galleries and club videos from one place.</p></div>
    <div className="grid gap-3 rounded-2xl border border-border/50 bg-card p-5 md:grid-cols-2"><input className={input} placeholder="Media title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /><select className={input} value={form.media_type} onChange={e => setForm({ ...form, media_type: e.target.value })}><option value="youtube">YouTube</option><option value="image">Image</option><option value="video">Video</option></select><input className={input} placeholder="Media or YouTube URL" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} /><input className={input} placeholder="Thumbnail URL (optional)" value={form.thumbnail_url} onChange={e => setForm({ ...form, thumbnail_url: e.target.value })} /><textarea className={`${input} md:col-span-2`} placeholder="Caption" value={form.caption} onChange={e => setForm({ ...form, caption: e.target.value })} /><Button className="md:col-span-2" disabled={!form.title.trim() || !form.url.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Publishing..." : "Publish media"}</Button></div>
    {items.length === 0 ? <Empty>No club media has been published.</Empty> : <div className="grid gap-3 md:grid-cols-3">{items.map(item => <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-2xl border border-border/50 bg-card hover:border-primary/40"><div className="flex aspect-video items-center justify-center bg-secondary">{item.thumbnail_url ? <img src={item.thumbnail_url} alt="" className="h-full w-full object-cover" /> : item.media_type === "youtube" ? <Youtube className="h-10 w-10 text-red-400" /> : <Image className="h-10 w-10 text-primary" />}</div><div className="p-4"><p className="font-bold">{item.title}</p><p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.caption || item.media_type}</p></div></a>)}</div>}
  </section>;
}

export function ClubSponsorPanel({ club }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", placement: "Club profile", description: "", rate: "" });
  const { data: inventory = [] } = useQuery({ queryKey: ["club-sponsor-inventory", club?.id], queryFn: () => safe(skor.entities.ClubSponsorInventory.filter({ club_id: club.id }, "-created_date", 100), []), enabled: !!club?.id });
  const create = useMutation({ mutationFn: () => skor.entities.ClubSponsorInventory.create({ club_id: club.id, name: form.name, placement: form.placement, description: form.description, rate_minor: Math.round(Number(form.rate || 0) * 100), currency: "NGN", status: "available" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["club-sponsor-inventory", club.id] }); setForm({ name: "", placement: "Club profile", description: "", rate: "" }); toast.success("Sponsor inventory created"); }, onError: e => toast.error(e?.message || "Could not create sponsor inventory") });
  return <section className="space-y-5"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Commercial growth</p><h2 className="font-heading text-3xl">Sponsorship inventory</h2><p className="text-sm text-muted-foreground">Package club visibility into clear opportunities that sponsors can understand and buy.</p></div><div className="grid gap-3 rounded-2xl border border-border/50 bg-card p-5 md:grid-cols-2"><input className={input} placeholder="Opportunity name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><select className={input} value={form.placement} onChange={e => setForm({ ...form, placement: e.target.value })}><option>Club profile</option><option>Matchday kit</option><option>Training kit</option><option>Media gallery</option><option>Player of the match</option><option>Social content</option><option>Home ground</option></select><input className={input} type="number" min="0" placeholder="Rate in NGN" value={form.rate} onChange={e => setForm({ ...form, rate: e.target.value })} /><input className={input} placeholder="What the sponsor receives" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /><Button className="md:col-span-2" disabled={!form.name.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Creating..." : "Create opportunity"}</Button></div>{inventory.length === 0 ? <Empty>No sponsorship opportunities created.</Empty> : <div className="grid gap-3 md:grid-cols-2">{inventory.map(item => <article key={item.id} className="rounded-2xl border border-border/50 bg-card p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-bold">{item.name}</p><p className="text-xs text-primary">{item.placement}</p></div><Badge>{item.status}</Badge></div><p className="mt-3 text-sm text-muted-foreground">{item.description || "Club sponsorship opportunity"}</p><p className="mt-4 font-heading text-2xl">₦{(Number(item.rate_minor || 0) / 100).toLocaleString()}</p></article>)}</div>}</section>;
}

export function ClubAnalyticsPanel({ club, players, registrations, upcomingMatches }) {
  const { data: followers = [] } = useQuery({ queryKey: ["club-followers-manager", club?.id], queryFn: () => safe(skor.entities.ClubFollower.filter({ club_id: club.id }, "-created_date", 500), []), enabled: !!club?.id });
  const cards = [["Followers", followers.length],["Squad", players.length],["Competition entries", registrations.length],["Upcoming fixtures", upcomingMatches.length],["Matches", club?.total_matches || 0],["Wins", club?.total_wins || 0]];
  const winRate = Number(club?.total_matches || 0) ? Math.round((Number(club?.total_wins || 0) / Number(club.total_matches)) * 100) : 0;
  return <section className="space-y-5"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Club intelligence</p><h2 className="font-heading text-3xl">Performance and audience</h2><p className="text-sm text-muted-foreground">Live club metrics derived from official records and follower activity.</p></div><div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{cards.map(([label,value]) => <div key={label} className="rounded-2xl border border-border/50 bg-card p-5"><p className="text-xs font-black uppercase tracking-widest text-muted-foreground">{label}</p><p className="mt-2 font-heading text-4xl text-primary">{value}</p></div>)}</div><div className="rounded-2xl border border-border/50 bg-card p-5"><div className="flex items-center justify-between"><div><p className="font-bold">All-time win rate</p><p className="text-xs text-muted-foreground">Based on the club history ledger</p></div><p className="font-heading text-3xl">{winRate}%</p></div><div className="mt-4 h-3 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{ width: `${winRate}%` }} /></div></div></section>;
}

export function ClubNotificationPanel({ club, players, registrations, upcomingMatches, profilePercent }) {
  const alerts = [
    profilePercent < 100 && { icon: AlertTriangle, tone: "text-amber-400", title: "Complete the club profile", body: `Your public club profile is ${profilePercent}% complete.` },
    registrations.some(r => String(r.squad_submission_status || "").toLowerCase() === "submitted") && { icon: ShieldCheck, tone: "text-blue-400", title: "Squad awaiting approval", body: "A submitted competition squad is waiting for organizer approval." },
    upcomingMatches.length === 0 && { icon: Bell, tone: "text-muted-foreground", title: "No upcoming fixture", body: "New organizer fixtures will appear automatically when published." },
    players.length > 0 && { icon: CheckCircle2, tone: "text-green-400", title: "Permanent roster connected", body: `${players.length} active club records are available for competition squads.` },
  ].filter(Boolean);
  return <section className="space-y-5"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Action centre</p><h2 className="font-heading text-3xl">Notifications</h2><p className="text-sm text-muted-foreground">Important club actions generated from live operational data.</p></div><div className="space-y-3">{alerts.map(({ icon: Icon, tone, title, body }) => <article key={title} className="flex gap-3 rounded-2xl border border-border/50 bg-card p-4"><Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone}`} /><div><p className="font-bold">{title}</p><p className="mt-1 text-sm text-muted-foreground">{body}</p></div></article>)}</div></section>;
}

const normalizeName = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function ClubIdentityReview({ players }) {
  const groups = useMemo(() => {
    const map = new Map();
    players.forEach(player => { const key = normalizeName(player.display_name); if (!key) return; map.set(key, [...(map.get(key) || []), player]); });
    return [...map.values()].filter(group => group.length > 1);
  }, [players]);
  return <section className="space-y-5"><div><p className="text-xs font-black uppercase tracking-widest text-primary">Data integrity</p><h2 className="font-heading text-3xl">Player identity review</h2><p className="text-sm text-muted-foreground">Potential duplicate records are flagged for review. Names alone are never merged automatically.</p></div>{groups.length === 0 ? <Empty>No exact normalized-name duplicates detected.</Empty> : <div className="space-y-3">{groups.map((group,index) => <article key={index} className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5"><div className="flex items-center gap-2 text-amber-400"><AlertTriangle className="h-4 w-4" /><p className="font-bold">Possible duplicate identity</p></div><div className="mt-3 grid gap-2 md:grid-cols-2">{group.map(player => <div key={player.id} className="rounded-xl border border-border/50 bg-background p-3"><p className="font-bold">{player.display_name}</p><p className="text-xs text-muted-foreground">{player.position || "Player"}{player.jersey_number ? ` · #${player.jersey_number}` : ""} · {player.profile_id ? "Profile linked" : "Profile unlinked"}</p></div>)}</div></article>)}</div>}</section>;
}
