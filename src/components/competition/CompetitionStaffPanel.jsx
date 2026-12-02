import React, { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Shield, UserPlus, Trash2 } from "lucide-react";
import { COMPETITION_ROLE_PERMISSIONS } from "@/lib/permissionEngine";
import { staffPermissionLabels } from "@/lib/staffPermissionDisplay";

const ROLE_OPTIONS = [
  { value: "organizer", label: "Organizer" },
  { value: "moderator", label: "Moderator" },
  { value: "staff", label: "Match Staff" },
  { value: "media", label: "Media" },
  { value: "finance", label: "Finance" },
  { value: "scout", label: "Scout" },
];

export default function CompetitionStaffPanel({ competition, user, accessRows = [], permission }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("staff");
  const canManageStaff = permission?.can?.("manage_staff") || permission?.isOwner;

  const activeRows = useMemo(() => accessRows.filter(r => String(r.status || "active").toLowerCase() !== "revoked"), [accessRows]);

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Enter a valid staff email.");
      if (activeRows.some(r => String(r.email || "").toLowerCase() === cleanEmail)) throw new Error("This user already has competition access.");
      return skor.entities.CompetitionAccess.create({
        competition_id: competition.id,
        email: cleanEmail,
        role,
        status: "active",
        permissions: COMPETITION_ROLE_PERMISSIONS[role] || [],
        invited_by: user?.id || null,
      });
    },
    onSuccess: () => {
      toast.success("Competition staff access added.");
      setEmail("");
      setRole("staff");
      qc.invalidateQueries({ queryKey: ["competition-access-all", competition.id] });
      qc.invalidateQueries({ queryKey: ["competition-access", competition.id] });
    },
    onError: (e) => toast.error(e?.message || "Could not add staff."),
  });

  const revoke = async (row) => {
    try {
      await skor.entities.CompetitionAccess.update(row.id, { status: "revoked" });
      toast.success("Access revoked.");
      qc.invalidateQueries({ queryKey: ["competition-access-all", competition.id] });
      qc.invalidateQueries({ queryKey: ["competition-access", competition.id] });
    } catch (e) {
      toast.error(e?.message || "Could not revoke access.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border/70 bg-card/60 p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h3 className="font-heading text-2xl flex items-center gap-2"><Shield className="w-5 h-5 text-primary" /> Competition Staff</h3>
            <p className="text-sm text-muted-foreground">Control who can manage this competition without sharing the owner account.</p>
          </div>
          <Badge className="bg-primary/10 text-primary border-primary/20">{permission?.role || "owner"}</Badge>
        </div>

        {canManageStaff ? (
          <div className="grid md:grid-cols-[1fr_180px_auto] gap-3">
            <input
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="staff@email.com"
              className="h-11 rounded-xl bg-background border border-border px-3 text-sm outline-none focus:border-primary"
            />
            <select
              value={role}
              onChange={e => setRole(e.target.value)}
              className="h-11 rounded-xl bg-background border border-border px-3 text-sm outline-none focus:border-primary"
            >
              {ROLE_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
            <Button onClick={() => inviteMutation.mutate()} disabled={inviteMutation.isPending} className="bg-primary text-primary-foreground">
              <UserPlus className="w-4 h-4 mr-2" /> Add Staff
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Only the owner or an organizer with staff permission can add/remove competition staff.</p>
        )}
      </div>

      <div className="rounded-2xl border border-border/70 overflow-hidden">
        <div className="grid grid-cols-[1.4fr_120px_1fr_90px] gap-3 px-4 py-3 bg-muted/20 text-xs uppercase tracking-widest text-muted-foreground font-bold">
          <span>Email</span><span>Role</span><span>Permissions</span><span></span>
        </div>
        {activeRows.length === 0 ? (
          <div className="p-6 text-center text-muted-foreground text-sm">No extra staff added yet. The competition owner still has full access.</div>
        ) : activeRows.map(row => (
          <div key={row.id} className="grid grid-cols-[1.4fr_120px_1fr_90px] gap-3 items-center px-4 py-3 border-t border-border/60 text-sm">
            <span className="font-medium">{row.email}</span>
            <Badge variant="outline" className="w-fit capitalize">{row.role || "staff"}</Badge>
            <span className="text-muted-foreground truncate">{staffPermissionLabels(row.permissions, COMPETITION_ROLE_PERMISSIONS[row.role]).join(", ") || "Scoped access"}</span>
            {canManageStaff && <Button size="sm" variant="ghost" onClick={() => revoke(row)} className="text-red-400 hover:text-red-300"><Trash2 className="w-4 h-4" /></Button>}
          </div>
        ))}
      </div>
    </div>
  );
}
