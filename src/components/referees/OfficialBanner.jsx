import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, Flag } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { refStatus } from "@/lib/refereeService";

/** Shown to anyone with match assignments, invitations or reports due, whatever their account type. */
export default function OfficialBanner({ className = "" }) {
  const { user } = useAuth();
  const { data: s } = useQuery({ queryKey: ["ref-status", user?.id], enabled: !!user?.id, staleTime: 120000, queryFn: () => refStatus().catch(() => null) });
  const staff = s?.association_staff || [];
  const workspaces = staff.length > 0 && <div className="flex flex-wrap gap-2">{staff.map((a) => <Link key={a.id} to={`/association/${a.id}`} className="inline-flex items-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-black"><Building2 className="h-4 w-4 text-primary" />{a.name} workspace</Link>)}</div>;
  if (!s || !(s.pending || s.upcoming || s.reports_due || s.invites)) return workspaces ? <div className={className}>{workspaces}</div> : null;
  const parts = [s.pending ? `${s.pending} assignment${s.pending === 1 ? "" : "s"} to accept` : null, s.invites ? `${s.invites} competition invitation${s.invites === 1 ? "" : "s"}` : null,
    s.upcoming && !s.pending ? `${s.upcoming} upcoming match${s.upcoming === 1 ? "" : "es"}` : null, s.reports_due ? `${s.reports_due} report${s.reports_due === 1 ? "" : "s"} due` : null].filter(Boolean);
  return (
    <div className={`space-y-2 ${className}`}>
    <Link to={s.has_profile ? "/referee-dashboard" : "/referee/onboarding"} className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-black"><Flag className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1"><b className="block">You're a match official</b><span className="block text-sm text-white/70">{parts.join(" · ")}{s.has_profile ? "" : " · create your referee profile to keep your record"}</span></span>
      <span className="shrink-0 text-sm font-black text-primary">Open →</span>
    </Link>
    {workspaces}
    </div>
  );
}
