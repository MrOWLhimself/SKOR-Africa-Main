import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import ApplicationsReview from "@/components/recruitment/ApplicationsReview";
import { listNewsroomStaff, saveNewsroomAuthor, setNewsroomStaff } from "@/lib/newsroom";

const ROLES = [
  ["writer", "Writer", "Writes stories and sends them to review. Cannot publish."],
  ["editor", "Editor", "Edits any story, publishes, schedules, features and flags breaking news."],
  ["publisher", "Publisher", "Everything an editor can do, plus delete stories and manage the team."],
];
const EMPTY_AUTHOR = { slug: "", display_name: "", role_title: "", bio: "", photo_url: "", x_handle: "" };

export default function NewsroomStaffPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["newsroom-staff"], queryFn: listNewsroomStaff });
  const [invite, setInvite] = useState({ email: "", role: "writer", author_slug: "" });
  const [author, setAuthor] = useState(EMPTY_AUTHOR);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["newsroom-staff"] });
  const authors = data?.authors || [];

  const addStaff = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await setNewsroomStaff(invite.email.trim(), invite.role, invite.author_slug); toast.success("Team member saved"); setInvite({ email: "", role: "writer", author_slug: "" }); refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const changeRole = async (member, role) => {
    if (!role && !confirm(`Remove ${member.email || "this person"} from the newsroom team?`)) return;
    try { await setNewsroomStaff(member.email, role, member.author_slug); toast.success(role ? "Role updated" : "Removed from the team"); refresh(); } catch (err) { toast.error(err.message); }
  };
  const saveAuthor = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await saveNewsroomAuthor(author); toast.success("Author profile saved"); setAuthor(EMPTY_AUTHOR); refresh(); qc.invalidateQueries({ queryKey: ["newsroom-authors"] }); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-secondary" />;
  return <div className="space-y-10">
  <ApplicationsReview kind="writer" title="Writer applications" intro="People who applied through the Write for SKOR page (skor.africa/write-for-skor). Approving creates their author page and writer access; they need a SKOR account with the same email." />
  <div className="grid gap-8 lg:grid-cols-2">
    <section className="space-y-4">
      <div><h2 className="font-heading text-2xl">Newsroom team</h2><p className="text-sm text-muted-foreground">Writers send stories for review; editors publish them. The person must already have a SKOR account.</p></div>
      <div className="grid gap-2 sm:grid-cols-3">{ROLES.map(([k, label, text]) => <div key={k} className="rounded-xl border border-border p-3"><p className="text-sm font-bold">{label}</p><p className="mt-1 text-xs text-muted-foreground">{text}</p></div>)}</div>
      <form onSubmit={addStaff} className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <Input type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} placeholder="Their SKOR account email" />
        <div className="grid gap-3 sm:grid-cols-2">
          <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} className="h-10 rounded-md border border-border bg-secondary px-3 text-sm">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select value={invite.author_slug} onChange={(e) => setInvite({ ...invite, author_slug: e.target.value })} className="h-10 rounded-md border border-border bg-secondary px-3 text-sm"><option value="">Byline: SKOR Africa Newsroom</option>{authors.filter((a) => !a.is_house).map((a) => <option key={a.slug} value={a.slug}>Byline: {a.display_name}</option>)}</select>
        </div>
        <Button type="submit" disabled={busy} className="w-full">Add to the team</Button>
      </form>
      <div className="divide-y divide-border rounded-2xl border border-border">
        {(data?.staff || []).map((m) => <div key={m.user_id} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1"><p className="truncate font-semibold">{m.name || m.email}</p><p className="truncate text-xs text-muted-foreground">{m.email}{m.author_slug ? ` · byline ${m.author_slug}` : ""}</p></div>
          <select value={m.role} onChange={(e) => changeRole(m, e.target.value)} className="h-9 rounded-md border border-border bg-secondary px-2 text-sm">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => changeRole(m, null)}>Remove</Button>
        </div>)}
        {!(data?.staff || []).length && <p className="p-6 text-center text-sm text-muted-foreground">No team members yet. Platform admins are publishers automatically.</p>}
      </div>
    </section>

    <section className="space-y-4">
      <div><h2 className="font-heading text-2xl">Author profiles</h2><p className="text-sm text-muted-foreground">Each author gets a public page at /newsroom/author/… and a byline Google can read.</p></div>
      <form onSubmit={saveAuthor} className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2"><Input required value={author.display_name} onChange={(e) => setAuthor({ ...author, display_name: e.target.value })} placeholder="Full name" /><Input value={author.role_title || ""} onChange={(e) => setAuthor({ ...author, role_title: e.target.value })} placeholder="Title, e.g. Campus Football Reporter" /></div>
        <Textarea value={author.bio || ""} onChange={(e) => setAuthor({ ...author, bio: e.target.value })} placeholder="Short bio (shown on stories and the author page)" className="h-24" />
        <div className="grid gap-3 sm:grid-cols-2"><Input value={author.x_handle || ""} onChange={(e) => setAuthor({ ...author, x_handle: e.target.value })} placeholder="X handle (optional)" /><Input value={author.slug || ""} onChange={(e) => setAuthor({ ...author, slug: e.target.value })} placeholder="Page address (auto from name)" disabled={!!author._editing} /></div>
        <ImageUploadOrUrl value={author.photo_url || ""} onChange={(v) => setAuthor({ ...author, photo_url: v })} label="Author photo" />
        <div className="flex gap-2"><Button type="submit" disabled={busy} className="flex-1">{author._editing ? "Save changes" : "Create author"}</Button>{author._editing && <Button type="button" variant="outline" onClick={() => setAuthor(EMPTY_AUTHOR)}>Cancel</Button>}</div>
      </form>
      <div className="divide-y divide-border rounded-2xl border border-border">
        {authors.map((a) => <div key={a.slug} className="flex items-center gap-3 p-4">
          {a.photo_url ? <img src={a.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/20 font-bold text-primary">{a.display_name[0]}</span>}
          <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.display_name}{a.is_house && <span className="ml-2 text-[10px] text-muted-foreground">HOUSE BYLINE</span>}</p><p className="truncate text-xs text-muted-foreground">{a.role_title || "—"} · /newsroom/author/{a.slug}</p></div>
          <Button size="sm" variant="outline" onClick={() => setAuthor({ ...EMPTY_AUTHOR, ...a, _editing: true })}>Edit</Button>
        </div>)}
      </div>
    </section>
  </div>
  </div>;
}
