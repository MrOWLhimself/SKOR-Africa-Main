import React, { useState } from "react";
import { SectionHeader, SettingsCard, SettingsRow, EditButton, ToggleSwitch, BottomSheet } from "./SettingsSection";
import { EyeOff, Image, MessageSquare, Handshake, BarChart2, Users, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import TournamentAnalyticsModal from "@/components/analytics/TournamentAnalyticsModal";
import ModeratorsSheet from "@/components/settings/ModeratorsSheet";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";

export default function SettingsDisclosure({ form, setForm, tournamentId, tournamentName, teams }) {
  const [activeSheet, setActiveSheet] = useState(null);
  const [viewsVisible, setViewsVisible] = useState(false);
  const { data: followers = [] } = useQuery({ queryKey: ["settings-followers", tournamentId], queryFn: () => skor.entities.TournamentFollower.filter({ tournament_id: tournamentId }), enabled: activeSheet === "followers" && !!tournamentId });

  const toggle = (key) => setForm(f => ({ ...f, [key]: !f[key] }));

  return (
    <div>
      <SectionHeader label="Disclosure" />
      <SettingsCard>
        <SettingsRow
          icon={EyeOff}
          label="Private tournament"
          subtitle="Accessible only with the link. Not shown in Discover."
          action={<ToggleSwitch checked={!form.is_public} onChange={v => setForm(f => ({ ...f, is_public: !v }))} />}
        />
        <SettingsRow
          icon={Image}
          label="User media"
          subtitle="Visitors can submit photos and videos. Published after organizer moderation."
          action={<ToggleSwitch checked={form.allow_fan_posts !== false} onChange={v => setForm(f => ({ ...f, allow_fan_posts: v }))} />}
        />
        <SettingsRow
          icon={MessageSquare}
          label="Allow users to submit comments"
          subtitle="Fans can drop live comments during matches."
          action={<ToggleSwitch checked={form.allow_comments !== false} onChange={v => setForm(f => ({ ...f, allow_comments: v }))} />}
        />
        <SettingsRow
          icon={Handshake}
          label="Sponsors"
          subtitle="Add sponsor banners and logos"
          action={<EditButton onClick={() => setActiveSheet("sponsors")} />}
        />
        <SettingsRow
          icon={BarChart2}
          label="Audience analytics"
          subtitle="Competition reach, edition traffic and tab activity"
          action={
            <button onClick={() => setViewsVisible(true)}
              className="text-xs font-semibold text-primary border border-primary/40 rounded-full px-3 py-1 hover:bg-primary/10 transition-colors">
              Show
            </button>
          }
        />
        <SettingsRow
          icon={Users}
          label="Followers"
          subtitle="Manage tournament followers"
          action={<EditButton onClick={() => setActiveSheet("followers")} />}
        />
        <SettingsRow
          icon={Shield}
          label="Moderators"
          subtitle="Add users to moderate fan posts"
          action={<EditButton onClick={() => setActiveSheet("moderators")} />}
        />
        <SettingsRow
          icon={MessageSquare}
          label="Display of names and dates"
          subtitle="Configure name display format and date style"
          action={<EditButton onClick={() => setActiveSheet("display")} />}
        />
      </SettingsCard>

      {viewsVisible && (
        <TournamentAnalyticsModal
          tournamentId={tournamentId}
          tournamentName={tournamentName}
          onClose={() => setViewsVisible(false)}
        />
      )}

      {/* Sponsors Sheet */}
      <BottomSheet open={activeSheet === "sponsors"} onClose={() => setActiveSheet(null)} title="Sponsors">
        <p className="text-sm text-muted-foreground text-center py-6">No sponsors added yet.</p>
        <Button variant="outline" onClick={() => { setActiveSheet(null); document.getElementById("tournament-sponsors")?.scrollIntoView({ behavior: "smooth" }); }} className="w-full border-border gap-2"><Plus className="w-4 h-4" /> Add Sponsor</Button>
      </BottomSheet>

      {/* Followers Sheet */}
      <BottomSheet open={activeSheet === "followers"} onClose={() => setActiveSheet(null)} title="Followers">
        <div className="space-y-3">
          <div className="space-y-2">{followers.length ? followers.map(f => <div key={f.id} className="bg-secondary rounded-xl px-4 py-3 text-sm">{f.user_name || f.user_email || f.user_id || "Follower"}</div>) : <p className="text-sm text-muted-foreground">No followers yet.</p>}</div>
          <button onClick={() => { const url = `${window.location.origin}/tournament?id=${tournamentId}`; navigator.clipboard.writeText(url); toast.success("Link copied!"); }}
            className="w-full text-left bg-secondary rounded-xl px-4 py-3 text-sm hover:bg-secondary/70">🔗 Copy unique access link</button>
        </div>
      </BottomSheet>

      <BottomSheet open={activeSheet === "display"} onClose={() => setActiveSheet(null)} title="Names and dates">
        <label className="text-sm block mb-2">Date format</label>
        <select value={form.date_format || "DD MMM YYYY"} onChange={e => setForm(f => ({ ...f, date_format: e.target.value }))} className="w-full bg-secondary border border-border rounded-xl px-3 py-2 text-sm"><option>DD MMM YYYY</option><option>DD/MM/YYYY</option><option>YYYY-MM-DD</option></select>
        <label className="text-sm block mt-4 mb-2">Player name format</label>
        <select value={form.name_format || "full"} onChange={e => setForm(f => ({ ...f, name_format: e.target.value }))} className="w-full bg-secondary border border-border rounded-xl px-3 py-2 text-sm"><option value="full">Full name</option><option value="surname_first">Surname first</option><option value="initials">Initials</option></select>
        <p className="text-xs text-muted-foreground mt-3">These choices are saved with the main tournament settings.</p>
      </BottomSheet>

      {/* Moderators Sheet */}
      <BottomSheet open={activeSheet === "moderators"} onClose={() => setActiveSheet(null)} title="Moderators">
        <ModeratorsSheet tournamentId={tournamentId} />
      </BottomSheet>
    </div>
  );
}
